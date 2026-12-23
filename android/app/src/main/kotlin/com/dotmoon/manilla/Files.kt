package com.dotmoon.manilla

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.CodingErrorAction
import java.nio.file.Files as Nio
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.StandardCopyOption.COPY_ATTRIBUTES
import java.text.Normalizer

/** Something people understand. */
class Problem(val text: String) : Exception(text)

/** What was done, as pairs of where it was and where it is. It may have stopped halfway. */
class Done(val pairs: MutableList<Pair<String, String>> = mutableListOf(), var trouble: String? = null) {
    fun json(): JSONObject = JSONObject().put("pairs", JSONArray(pairs.map { JSONArray(listOf(it.first, it.second)) })).put("trouble", trouble ?: JSONObject.NULL)
}

/** What can be done with files, by the same rules as on a computer. Nothing here ever replaces a file that is already there. */
object Files {
    val PICTURES = setOf("png", "jpg", "jpeg", "gif", "webp", "bmp", "heic", "heif", "avif")
    const val GONE = "It’s gone."
    const val FAILED = "That didn’t work."
    private const val TAKEN = "There is already one with that name."
    private const val ITSELF = "It can’t go inside itself."

    fun there(file: File) = Nio.exists(file.toPath(), NOFOLLOW_LINKS)
    private fun hidden(file: File) = file.name.startsWith(".")
    private fun children(folder: File): List<File> = (folder.listFiles() ?: throw Problem(if (there(folder)) "You’re not allowed in there." else GONE)).filterNot(::hidden)

    fun item(file: File, lookIn: Boolean): JSONObject {
        val dir = file.isDirectory
        val out = JSONObject().put("name", file.name).put("path", file.path).put("dir", dir).put("size", if (dir) 0 else file.length()).put("time", file.lastModified() / 1000)
        // One that doesn't let anybody look counts as full.
        if (dir && lookIn) out.put("full", file.list()?.any { !it.startsWith(".") } ?: true)
        return out
    }
    fun list(folder: File): List<JSONObject> { val all = children(folder); return all.map { item(it, all.size < 600) } }

    /** Whether anything is in there, and up to three pictures to show on the paper that sticks out. */
    fun peek(folder: File): JSONObject {
        val all = children(folder)
        val pictures = all.asSequence().take(400).filter { it.extension.lowercase() in PICTURES && it.isFile }.take(3).map { item(it, false) }
        return JSONObject().put("full", all.isNotEmpty()).put("pictures", JSONArray(pictures.toList()))
    }

    /** At most this many bytes. Android 12 and older can't do this by themselves. */
    fun InputStream.first(most: Int): ByteArray { val out = ByteArray(most); var n = 0; while (n < most) { val got = read(out, n, most - n); if (got < 0) break; n += got }; return out.copyOf(n) }

    /** How a text begins. Nothing when it isn't text after all. */
    fun lines(file: File): String? {
        val bytes = try { file.inputStream().use { it.first(1200) } } catch (_: IOException) { return null }
        // The last letter may have been cut in half.
        val text = (0..3).firstNotNullOfOrNull { cut -> if (cut > 0 && bytes.size < 1200 || cut > bytes.size) null else try { Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes, 0, bytes.size - cut)).toString() } catch (_: CharacterCodingException) { null } } ?: return null
        val said = text.removePrefix("\uFEFF").lineSequence().map { it.trimEnd() }.filter { it.isNotEmpty() }.take(22).joinToString("") { it.take(60) + "\n" }
        return said.takeIf { it.isNotEmpty() && '\u0000' !in it }
    }

    /** Without accents and capitals, the way people type when they look for something. */
    fun fold(text: String) = Normalizer.normalize(text.lowercase(), Normalizer.Form.NFD).replace(MARKS, "").replace('ø', 'o').replace('ł', 'l').replace('ı', 'i')
    private val MARKS = Regex("\\p{M}+")

    /** Looks through everything below, the closest folders first. It stops when it is told to, or when it takes too long. */
    fun find(root: File, text: String, stop: () -> Boolean): List<JSONObject> {
        val words = fold(text).split(' ').filter { it.isNotEmpty() }
        val found = mutableListOf<JSONObject>()
        val left = ArrayDeque(listOf(root))
        val end = System.nanoTime() + 3_000_000_000
        while (left.isNotEmpty() && !stop() && System.nanoTime() < end) {
            val folder = left.removeFirst()
            for (one in folder.listFiles() ?: continue) {
                if (hidden(one)) continue
                val name = fold(one.name)
                if (words.all { it in name }) {
                    found += item(one, true).apply { if (folder != root) put("where", folder.name) }
                    if (found.size == 150) return found
                }
                // Links are not followed, so it can't walk in circles.
                if (Nio.isDirectory(one.toPath(), NOFOLLOW_LINKS)) left += one
            }
        }
        return found
    }

    /** A name nobody has yet: "Trip", "Trip 2", "Trip 3". */
    fun free(folder: File, name: String, dir: Boolean): File {
        val first = File(folder, name)
        if (!there(first)) return first
        val dot = if (dir) -1 else name.lastIndexOf('.')
        val (stem, end) = if (dot > 0) name.take(dot) to name.drop(dot) else name to ""
        val number = stem.substringAfterLast(' ', "").takeIf { it.length in 1..3 }?.toIntOrNull()?.takeIf { it > 1 && stem.substringBeforeLast(' ').isNotEmpty() }
        val base = if (number != null) stem.substringBeforeLast(' ') else stem
        return generateSequence((number ?: 1) + 1) { it + 1 }.map { File(folder, "$base $it$end") }.first { !there(it) }
    }

    /** A name that is one name, and nothing that leads somewhere else. */
    fun named(name: String): String {
        val one = name.trim()
        if (one.isEmpty() || one == "." || one == ".." || one.any { it in "/\\:*?\"<>|" || it < ' ' } || one.toByteArray().size > 250) throw Problem("That name doesn’t work.")
        return one
    }
    fun make(folder: File, name: String): File = free(folder, named(name), true).also { if (!it.mkdir()) throw why(folder) }
    fun rename(file: File, name: String): File {
        val to = File(file.parentFile, named(name))
        if (to == file) return to
        // Phones don't care about capitals, so "trip" is in the way of "Trip" although it is the same one.
        if (there(to) && to.name.equals(file.name, true) && Nio.isSameFile(to.toPath(), file.toPath())) {
            val between = free(file.parentFile!!, ".${System.nanoTime()}", true)
            if (!file.renameTo(between)) throw why(file)
            if (!between.renameTo(to)) { between.renameTo(file); throw why(file) }
            return to
        }
        if (!there(file)) throw Problem(GONE)
        if (there(to)) throw Problem(TAKEN)
        if (!file.renameTo(to)) throw why(file)
        return to
    }
    private fun why(near: File) = Problem(if (!there(near)) GONE else if (near.usableSpace < 1 shl 16) "The disk is full." else if (!near.canWrite()) "You’re not allowed in there." else FAILED)

    private fun inside(file: File, to: File) = to.canonicalFile.startsWith(file.canonicalFile)
    private inline fun each(files: List<File>, go: (File) -> Pair<File, File>?): Done {
        val done = Done()
        for (file in files) try { go(file)?.let { done.pairs += it.first.path to it.second.path } } catch (e: Problem) { done.trouble = e.text; break } catch (_: IOException) { done.trouble = why(file).text; break }
        return done
    }
    fun moveTo(files: List<File>, to: File) = each(files) { file ->
        if (file.parentFile == to) null else {
            if (file.isDirectory && inside(file, to)) throw Problem(ITSELF)
            val new = free(to, file.name, file.isDirectory); carry(file, new); file to new
        }
    }
    fun copy(files: List<File>, to: File) = each(files) { file ->
        if (file.isDirectory && inside(file, to) && file.parentFile != to) throw Problem(ITSELF)
        val new = free(to, file.name, file.isDirectory); double(file, new); file to new
    }
    /** Undoes a move: everything goes back to where it was, unless something else is there by now. */
    fun putBack(pairs: List<Pair<File, File>>) = each(pairs.asReversed().map { it.second }) { now -> val was = pairs.last { it.second == now }.first; carry(now, was); now to was }

    /** Moves one thing. To another disk it is copied first, and only leaves when all of it has arrived. */
    fun carry(from: File, to: File) {
        if (!there(from)) throw Problem(GONE)
        if (there(to)) throw Problem(TAKEN)
        if (from.renameTo(to)) return
        if (to.parentFile?.isDirectory != true) throw Problem(GONE)
        double(from, to)
        if (!erase(from)) throw Problem(FAILED)
    }
    /** All of it, or nothing. */
    private fun double(from: File, to: File) {
        if (!there(from)) throw Problem(GONE)
        if (there(to)) throw Problem(TAKEN)
        if (from.isFile && from.length() > (to.parentFile?.usableSpace ?: 0)) throw Problem("The disk is full.")
        try { pour(from, to) } catch (e: IOException) { val full = (to.parentFile?.usableSpace ?: 0) < 1 shl 20; erase(to); throw if (full) Problem("The disk is full.") else e }
    }
    private fun pour(from: File, to: File) {
        if (Nio.isDirectory(from.toPath(), NOFOLLOW_LINKS)) {
            if (!to.mkdir()) throw IOException(to.path)
            for (one in from.listFiles() ?: throw IOException(from.path)) pour(one, File(to, one.name))
            to.setLastModified(from.lastModified())
        } else Nio.copy(from.toPath(), to.toPath(), COPY_ATTRIBUTES, NOFOLLOW_LINKS)
    }
    /** For good. A link goes, what it points to stays. */
    fun erase(file: File): Boolean {
        if (Nio.isDirectory(file.toPath(), NOFOLLOW_LINKS)) file.listFiles()?.forEach(::erase)
        return try { Nio.deleteIfExists(file.toPath()); true } catch (_: IOException) { false }
    }
}
