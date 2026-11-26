package io.github.llwmht.sidepanel

import android.util.Log
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

data class HttpResult(val status: Int, val body: String)

/** One HTTPS request. Throws [IOException] when offline or timed out. Faked in tests. */
fun interface Http {
    fun request(method: String, url: String, headers: Map<String, String>, body: String?): HttpResult
}

fun Http.get(url: String, headers: Map<String, String> = emptyMap()) = request("GET", url, headers, null)

/**
 * Short timeouts: a request must end before the bridge's 5 s timeout (docs/bridge.md).
 */
object UrlConnectionHttp : Http {
    private const val CONNECT_MS = 2000
    private const val READ_MS = 2500

    override fun request(method: String, url: String, headers: Map<String, String>, body: String?): HttpResult {
        val u = URL(url)
        if (BuildConfig.DEBUG) Log.d(App.TAG, "http $method ${u.host}${u.path}")
        val c = u.openConnection() as HttpURLConnection
        try {
            c.connectTimeout = CONNECT_MS
            c.readTimeout = READ_MS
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
            val text = stream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
            return HttpResult(status, text)
        } catch (e: IOException) {
            throw e
        } catch (e: RuntimeException) {
            // Some Android versions throw runtime exceptions for network failures.
            throw IOException(e.message, e)
        } finally {
            c.disconnect()
        }
    }
}
