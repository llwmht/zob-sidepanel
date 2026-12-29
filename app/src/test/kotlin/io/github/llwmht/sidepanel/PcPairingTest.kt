package io.github.llwmht.sidepanel

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class PcPairingTest {
    /** A PinnedHttp that answers from [http] and pretends the TLS peer sent [cert]. */
    private class FakePinned(val pin: String?, val http: FakeHttp, val cert: ByteArray) : PinnedHttp(pin) {
        override val lastCertDer get() = if (pin == null) cert else null
        override fun request(method: String, url: String, headers: Map<String, String>, body: String?) =
            http.request(method, url, headers + ("pin" to (pin ?: "none")), body)
    }

    private val cert = "cert".toByteArray()
    private val http = FakeHttp()
    private fun pairing(peer: ByteArray = cert) = PcPairing { pin -> FakePinned(pin, http, peer) }

    private fun assertFails(message: String, block: () -> Unit) {
        try { block(); fail("expected PcException") } catch (e: PcException) { assertEquals(message, e.message) }
    }

    @Test
    fun codeMatchesSharedVector() {
        assertEquals("JEVVE-GNDPL", pairingCode("cert".toByteArray(), "nonce".toByteArray()))
    }

    @Test
    fun typedCodeIgnoresCaseAndDash() {
        assertTrue(codeMatches("JEVVE-GNDPL", "jevvegndpl"))
        assertTrue(codeMatches("JEVVE-GNDPL", " jevve - GNDPL "))
        assertFalse(codeMatches("JEVVE-GNDPL", "JEVVE-GNDPM"))
        assertFalse(codeMatches("JEVVE-GNDPL", "JEVVE"))
    }

    @Test
    fun sha256HexIsLowercase() {
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", sha256Hex("abc".toByteArray()))
    }

    @Test
    fun pairingStopsWhenCertDoesNotMatchCode() {
        http.then(200, """{"nonce":"bm9uY2U="}""")
        assertFails("This is not the computer showing the code") {
            pairing(peer = "other cert".toByteArray()).pair("192.168.1.10", 8771, "JEVVE-GNDPL-4XWBN", "Tablet")
        }
        assertEquals(listOf("GET"), http.requests.map { it.method })
    }

    @Test
    fun pairsOverAConnectionPinnedToTheReceivedCertificate() {
        http.then(200, """{"nonce":"bm9uY2U="}""").then(200, """{"token":"t0k","agentId":"a1","name":"Desk"}""")
        val (pc, token) = pairing().pair("192.168.1.10", 8771, "jevve gndpl 4xwbn", "Tablet")
        val fp = sha256Hex(cert)
        assertEquals(PairedPc("a1", "Desk", "192.168.1.10", 8771, fp), pc)
        assertEquals("t0k", token)
        val (get, post) = http.requests
        assertEquals("https://192.168.1.10:8771/pair", get.url)
        assertEquals("none", get.headers["pin"])
        assertEquals("POST", post.method)
        assertEquals(fp, post.headers["pin"])
        val body = JSONObject(post.body!!)
        assertEquals("JEVVEGNDPL4XWBN", body.getString("code"))
        assertEquals("Tablet", body.getString("deviceName"))
    }

    @Test
    fun wrongCodeAndClosedWindowAreReported() {
        http.then(200, """{"nonce":"bm9uY2U="}""").then(403, """{"error":"Wrong code"}""")
        assertFails("Wrong code") { pairing().pair("h", 8771, "JEVVE-GNDPL-4XWBN", "Tablet") }
        http.then(404)
        assertFails(PcPairing.CLOSED) { pairing().pair("h", 8771, "JEVVE-GNDPL-4XWBN", "Tablet") }
    }

    @Test
    fun ipv6AddressIsBracketed() {
        http.then(404)
        assertFails(PcPairing.CLOSED) { pairing().pair("fe80::1", 8771, "x", "Tablet") }
        assertEquals("https://[fe80::1]:8771/pair", http.requests.single().url)
    }
}
