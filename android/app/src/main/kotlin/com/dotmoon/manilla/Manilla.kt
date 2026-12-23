package com.dotmoon.manilla

import android.app.Application
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Environment
import android.os.FileObserver
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.storage.StorageManager
import android.provider.Settings
import android.webkit.MimeTypeMap
import com.dotmoon.manilla.Files.first
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger

class ManillaApp : Application() { override fun onCreate() { super.onCreate(); Manilla.begin(this) } }

/** One of the folders everybody has. It can't be renamed or thrown away. */
private class Place(val name: String, val file: File, val icon: String, val color: List<Double>? = null)

/** What the page can ask for, the same commands as on a computer. */
object Manilla {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    lateinit var app: Application private set
    private val settingsFile by lazy { File(app.filesDir, "settings.json") }
    private val settings by lazy { try { JSONObject(settingsFile.readText()) } catch (_: IOException) { JSONObject() } catch (_: JSONException) { JSONObject() } }
    private val looks by lazy { Looks(File(app.filesDir, "looks.json")) }
    private val bin by lazy { Bin(File(app.filesDir, "bin.json"), { app.externalMediaDirs.filterNotNull().map { File(it, "bin") } }) }
    private val asked = AtomicInteger()
    private var front: MainActivity? = null
    private val throwing by lazy { Throw(File(app.filesDir, "throw"), { File(Environment.getExternalStorageDirectory(), "Download") }, looks::get, looks::set, bin::take) { said -> scope.launch { front?.tell("throw", said) } } }
    // Android keeps what is said to everybody in the network away from apps that don't ask for it.
    private val ear by lazy { app.getSystemService(WifiManager::class.java).createMulticastLock("throw").apply { setReferenceCounted(false) } }
    /** Your computer only finds this phone while you look at Manilla. Something that is still on its way gets there. */
    fun seen(window: MainActivity?) {
        if (window != null) { front = window; val was = hidden; scope.launch(Dispatchers.IO) { was?.cancelAndJoin(); if (allowed) { ear.acquire(); throwing.open(); window.tellSoon("throw", throwing.state().put("do", "line")) } } }
        else hidden = scope.launch(Dispatchers.IO) { while (throwing.busy) delay(400); throwing.shut(); ear.release() }
    }
    private var hidden: Job? = null
    private var watcher: FileObserver? = null
    val portuguese get() = Locale.getDefault().language == "pt"
    val allowed get() = Environment.isExternalStorageManager()

    fun begin(app: Application) { this.app = app; scope.launch(Dispatchers.IO) { if (allowed) bin.tidy(); Small.tidy(app.cacheDir) } }

    private fun places(): List<Place> {
        val home = Environment.getExternalStorageDirectory()
        fun one(en: String, pt: String, dir: String, icon: String, vararg color: Double) = Place(if (portuguese) pt else en, File(home, dir), icon, color.toList().ifEmpty { null })
        val usual = listOf(
            one("Downloads", "Downloads", "Download", "download-simple", .73, .165, 143.0),
            one("Camera", "Câmera", "DCIM", "camera"),
            one("Pictures", "Imagens", "Pictures", "image", .73, .165, 300.0),
            one("Documents", "Documentos", "Documents", "file-text", .86, .085, 81.0),
            one("Music", "Músicas", "Music", "music-notes", .73, .165, 347.0),
            one("Videos", "Vídeos", "Movies", "film-slate", .73, .165, 34.0),
        ).filter { it.file.isDirectory }
        val disks = app.getSystemService(StorageManager::class.java).storageVolumes.mapNotNull { disk ->
            val at = disk.directory ?: return@mapNotNull null
            if (disk.isPrimary) Place(if (portuguese) "Celular" else "Phone", at, "device-mobile") else Place(disk.getDescription(app), at, "hard-drive")
        }
        return usual + disks
    }
    /** What you chose wins. Without an icon of your own the usual one stays. */
    private fun dressed(path: String, place: Place?): JSONObject? {
        val own = looks.get(path)
        if (place == null) return own
        val usual = JSONObject().put("icon", place.icon).apply { place.color?.let { put("color", JSONArray(it)) } }
        return if (own == null) usual else JSONObject(own.toString()).apply { if (!has("icon")) put("icon", place.icon) }
    }
    private fun thing(item: JSONObject, places: List<Place>): JSONObject {
        if (!item.getBoolean("dir")) return item
        val place = places.find { it.file.path == item.getString("path") }
        if (place != null) item.put("name", place.name).put("fixed", true)
        return item.putOpt("look", dressed(item.getString("path"), place))
    }
    private const val BIN = "bin:"
    private val binName get() = if (portuguese) "Lixeira" else "Thrown away"
    private fun list(path: String): JSONObject {
        val places = places()
        val top = JSONObject().put("name", "").put("path", "")
        if (path.isEmpty()) {
            val items = places.map { thing(Files.item(it.file, true), places) }.toMutableList()
            if (!bin.empty) items += JSONObject().put("name", binName).put("path", BIN).put("dir", true).put("size", 0).put("time", 0).put("full", true).put("fixed", true).put("look", JSONObject().put("icon", "trash"))
            return JSONObject().put("path", "").put("name", "").put("parts", JSONArray(listOf(top))).put("items", JSONArray(items))
        }
        if (path == BIN) return JSONObject().put("path", BIN).put("name", binName).put("look", JSONObject().put("icon", "trash")).put("parts", JSONArray(listOf(top, JSONObject().put("name", binName).put("path", BIN)))).put("items", JSONArray(bin.list()))
        val folder = File(path)
        val found = Files.list(folder)
        // The way here starts at the closest place that is on the first page.
        val door = places.filter { folder.startsWith(it.file) }.maxByOrNull { it.file.path.length }
        val steps = generateSequence(folder) { if (it == door?.file) null else it.parentFile }.toList().asReversed().let { if (door == null) it.takeLast(1) else it }
        val parts = listOf(top) + steps.map { step ->
            val place = places.find { it.file == step }
            JSONObject().put("name", place?.name ?: step.name).put("path", step.path).putOpt("color", dressed(step.path, place)?.optJSONArray("color"))
        }
        return JSONObject().put("path", path).put("name", parts.last().getString("name")).putOpt("look", dressed(path, places.find { it.file == folder })).put("parts", JSONArray(parts)).put("items", JSONArray(found.map { thing(it, places) }))
    }

    private fun JSONArray.files() = (0 until length()).map { File(getString(it)) }
    private fun free(files: List<File>): List<File> { val fixed = places().map { it.file }; if (files.any { it in fixed || it.parentFile == null }) throw Problem("That one stays where it is."); return files }
    private fun followed(done: Done, stays: Boolean = false): Done { looks.follow(done.pairs, stays); return done }

    suspend fun invoke(window: MainActivity, name: String, a: JSONObject): Any? = withContext(Dispatchers.IO) {
        when (name) {
            "start" -> JSONObject().put("settings", settings).put("portuguese", portuguese).put("open", JSONObject.NULL).put("version", BuildConfig.VERSION_NAME).put("updated", false).put("allowed", allowed)
            "set" -> synchronized(settings) { settings.put(a.getString("name"), a.get("value")); settingsFile.writeText(settings.toString()) }
            "list" -> list(a.getString("path"))
            "peek" -> if (a.getString("path") == BIN) JSONObject().put("full", true).put("pictures", JSONArray()) else Files.peek(File(a.getString("path")))
            "lines" -> Files.lines(File(a.getString("path")))
            "find" -> { val mine = asked.incrementAndGet(); val places = places(); JSONArray(Files.find(File(a.getString("path").ifEmpty { Environment.getExternalStorageDirectory().path }), a.getString("text")) { asked.get() != mine }.map { thing(it, places) }) }
            "open" -> show(window, File(a.getString("path")))
            "share" -> share(window, a.getJSONArray("paths").files())
            "make" -> Files.make(File(a.getString("path")), a.getString("name")).path
            "rename" -> { val from = free(listOf(File(a.getString("path")))).first(); val to = Files.rename(from, a.getString("name")); looks.follow(listOf(from.path to to.path), false); to.path }
            "move_to" -> followed(Files.moveTo(free(a.getJSONArray("paths").files()), File(a.getString("to")))).json()
            "copy" -> followed(Files.copy(a.getJSONArray("paths").files(), File(a.getString("to"))), true).json()
            "put_back" -> { val pairs = a.getJSONArray("pairs"); followed(Files.putBack((0 until pairs.length()).map { pairs.getJSONArray(it).files().let { (was, now) -> was to now } })).trouble?.let { throw Problem(it) } }
            "trash" -> bin.take(free(a.getJSONArray("paths").files()))
            "restore" -> bin.undo(a.getJSONArray("paths").files())
            "bin_back" -> bin.putBack(a.getJSONArray("paths").files()).size
            "bin_erase" -> bin.erase(a.getJSONArray("paths").files())
            "wear" -> looks.set(a.getString("path"), a.getJSONObject("look"))
            "watch" -> { throwing.here = a.getString("path"); watch(window, a.getString("path")) }
            "throw_state" -> throwing.state()
            "throw_meet" -> throwing.meet(a.getBoolean("on"))
            "throw_same" -> throwing.same(a.getBoolean("yes"))
            "throw_to" -> throwing.throwTo(a.getJSONArray("paths").files(), a.opt("spot"))
            "throw_back" -> throwing.back(a.getLong("id"))
            "throw_forget" -> throwing.forget()
            "throw_where" -> JSONObject().putOpt("at", throwing.address()).put("cable", app.registerReceiver(null, IntentFilter("android.hardware.usb.action.USB_STATE"))?.getBooleanExtra("connected", false) == true)
            "tether" -> withContext(Dispatchers.Main) { try { window.startActivity(Intent("android.settings.TETHER_SETTINGS")) } catch (_: Exception) { go(window, Intent(Settings.ACTION_WIRELESS_SETTINGS)) } }
            "newest" -> newest()
            // Android puts it in place itself, after asking you.
            "renew" -> go(window, Intent(Intent.ACTION_VIEW, Uri.parse("$RELEASES/Manilla.apk")))
            "allow" -> withContext(Dispatchers.Main) {
                val us = Uri.fromParts("package", app.packageName, null)
                try { window.startActivity(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, us)) } catch (_: ActivityNotFoundException) { go(window, Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)) }
            }
            "keyboard" -> withContext(Dispatchers.Main) { window.keyboard() }
            "letters" -> withContext(Dispatchers.Main) { window.letters(a.getBoolean("dark"), a.getBoolean("low")) }
            "buzz" -> app.getSystemService(Vibrator::class.java).vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK))
            "leave" -> withContext(Dispatchers.Main) { window.moveTaskToBack(true) }
            else -> throw Problem("unknown command $name")
        }
    }

    private suspend fun go(window: MainActivity, intent: Intent) = withContext(Dispatchers.Main) { try { window.startActivity(intent) } catch (_: ActivityNotFoundException) { throw Problem("No app here opens that.") } }
    fun kind(file: File) = MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension.lowercase()) ?: "application/octet-stream"
    private suspend fun show(window: MainActivity, file: File) {
        if (!Files.there(file)) throw Problem(Files.GONE)
        go(window, Intent(Intent.ACTION_VIEW).setDataAndType(Lend.link(file), kind(file)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    }
    private suspend fun share(window: MainActivity, files: List<File>) {
        val links = files.filter { it.isFile }.map(Lend::link)
        if (links.isEmpty()) throw Problem("Folders can’t be shared, only what is in them.")
        val kinds = files.filter { it.isFile }.map(::kind).distinct()
        val intent = Intent(if (links.size == 1) Intent.ACTION_SEND else Intent.ACTION_SEND_MULTIPLE).setType(kinds.singleOrNull() ?: kinds.map { it.substringBefore('/') }.distinct().singleOrNull()?.let { "$it/*" } ?: "*/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (links.size == 1) intent.putExtra(Intent.EXTRA_STREAM, links[0]) else intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(links))
        intent.clipData = ClipData.newRawUri(null, links[0]).apply { links.drop(1).forEach { addItem(ClipData.Item(it)) } }
        go(window, Intent.createChooser(intent, null))
    }

    /** Says when something in this folder changes, but not more than a few times a second. */
    @Synchronized private fun watch(window: MainActivity, path: String) {
        watcher?.stopWatching(); watcher = null
        if (!path.startsWith("/")) return
        var soon: Job? = null
        val what = FileObserver.CREATE or FileObserver.DELETE or FileObserver.MOVED_FROM or FileObserver.MOVED_TO or FileObserver.CLOSE_WRITE
        watcher = object : FileObserver(File(path), what) {
            override fun onEvent(event: Int, name: String?) { if (name?.startsWith(".") == true) return; scope.launch { if (soon?.isActive == true) return@launch; soon = scope.launch { delay(250); window.tell("changed", path) } } }
        }.also { it.startWatching() }
    }

    private const val RELEASES = "https://github.com/dotmoonAI/manila/releases/latest/download"
    /** The version that is newer than this one, if there is one. */
    private fun newest(): String? {
        val said = try {
            val line = URL("$RELEASES/versions.json").openConnection() as HttpURLConnection
            line.connectTimeout = 8000; line.readTimeout = 15000
            try { if (line.responseCode != 200) return null; JSONObject(line.inputStream.use { it.first(1 shl 16) }.decodeToString()) } finally { line.disconnect() }
        } catch (_: IOException) { throw Problem("No internet.") } catch (_: JSONException) { return null }
        return said.optJSONObject("android")?.optString("version")?.takeIf { newer(it, BuildConfig.VERSION_NAME) }
    }
    fun newer(a: String, b: String): Boolean {
        val (x, y) = listOf(a, b).map { v -> v.split('.').map { it.toIntOrNull() ?: return false } }
        return x.zip(y).firstOrNull { (p, q) -> p != q }?.let { (p, q) -> p > q } ?: (x.size > y.size)
    }
}
