package io.github.llwmht.sidepanel

import java.io.File
import java.io.FileOutputStream

/** The user's layout, kept as `layout.json` in app storage. The panel validates it. */
class LayoutStore(private val dir: File) {

    /** The raw file, or null when missing, unreadable or larger than [MAX_BYTES]. */
    fun read(): String? {
        val f = File(dir, "layout.json")
        return try {
            if (!f.isFile || f.length() > MAX_BYTES) null else f.readText()
        } catch (e: Exception) {
            null
        }
    }

    /** Replaces the layout. Written to a temporary file first, on disk before the rename, so neither a crash nor a power cut leaves half a file. */
    @Synchronized fun write(text: String) {
        dir.mkdirs()
        val tmp = File(dir, "layout.json.tmp")
        FileOutputStream(tmp).use { it.write(text.toByteArray()); it.fd.sync() }
        val target = File(dir, "layout.json")
        if (!tmp.renameTo(target)) {
            target.delete()
            if (!tmp.renameTo(target)) error("could not save the layout")
        }
    }

    companion object {
        const val MAX_BYTES = 1024 * 1024
    }
}
