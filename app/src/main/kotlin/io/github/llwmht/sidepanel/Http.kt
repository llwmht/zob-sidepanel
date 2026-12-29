package io.github.llwmht.sidepanel

import android.util.Log
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.Timer
import java.util.TimerTask

data class HttpResult(val status: Int, val body: String) {
    /** The body as received and its Content-Type, for binary replies (a PC's cover image); not part of equality. */
    var bytes: ByteArray = body.toByteArray(Charsets.UTF_8)
        private set
    var contentType: String? = null
        private set

    constructor(status: Int, bytes: ByteArray, contentType: String?) : this(status, bytes.toString(Charsets.UTF_8)) {
        this.bytes = bytes
        this.contentType = contentType
    }
}

/** One HTTPS request. Throws [IOException] when offline or timed out. Faked in tests. */
fun interface Http {
    fun request(method: String, url: String, headers: Map<String, String>, body: String?): HttpResult
}

fun Http.get(url: String, headers: Map<String, String> = emptyMap()) = request("GET", url, headers, null)

/**
 * Short timeouts by default: a request must end before the bridge's 5 s timeout (docs/bridge.md).
 * [readMs] is longer for Spotify's token endpoint: Spotify may replace the refresh token on each refresh, so a reply
 * lost to a timeout would leave only a dead refresh token and sign the owner out.
 */
class UrlConnectionHttp(private val readMs: Int = 2500) : Http {
    private val connectMs = 2000

    override fun request(method: String, url: String, headers: Map<String, String>, body: String?): HttpResult {
        val u = URL(url)
        if (BuildConfig.DEBUG) Log.d(App.TAG, "http $method ${u.host}${u.path}")
        return (u.openConnection() as HttpURLConnection).exchange(method, headers, body, connectMs, readMs)
    }
}

private const val MAX_REPLY = 5 * 1024 * 1024 // above the PC agent's largest cover image, 4 MiB
private const val EXCHANGE_MS = 15_000L // above the longest connect and read timeouts together

private val watchdog = Timer("http-deadline", true)

/** Closes this connection after [ms], which ends any wait on it with an IOException. Cancel the task when done. */
internal fun HttpURLConnection.cutAfter(ms: Long): TimerTask {
    val c = this
    val cut = object : TimerTask() {
        // Nothing may escape: it would end the timer and the app.
        override fun run() { try { c.disconnect() } catch (e: Throwable) { } }
    }
    watchdog.schedule(cut, ms, 1000) // again each second: the platform may retry once on a new connection
    return cut
}

/**
 * Sends one request on this connection, reads the reply and disconnects. [connectMs] and [readMs] bound one wait each;
 * [deadlineMs] bounds the whole exchange, and a reply over [MAX_REPLY] is refused.
 */
internal fun HttpURLConnection.exchange(
    method: String, headers: Map<String, String>, body: String?, connectMs: Int, readMs: Int, deadlineMs: Long = EXCHANGE_MS,
): HttpResult {
    val c = this
    val cut = cutAfter(deadlineMs)
    try {
        c.connectTimeout = connectMs
        c.readTimeout = readMs
        c.requestMethod = method
        c.instanceFollowRedirects = false
        headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
        if (method == "PUT" || method == "POST") {
            // Spotify refuses a PUT/POST without a length, so an empty body is still sent.
            val bytes = (body ?: "").toByteArray(Charsets.UTF_8)
            c.doOutput = true
            c.setFixedLengthStreamingMode(bytes.size)
            c.outputStream.use { it.write(bytes) }
        }
        val status = c.responseCode
        val stream = if (status >= 400) c.errorStream else c.inputStream
        val bytes = stream?.use { it.readNBytesUpTo(MAX_REPLY + 1) } ?: ByteArray(0)
        if (bytes.size > MAX_REPLY) throw IOException("Reply too large")
        return HttpResult(status, bytes, c.contentType)
    } catch (e: IOException) {
        throw e
    } catch (e: RuntimeException) {
        // Some Android versions throw runtime exceptions for network failures.
        throw IOException(e.message, e)
    } finally {
        cut.cancel()
        c.disconnect()
    }
}
