package com.dotmoon.manilla

import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException

/** What you put on your folders: an icon and a color. They stay with the folder when it moves. */
class Looks(private val file: File) {
    private val all: JSONObject = try { JSONObject(file.readText()) } catch (_: IOException) { JSONObject() } catch (_: JSONException) { file.renameTo(File(file.path + ".broken")); JSONObject() }
    private fun save() { val new = File(file.path + ".new"); new.writeText(all.toString()); new.renameTo(file) }
    @Synchronized fun get(path: String): JSONObject? = all.optJSONObject(path)
    @Synchronized fun set(path: String, look: JSONObject) { all.put(path, look); save() }
    /** Something went from one place to another, with everything in it. */
    @Synchronized fun follow(pairs: List<Pair<String, String>>, stays: Boolean) {
        val new = pairs.flatMap { (from, to) -> all.keys().asSequence().filter { it == from || it.startsWith("$from/") }.map { Triple(it, to + it.drop(from.length), all.getJSONObject(it)) }.toList() }
        if (new.isEmpty()) return
        if (!stays) for ((was) in new) all.remove(was)
        for ((_, to, look) in new) all.put(to, look)
        save()
    }
}
