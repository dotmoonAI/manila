package com.dotmoon.manilla

import android.graphics.Bitmap
import android.media.ThumbnailUtils
import android.util.Size
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import java.util.concurrent.Semaphore

/** Small versions of your pictures. They are kept, so a folder you know is quick. */
object Small {
    private const val SIDE = 400
    private val busy = Semaphore(3)
    private fun room(cache: File) = File(cache, "small")
    fun of(file: File, cache: File): ByteArray? {
        val name = MessageDigest.getInstance("SHA-256").digest("${file.path}|${file.lastModified()}|${file.length()}".toByteArray()).take(12).joinToString("") { "%02x".format(it) }
        val kept = File(room(cache), name)
        try { if (kept.exists()) { kept.setLastModified(System.currentTimeMillis()); return kept.readBytes() } } catch (_: IOException) {}
        busy.acquireUninterruptibly()
        try {
            val small = ThumbnailUtils.createImageThumbnail(file, Size(SIDE, SIDE), null)
            val bytes = ByteArrayOutputStream().also { small.compress(Bitmap.CompressFormat.WEBP_LOSSY, 84, it) }.toByteArray()
            small.recycle()
            try { kept.parentFile?.mkdirs(); val new = File(kept.path + ".${System.nanoTime()}"); new.writeBytes(bytes); new.renameTo(kept) } catch (_: IOException) {}
            return bytes
        } catch (_: IOException) { return null } catch (_: RuntimeException) { return null } finally { busy.release() }
    }
    /** Keeps the ones you looked at last, up to 120 MB. */
    fun tidy(cache: File) { var sum = 0L; room(cache).listFiles()?.sortedByDescending { it.lastModified() }?.forEach { sum += it.length(); if (sum > 120_000_000) it.delete() } }

    /** Made when it is read, so the page can ask for many at once. */
    class Later(private val make: () -> ByteArray?) : InputStream() {
        private val made by lazy { (make() ?: ByteArray(0)).inputStream() }
        override fun read() = made.read()
        override fun read(b: ByteArray, off: Int, len: Int) = made.read(b, off, len)
        override fun available() = 1
    }
}
