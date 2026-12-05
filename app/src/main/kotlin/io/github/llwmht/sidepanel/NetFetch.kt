package io.github.llwmht.sidepanel

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.URI
import java.net.URISyntaxException
import java.net.UnknownHostException

private const val NET_MAX_BYTES = 2 * 1024 * 1024
private const val NET_MAX_REDIRECTS = 3
private const val NET_TIMEOUT_MS = 4_000 // the bridge gives up after 5 s

class NetException(message: String) : Exception(message)

/** Whether [a] is on the public internet: not loopback, any-local, link-local, private, CGNAT, multicast or reserved. */
fun isPublicAddress(a: InetAddress): Boolean {
    if (a.isLoopbackAddress || a.isAnyLocalAddress || a.isLinkLocalAddress || a.isSiteLocalAddress || a.isMulticastAddress) return false
    val b = a.address.map { it.toInt() and 0xff }
    return when (a) {
        is Inet4Address -> !(b[0] == 0 || b[0] == 10 || b[0] >= 240 || (b[0] == 100 && b[1] in 64..127) ||
            (b[0] == 172 && b[1] in 16..31) || (b[0] == 192 && b[1] == 168))
        is Inet6Address -> (b[0] and 0xfe) != 0xfc // unique-local fc00::/7; IPv4-mapped come back as Inet4Address
        else -> false
    }
}

/**
 * `net.fetch`: a GET to a public https address for widgets, which browsers cannot reach because of CORS.
 * Every host on the way (redirects included) must resolve to public addresses only. Logs name the host, never the path.
 */
class NetFetch(
    private val resolve: (String) -> List<InetAddress>,
    private val open: (String) -> HttpURLConnection,
    private val log: (String) -> Unit = {},
) {
    fun fetch(url: String): JSONObject {
        var next = url.trim()
        for (hop in 0..NET_MAX_REDIRECTS) {
            val u = try { URI(next) } catch (e: URISyntaxException) { throw NetException("Only https") }
            val host = u.host
            if (!"https".equals(u.scheme, true) || host.isNullOrEmpty()) throw NetException("Only https")
            checkPublic(host)
            val c = try { open(next) } catch (e: IOException) { throw fail(host, "Offline") }
            try {
                c.requestMethod = "GET"
                c.useCaches = false
                c.instanceFollowRedirects = false
                c.connectTimeout = NET_TIMEOUT_MS
                c.readTimeout = NET_TIMEOUT_MS
                c.setRequestProperty("User-Agent", "zob-sidepanel (widget)")
                val code = c.responseCode
                val location = if (code in 300..399) c.getHeaderField("Location") else null
                if (location != null) {
                    next = u.resolve(location).toString()
                    continue
                }
                val stream = if (code >= 400) c.errorStream else c.inputStream
                val body = stream?.use { it.readNBytesUpTo(NET_MAX_BYTES + 1) } ?: ByteArray(0)
                if (body.size > NET_MAX_BYTES) throw fail(host, "Too large")
                val type = c.contentType
                return JSONObject().put("status", code).put("contentType", type ?: "").put("text", String(body, charsetOf(type)))
            } catch (e: IOException) {
                throw fail(host, "Offline")
            } catch (e: IllegalArgumentException) {
                throw fail(host, "Only https")
            } finally {
                c.disconnect()
            }
        }
        throw NetException("Too many redirects")
    }

    // shortcut: the host is resolved here and again by the connection, so a DNS answer that changes in between
    // (rebinding) is not caught; fine while every widget is reviewed, upgrade by connecting to the checked address
    // if widgets ever come from outside review.
    private fun checkPublic(host: String) {
        val h = host.trim('[', ']').lowercase()
        if (h == "localhost" || h.endsWith(".localhost")) throw fail(host, "Private address")
        val literal = h.contains(':') || Regex("""\d{1,3}(\.\d{1,3}){3}""").matches(h)
        val addresses = try { if (literal) listOf(InetAddress.getByName(h)) else resolve(h) } catch (e: UnknownHostException) { throw fail(host, "Offline") }
        if (addresses.isEmpty() || !addresses.all(::isPublicAddress)) throw fail(host, "Private address")
    }

    private fun fail(host: String, message: String): NetException {
        log("net $host: $message")
        return NetException(message)
    }

    private fun charsetOf(type: String?): java.nio.charset.Charset {
        val name = type?.let { Regex("""charset\s*=\s*["']?([^\s;"']+)""", RegexOption.IGNORE_CASE).find(it)?.groupValues?.get(1) } ?: return Charsets.UTF_8
        return try { java.nio.charset.Charset.forName(name) } catch (e: IllegalArgumentException) { Charsets.UTF_8 }
    }
}
