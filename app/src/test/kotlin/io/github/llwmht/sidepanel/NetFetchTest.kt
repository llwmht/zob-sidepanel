package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL

class NetFetchTest {
    private open class FakeConn(url: String, val code: Int, val body: ByteArray = ByteArray(0), val headers: Map<String, String> = emptyMap(), val type: String? = null) :
        HttpURLConnection(URL(url)) {
        override fun disconnect() {}
        override fun usingProxy() = false
        override fun connect() {}
        override fun getResponseCode() = code
        override fun getHeaderField(name: String?) = headers[name]
        override fun getInputStream(): InputStream = ByteArrayInputStream(body)
        override fun getContentType() = type
    }

    private val ip = { s: String -> InetAddress.getByName(s) }
    private val dns = mutableMapOf<String, List<InetAddress>>("api.example" to listOf(ip("93.184.216.34")), "other.example" to listOf(ip("8.8.8.8")))
    private val replies = mutableMapOf<String, () -> HttpURLConnection>()
    private val opened = ArrayList<FakeConn>()
    private val logs = ArrayList<String>()
    private var clock = 0L
    private val net = NetFetch(
        resolve = { h -> dns[h] ?: throw java.net.UnknownHostException(h) },
        open = { u -> (replies[u] ?: error("no reply for $u"))().also { opened.add(it as FakeConn) } },
        log = { logs.add(it) },
        now = { clock },
    )

    private fun reply(url: String, code: Int, body: String = "", headers: Map<String, String> = emptyMap(), type: String? = "application/json") {
        replies[url] = { FakeConn(url, code, body.toByteArray(Charsets.ISO_8859_1), headers, type) }
    }

    private fun failsWith(message: String, block: () -> Unit) {
        try { block(); fail("expected $message") } catch (e: NetException) { assertEquals(message, e.message) }
    }

    @Test fun privateAndSpecialAddressesAreNotPublic() {
        for (a in listOf("127.0.0.1", "::1", "0.0.0.0", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.62", "169.254.1.1",
            "100.64.0.1", "224.0.0.1", "fd00::1", "fe80::1", "::ffff:192.168.1.1",
            "::127.0.0.1", "64:ff9b::a00:1", "2002:c0a8:101::1",
            "192.0.0.1", "192.0.2.1", "198.18.0.1", "198.19.255.255", "198.51.100.1", "203.0.113.1", "64:ff9b:1::808:808", "::ffff:0:808:808")) assertFalse(a, isPublicAddress(ip(a)))
        for (a in listOf("8.8.8.8", "192.0.1.1", "198.17.0.1", "198.20.0.1", "203.0.114.1", "172.32.0.1", "100.128.0.1", "2606:4700::1111", "64:ff9b::808:808", "2002:808:808::1")) assertTrue(a, isPublicAddress(ip(a)))
    }

    @Test fun answersStatusTypeAndText() {
        reply("https://api.example/v1?q=1", 200, "{\"ok\":true}")
        val r = net.fetch("https://api.example/v1?q=1")
        assertEquals(200, r.getInt("status"))
        assertEquals("application/json", r.getString("contentType"))
        assertEquals("{\"ok\":true}", r.getString("text"))
        assertEquals("zob-sidepanel (widget)", opened[0].getRequestProperty("User-Agent"))
        assertFalse(opened[0].useCaches)
    }

    @Test fun anyFinalStatusIsPassedThrough() {
        reply("https://api.example/missing", 404, "nope")
        assertEquals(404, net.fetch("https://api.example/missing").getInt("status"))
    }

    @Test fun decodesTheDeclaredCharset() {
        reply("https://api.example/latin", 200, "café", type = "text/plain; charset=ISO-8859-1")
        assertEquals("café", net.fetch("https://api.example/latin").getString("text"))
    }

    @Test fun onlyHttps() {
        failsWith("Only https") { net.fetch("http://api.example/") }
        failsWith("Only https") { net.fetch("ftp://api.example/") }
    }

    @Test fun charactersBrowsersEscapeAreAccepted() {
        reply("https://api.example/w?titles=A%7CB%20C&f=%7B%22x%22%7D", 200, "ok")
        assertEquals("ok", net.fetch("https://api.example/w?titles=A|B C&f={\"x\"}").getString("text"))
        reply("https://api.example/go", 302, headers = mapOf("Location" to "/w?titles=A|B C&f={\"x\"}"))
        assertEquals("ok", net.fetch("https://api.example/go").getString("text"))
    }

    @Test fun anHttpsAddressThatCannotBeReadSaysSo() {
        failsWith("Bad address") { net.fetch("https://api.example/100%") }
        failsWith("Bad address") { net.fetch("https://my_host.example/") }
        reply("https://api.example/odd", 302, headers = mapOf("Location" to "/100%"))
        failsWith("Bad address") { net.fetch("https://api.example/odd") }
    }

    @Test fun privateHostsAreRefused() {
        dns["mixed.example"] = listOf(ip("8.8.8.8"), ip("10.0.0.1"))
        failsWith("Private address") { net.fetch("https://mixed.example/") }
        failsWith("Private address") { net.fetch("https://localhost/") }
        failsWith("Private address") { net.fetch("https://192.168.1.62:8770/api/layout") }
        assertTrue(opened.isEmpty())
    }

    @Test fun redirectsAreCheckedLikeTheFirstRequest() {
        reply("https://api.example/a", 302, headers = mapOf("Location" to "https://127.0.0.1/secret"))
        failsWith("Private address") { net.fetch("https://api.example/a") }
        reply("https://api.example/b", 301, headers = mapOf("Location" to "http://other.example/"))
        failsWith("Only https") { net.fetch("https://api.example/b") }
        reply("https://api.example/c", 302, headers = mapOf("Location" to "/d"))
        reply("https://api.example/d", 200, "done")
        assertEquals("done", net.fetch("https://api.example/c").getString("text"))
    }

    @Test fun atMostThreeRedirects() {
        for (i in 0..4) reply("https://api.example/r$i", 302, headers = mapOf("Location" to "https://api.example/r${i + 1}"))
        failsWith("Too many redirects") { net.fetch("https://api.example/r0") }
    }

    @Test fun bodiesOverTwoMebibytesAreRefused() {
        replies["https://api.example/big"] = { FakeConn("https://api.example/big", 200, ByteArray(2 * 1024 * 1024 + 1)) }
        failsWith("Too large") { net.fetch("https://api.example/big") }
    }

    @Test fun logsCarryTheHostOnly() {
        replies["https://api.example/secret-path?token=abc"] = { throw java.io.IOException("boom") }
        failsWith("Offline") { net.fetch("https://api.example/secret-path?token=abc") }
        assertTrue(logs.isNotEmpty())
        assertTrue(logs.none { it.contains("secret") || it.contains("token") })
    }

    @Test fun aRedirectToAPrivateNameIsRefused() {
        dns["lan.example"] = listOf(ip("10.0.0.1"))
        reply("https://api.example/go", 302, headers = mapOf("Location" to "https://lan.example/admin"))
        failsWith("Private address") { net.fetch("https://api.example/go") }
        assertEquals(1, opened.size)
    }

    @Test fun ipv6LiteralsAreJudgedToo() {
        failsWith("Private address") { net.fetch("https://[::1]/") }
        failsWith("Private address") { net.fetch("https://[::ffff:127.0.0.1]/") }
        failsWith("Private address") { net.fetch("https://user@127.0.0.1/") }
    }

    @Test fun slowHeadersAreCutOffAtTheDeadline() {
        val closed = java.util.concurrent.CountDownLatch(1)
        replies["https://api.example/headers"] = {
            clock = 4_400 // 100 ms left when the connection opens
            object : FakeConn("https://api.example/headers", 200) {
                override fun disconnect() { closed.countDown() }
                override fun getResponseCode(): Int {
                    if (!closed.await(3, java.util.concurrent.TimeUnit.SECONDS)) return 200
                    clock += 1000
                    throw java.io.IOException("closed")
                }
            }
        }
        failsWith("Too slow") { net.fetch("https://api.example/headers") }
    }

    @Test fun aDrippingSiteIsCutOffAtTheDeadline() {
        replies["https://api.example/drip"] = {
            object : FakeConn("https://api.example/drip", 200) {
                override fun getInputStream(): InputStream = object : InputStream() {
                    override fun read(): Int { clock += 1000; return 'x'.code }
                    override fun read(b: ByteArray, off: Int, len: Int): Int { clock += 1000; b[off] = 'x'.code.toByte(); return 1 }
                }
            }
        }
        failsWith("Too slow") { net.fetch("https://api.example/drip") }
        assertTrue("stopped near the deadline, at $clock ms", clock <= 6_000)
    }

    @Test fun slowRedirectHopsShareOneDeadline() {
        for (i in 0..3) replies["https://api.example/s$i"] = { clock += 2_000; FakeConn("https://api.example/s$i", 302, headers = mapOf("Location" to "https://api.example/s${i + 1}")) }
        failsWith("Too slow") { net.fetch("https://api.example/s0") }
        assertTrue(opened.size <= 3)
    }

    @Test fun runningOutOfMemoryIsTooLarge() {
        replies["https://api.example/oom"] = {
            object : FakeConn("https://api.example/oom", 200) {
                override fun getInputStream(): InputStream = object : InputStream() { override fun read(): Int = throw OutOfMemoryError() }
            }
        }
        failsWith("Too large") { net.fetch("https://api.example/oom") }
    }
}
