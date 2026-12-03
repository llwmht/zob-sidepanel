package io.github.llwmht.sidepanel

import java.io.BufferedReader
import java.io.IOException
import java.io.Writer

/** Runs one shell command; its stdout trimmed, or null when it could not run (no root, refused, shell died). */
fun interface Shell {
    fun run(cmd: String): String?
}

/**
 * One `su` process for the app's lifetime: one root grant and one Magisk toast, not one per command. A shell that
 * had answered and then died is opened again at once; a `su` that never answered (refused) is not, and no new one
 * starts for a minute, then two, four… up to an hour, so a refused grant does not prompt at every battery broadcast.
 */
class RootShell(
    private val now: () -> Long = System::currentTimeMillis,
    private val start: () -> Process = { ProcessBuilder("su").start() },
) : Shell {
    private var process: Process? = null
    private var input: Writer? = null
    private var output: BufferedReader? = null
    private var answered = false
    private var failedAt: Long? = null
    private var retryMs = FIRST_RETRY_MS

    @Synchronized
    override fun run(cmd: String): String? {
        if (process == null && !open()) return null
        try {
            return exec(cmd)
        } catch (e: IOException) {
            val hadAnswered = answered
            close()
            if (hadAnswered && open()) {
                try {
                    return exec(cmd)
                } catch (e: IOException) {
                    close()
                }
            }
        }
        failed()
        return null
    }

    private fun open(): Boolean {
        failedAt?.let { if (now() - it < retryMs) return false }
        return try {
            val p = start()
            process = p
            input = p.outputStream.bufferedWriter()
            output = p.inputStream.bufferedReader()
            answered = false
            true
        } catch (e: IOException) {
            failed()
            false
        }
    }

    private fun failed() {
        if (failedAt != null) retryMs = minOf(retryMs * 2, MAX_RETRY_MS)
        failedAt = now()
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
            if (line == MARKER) {
                answered = true
                failedAt = null
                retryMs = FIRST_RETRY_MS
                return out.toString().trim()
            }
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
        const val FIRST_RETRY_MS = 60_000L
        const val MAX_RETRY_MS = 3_600_000L
    }
}
