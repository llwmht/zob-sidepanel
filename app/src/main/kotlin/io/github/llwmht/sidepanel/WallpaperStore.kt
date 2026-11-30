package io.github.llwmht.sidepanel

import java.io.File

/** The uploaded wallpaper, kept as `wallpaper.jpg` in app storage. */
class WallpaperStore(private val dir: File) {
    private val file get() = File(dir, "wallpaper.jpg")

    fun read(): ByteArray? = try { if (file.isFile) file.readBytes() else null } catch (e: Exception) { null }

    /** Written to a temporary file first so a failed upload never leaves half an image. */
    @Synchronized fun write(bytes: ByteArray) {
        dir.mkdirs()
        val tmp = File(dir, "wallpaper.jpg.tmp")
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(file)) {
            file.delete()
            if (!tmp.renameTo(file)) error("could not save the wallpaper")
        }
    }

    @Synchronized fun delete() { file.delete() }
}
