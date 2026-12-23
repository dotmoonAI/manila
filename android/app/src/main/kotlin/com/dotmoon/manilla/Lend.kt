package com.dotmoon.manilla

import android.content.ContentProvider
import android.content.ContentValues
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

/** Lends one file to the app you open it with. Only to that one, only to look, and only what you picked. */
class Lend : ContentProvider() {
    private fun file(uri: Uri) = File(uri.path.orEmpty())
    override fun onCreate() = true
    override fun getType(uri: Uri) = Manilla.kind(file(uri))
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        // Our own notes stay ours.
        val file = file(uri).canonicalFile
        if (mode != "r" || !file.path.startsWith("/storage/")) throw FileNotFoundException()
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    }
    override fun query(uri: Uri, columns: Array<String>?, where: String?, args: Array<String>?, order: String?) = file(uri).let { file ->
        val known = (columns?.toList() ?: listOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)).filter { it == OpenableColumns.DISPLAY_NAME || it == OpenableColumns.SIZE }
        MatrixCursor(known.toTypedArray(), 1).apply { addRow(known.map { if (it == OpenableColumns.SIZE) file.length() else file.name }) }
    }
    override fun insert(uri: Uri, values: ContentValues?) = null
    override fun update(uri: Uri, values: ContentValues?, where: String?, args: Array<String>?) = 0
    override fun delete(uri: Uri, where: String?, args: Array<String>?) = 0
    companion object { fun link(file: File): Uri = Uri.Builder().scheme("content").authority("com.dotmoon.manilla.lend").path(file.path).build() }
}
