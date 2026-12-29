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
private const val NET_DEADLINE_MS = 4_500L // one call, all hops and reads included: the bridge gives up after 5 s

class NetException(message: String) : Exception(message)

/** Whether [a] is on the public internet: not loopback, any-local, link-local, private, CGNAT, multicast or reserved. */
fun isPublicAddress(a: InetAddress): Boolean {
    if (a.isLoopbackAddress || a.isAnyLocalAddress || a.isLinkLocalAddress || a.isSiteLocalAddress || a.isMulticastAddress) return false
    val b = a.address.map { it.toInt() and 0xff }
    return when (a) {
        is Inet4Address -> !(b[0] == 0 || b[0] == 10 || b[0] >= 240 || (b[0] == 100 && b[1] in 64..127) ||
            (b[0] == 172 && b[1] in 16..31) || (b[0] == 192 && b[1] == 168) ||
            // IETF protocols, benchmarking, documentation
            (b[0] == 192 && b[1] == 0 && b[2] in setOf(0, 2)) || (b[0] == 198 && b[1] in 18..19) ||
            (b[0] == 198 && b[1] == 51 && b[2] == 100) || (b[0] == 203 && b[1] == 0 && b[2] == 113))
        // unique-local fc00::/7; IPv4-mapped (::ffff:a.b.c.d) come back as Inet4Address; IPv4-compatible (::a.b.c.d),
        // NAT64 (64:ff9b::/96) and 6to4 (2002::/16) are judged by the IPv4 inside them. Local NAT64 (64:ff9b:1::/48) and
        // IPv4-translated (::ffff:0:a.b.c.d) are never public.
        is Inet6Address -> when {
            (b[0] and 0xfe) == 0xfc -> false
            b.subList(0, 12).all { it == 0 } -> isPublicAddress(Inet4Address.getByAddress(a.address.copyOfRange(12, 16)))
            b[0] == 0x00 && b[1] == 0x64 && b[2] == 0xff && b[3] == 0x9b && b.subList(4, 12).all { it == 0 } ->
                isPublicAddress(Inet4Address.getByAddress(a.address.copyOfRange(12, 16)))
            b.subList(0, 6) == listOf(0x00, 0x64, 0xff, 0x9b, 0x00, 0x01) -> false
            b.subList(0, 12) == listOf(0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 0, 0) -> false
            b[0] == 0x20 && b[1] == 0x02 -> isPublicAddress(Inet4Address.getByAddress(a.address.copyOfRange(2, 6)))
            else -> true
        }
        else -> false
    }
}

/** [url] with the characters browsers escape by themselves escaped, which [URI] refuses as they are. */
private fun escaped(url: String) = buildString {
    for (c in url) if (c in " \"<>^`{|}") append("%%%02X".format(c.code)) else append(c)
}

/**
 * `net.fetch`: a GET to a public https address for widgets, which browsers cannot reach because of CORS.
 * Every host on the way (redirects included) must resolve to public addresses only. Logs name the host, never the path.
 */
class NetFetch(
    private val resolve: (String) -> List<InetAddress>,
    private val open: (String) -> HttpURLConnection,
    private val log: (String) -> Unit = {},
    private val now: () -> Long = System::currentTimeMillis,
) {
    fun fetch(url: String): JSONObject {
        var next = escaped(url.trim())
        val deadline = now() + NET_DEADLINE_MS
        val left = { (deadline - now()).toInt() }
        for (hop in 0..NET_MAX_REDIRECTS) {
            if (!next.startsWith("https://", true)) throw NetException("Only https")
            val u = try { URI(next) } catch (e: URISyntaxException) { throw NetException("Bad address") }
            val host = u.host
            if (host.isNullOrEmpty()) throw NetException("Bad address")
            checkPublic(host)
            if (left() <= 0) throw fail(host, "Too slow")
            val c = try { open(next) } catch (e: IOException) { throw fail(host, "Offline") }
            val cut = c.cutAfter(left().coerceAtLeast(1).toLong()) // headers sent a byte at a time pass the read timeout
            try {
                c.requestMethod = "GET"
                c.useCaches = false
                c.instanceFollowRedirects = false
                c.connectTimeout = left().coerceAtLeast(1)
                c.readTimeout = left().coerceAtLeast(1) // per read: the loop below also checks the deadline
                c.setRequestProperty("User-Agent", "zob-sidepanel (widget)")
                val code = c.responseCode
                val location = if (code in 300..399) c.getHeaderField("Location") else null
                if (location != null) {
                    next = u.resolve(escaped(location)).toString()
                    continue
                }
                val stream = if (code >= 400) c.errorStream else c.inputStream
                val body = try { stream?.use { readBefore(it, deadline, host) } ?: ByteArray(0) } catch (e: OutOfMemoryError) { throw fail(host, "Too large") }
                if (body.size > NET_MAX_BYTES) throw fail(host, "Too large")
                val type = c.contentType
                return JSONObject().put("status", code).put("contentType", type ?: "").put("text", String(body, charsetOf(type)))
            } catch (e: java.net.SocketTimeoutException) {
                throw fail(host, "Too slow")
            } catch (e: IOException) {
                throw fail(host, if (left() <= 0) "Too slow" else "Offline")
            } catch (e: IllegalArgumentException) {
                throw fail(host, "Bad address")
            } finally {
                cut.cancel()
                c.disconnect()
            }
        }
        throw NetException("Too many redirects")
    }

    /** At most NET_MAX_BYTES + 1 bytes of [input], read before [deadline] (a site sending a byte at a time cannot hold the thread). */
    private fun readBefore(input: java.io.InputStream, deadline: Long, host: String): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buf = ByteArray(16 * 1024)
        while (out.size() <= NET_MAX_BYTES) {
            val n = input.read(buf, 0, minOf(buf.size, NET_MAX_BYTES + 1 - out.size()))
            if (n < 0) break
            out.write(buf, 0, n)
            if (now() >= deadline) throw fail(host, "Too slow")
        }
        return out.toByteArray()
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
