package com.dotmoon.manilla

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException

/** Android has no recycle bin for files, so Manilla brings one. What is in there goes after 30 days, or when you say so. `rooms` are its places, one on each disk. */
class Bin(private val file: File, private val rooms: () -> List<File>, private val now: () -> Long = System::currentTimeMillis) {
    private class Thrown(val at: File, val was: File, val time: Long)
    private val all = mutableListOf<Thrown>()

    init {
        try { val saved = JSONArray(file.readText()); for (i in 0 until saved.length()) saved.getJSONObject(i).let { all += Thrown(File(it.getString("at")), File(it.getString("was")), it.getLong("time")) } } catch (_: IOException) {} catch (_: JSONException) {}
    }
    private fun save() { val new = File(file.path + ".new"); new.writeText(JSONArray(all.map { JSONObject().put("at", it.at.path).put("was", it.was.path).put("time", it.time) }).toString()); new.renameTo(file) }

    @get:Synchronized val empty get() = all.none { Files.there(it.at) }
    @Synchronized fun list(): List<JSONObject> = all.filter { Files.there(it.at) }.asReversed().map { Files.item(it.at, true).put("name", it.was.name).put("where", it.was.parentFile?.name).put("time", it.time / 1000) }

    /** The same disk is quick, and never needs more space. */
    private fun room(file: File) = rooms().maxByOrNull { room -> room.path.zip(file.path).takeWhile { (a, b) -> a == b }.size } ?: throw Problem(Files.FAILED)
    @Synchronized fun take(files: List<File>) {
        try {
            for (one in files) {
                val room = room(one).apply { mkdirs(); File(this, ".nomedia").createNewFile() }
                val at = File(generateSequence(now()) { it + 1 }.map { File(room, it.toString(36)) }.first { it.mkdir() || !it.exists() && throw Problem(Files.FAILED) }, one.name)
                try { Files.carry(one, at) } catch (e: Exception) { at.parentFile?.delete(); throw e }
                all += Thrown(at, one, now())
            }
        } catch (_: IOException) { throw Problem(Files.FAILED) } finally { save() }
    }
    /** Puts back what was at these places last. */
    @Synchronized fun undo(places: List<File>) = places.asReversed().forEach { was -> back(all.lastOrNull { it.was == was } ?: throw Problem(Files.GONE)) }
    @Synchronized fun putBack(files: List<File>): List<Pair<String, String>> = mine(files).map { it.at.path to back(it).path }
    private fun back(one: Thrown): File {
        val home = one.was.parentFile!!
        if (!home.isDirectory && !home.mkdirs()) throw Problem(Files.FAILED)
        val to = Files.free(home, one.was.name, one.at.isDirectory)
        Files.carry(one.at, to)
        one.at.parentFile?.delete(); all -= one; save()
        return to
    }
    private fun mine(files: List<File>) = files.map { f -> all.find { it.at == f } ?: throw Problem(Files.GONE) }
    /** For good, and only what is in the bin. */
    @Synchronized fun erase(files: List<File>) { for (one in mine(files)) { if (!Files.erase(one.at)) throw Problem(Files.FAILED); one.at.parentFile?.delete(); all -= one }; save() }
    @Synchronized fun tidy() { val old = all.filter { now() - it.time > MONTH || !Files.there(it.at) }; if (old.isNotEmpty()) { for (one in old) { Files.erase(one.at); one.at.parentFile?.delete(); all -= one }; save() } }
    private companion object { const val MONTH = 30L * 24 * 3600 * 1000 }
}
