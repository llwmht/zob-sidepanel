package io.github.llwmht.sidepanel

import java.io.BufferedReader
import java.io.IOException
import java.io.Writer

/** Runs one shell command; its stdout trimmed, or null when it could not run (no root, refused, shell died). */
fun interface Shell {
    fun run(cmd: String): String?
}

/**
 * One `su` process for the app's lifetime: one root grant and one Magisk toast, not one per command. A dead shell is
 * re-opened once per command; after a failure no new `su` starts for [RETRY_MS], so a refused grant does not prompt
 * again at every battery broadcast.
 */
class RootShell(private val now: () -> Long = System::currentTimeMillis) : Shell {
    private var process: Process? = null
    private var input: Writer? = null
    private var output: BufferedReader? = null
    private var failedAt: Long? = null

    @Synchronized
    override fun run(cmd: String): String? {
        repeat(2) {
            if (process == null && !open()) return null
            try {
                return exec(cmd)
            } catch (e: IOException) {
                close()
            }
        }
        failedAt = now()
        return null
    }

    private fun open(): Boolean {
        failedAt?.let { if (now() - it < RETRY_MS) return false }
        return try {
            val p = ProcessBuilder("su").start()
            process = p
            input = p.outputStream.bufferedWriter()
            output = p.inputStream.bufferedReader()
            true
        } catch (e: IOException) {
            failedAt = now()
            false
        }
    }

    private fun exec(cmd: String): String {
        val w = input ?: throw IOException("no shell")
        val r = output ?: throw IOException("no shell")
        // stderr is dropped so the pipe never fills; the marker ends this command's output.
        w.write("( $cmd ) 2>/dev/null\necho $MARKER\n")
        w.flush()
        val out = StringBuilder()
        while (true) {
            val line = r.readLine() ?: throw IOException("shell ended")
            if (line == MARKER) return out.toString().trim()
            out.append(line).append('\n')
        }
    }

    private fun close() {
        process?.destroy()
        process = null
        input = null
        output = null
    }

    private companion object {
        const val MARKER = "__sidepanel_done__"
        const val RETRY_MS = 60_000L
    }
}
