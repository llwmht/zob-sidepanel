package io.github.llwmht.sidepanel

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class PcLinkTest {
    private object PlainCipher : SecretCipher {
        override fun encrypt(plain: String) = plain
        override fun decrypt(stored: String) = stored
    }

    private val store = PcStore(MapStore(), PlainCipher)
    private val http = FakeHttp()
    private var t = 0L
    private var resolved: (String) -> String? = { null }
    private var bursts = 0
    private val queued = mutableListOf<Runnable>()
    private val link = PcLink(store, httpFor = { http }, resolve = { resolved(it) }, rediscover = { bursts++ }, now = { t },
        background = { queued += it })
    private val snapshot = """{"agent":{"id":"a1","name":"Desk"},"stats":{},"media":null}"""

    private fun runQueued() { val q = queued.toList(); queued.clear(); q.forEach { it.run() } }

    private fun pair(id: String = "a1", name: String = "Desk", address: String = "192.168.1.10") =
        store.add(PairedPc(id, name, address, 8771, "f".repeat(64)), "tok-$id")

    @Test
    fun noPcGivesPairMessage() {
        val s = link.state()
        assertFalse(s.getBoolean("online"))
        assertEquals("Pair a computer in Settings", s.getString("error"))
        assertTrue(http.requests.isEmpty())
    }

    @Test
    fun stateCachedForOneSecond() {
        pair()
        http.then(200, snapshot).then(200, snapshot)
        val s = link.state()
        assertTrue(s.getBoolean("online"))
        assertEquals("Desk", s.getString("name"))
        assertTrue(s.has("stats"))
        val r = http.requests.single()
        assertEquals("GET", r.method)
        assertEquals("https://192.168.1.10:8771/state", r.url)
        assertEquals("Bearer tok-a1", r.headers["Authorization"])
        t = 999
        link.state()
        assertEquals(1, http.requests.size)
        t = 1000
        link.state()
        assertEquals(2, http.requests.size)
    }

    @Test
    fun claudeFlagSentWithin10s() {
        pair()
        http.then(200, snapshot).then(200, snapshot).then(200, snapshot)
        link.state(claude = true)
        t = 1000
        link.state() // the widget's mark still holds
        assertEquals(listOf("https://192.168.1.10:8771/state?claude=1", "https://192.168.1.10:8771/state?claude=1"), http.requests.map { it.url })
    }

    @Test
    fun claudeFlagNotSentAfter10s() {
        pair()
        http.then(200, snapshot).then(200, snapshot)
        link.state(claude = true)
        t = 10_000
        link.state()
        assertEquals(listOf("https://192.168.1.10:8771/state?claude=1", "https://192.168.1.10:8771/state"), http.requests.map { it.url })
    }

    @Test
    fun oneRequestInFlightPerPc() {
        pair()
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        http.respond = { entered.countDown(); release.await(5, TimeUnit.SECONDS); HttpResult(200, snapshot) }
        var first: JSONObject? = null
        val a = Thread { first = link.state() }.apply { start() }
        assertTrue(entered.await(5, TimeUnit.SECONDS))
        // A second caller does not wait for the request in flight: with no answer yet, it says so at once.
        val second = link.state()
        assertFalse(second.getBoolean("online"))
        assertEquals("Connecting to Desk", second.getString("error"))
        release.countDown()
        a.join(5000)
        assertTrue(first!!.getBoolean("online"))
        assertEquals(1, http.requests.size)
    }

    @Test
    fun callerDuringRequestGetsLastAnswer() {
        pair()
        http.then(200, snapshot)
        val old = link.state()
        t = 2000
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        http.respond = { entered.countDown(); release.await(5, TimeUnit.SECONDS); HttpResult(200, snapshot) }
        val a = Thread { link.state() }.apply { start() }
        assertTrue(entered.await(5, TimeUnit.SECONDS))
        assertEquals(old.toString(), link.state().toString())
        release.countDown()
        a.join(5000)
        assertEquals(2, http.requests.size)
    }

    @Test
    fun offlineAnswersFastAndBacksOff() {
        pair()
        http.thenOffline()
        val s = link.state()
        assertFalse(s.getBoolean("online"))
        assertEquals("Desk is offline", s.getString("error"))
        t = 4999
        assertEquals("Desk is offline", link.state().getString("error"))
        assertEquals(1, http.requests.size)
        t = 5000
        http.then(200, snapshot)
        assertTrue(link.state().getBoolean("online"))
        assertEquals(2, http.requests.size)
    }

    @Test
    fun unauthorizedSaysPairAgain() {
        pair()
        http.then(401)
        assertEquals(JSONObject().put("online", false).put("error", "Pair again (Settings)").toString(), link.state().toString())
        // A refused certificate pin reads the same.
        t = 5000
        http.respond = { throw PcException(PinnedHttp.PAIR_AGAIN) }
        assertEquals("Pair again (Settings)", link.state().getString("error"))
    }

    @Test
    fun addressRefreshedByAgentId() {
        pair()
        var asked = 0
        resolved = { id -> asked++; if (id == "a1") "192.168.1.20" else null }
        http.respond = { r -> if ("192.168.1.10" in r.url) throw ConnectException("refused") else HttpResult(200, snapshot) }
        assertEquals("Desk is offline", link.state().getString("error"))
        assertEquals(1, asked)
        assertEquals("192.168.1.20", store.list().single().address)
        // No 5 s back-off: the next poll goes straight to the new address.
        assertTrue(link.state().getBoolean("online"))
        assertEquals(listOf("https://192.168.1.10:8771/state", "https://192.168.1.20:8771/state"), http.requests.map { it.url })
    }

    @Test
    fun anotherPcAtTheOldAddressResolvesToo() {
        pair()
        http.respond = { r -> if ("192.168.1.10" in r.url) throw PcException(PinnedHttp.PAIR_AGAIN) else HttpResult(200, snapshot) }
        // Nothing new known yet: the message, and a short mDNS run.
        assertEquals("Pair again (Settings)", link.state().getString("error"))
        assertEquals(1, bursts)
        resolved = { "192.168.1.20" }
        t = 5000
        link.state()
        assertEquals("192.168.1.20", store.list().single().address)
        assertTrue(link.state().getBoolean("online"))
        assertEquals(1, bursts)
    }

    @Test
    fun readTimeoutResolvesToo() {
        pair()
        resolved = { "192.168.1.20" }
        http.respond = { throw SocketTimeoutException("Read timed out") }
        assertEquals("Desk is offline", link.state().getString("error"))
        assertEquals("192.168.1.20", store.list().single().address)
        assertEquals(0, bursts)
    }

    @Test
    fun oneHttpRequestPerCallAgainstFailingPc() {
        pair()
        var n = 20
        resolved = { "192.168.1.${n++}" }
        http.respond = { throw ConnectException("refused") }
        link.state()
        assertEquals(1, http.requests.size)
        link.action(JSONObject().put("type", "media").put("action", "play"))
        assertEquals(2, http.requests.size)
        try { link.cover("ab"); fail("expected offline") } catch (e: PcException) { assertEquals("Desk is offline", e.message) }
        assertEquals(3, http.requests.size)
    }

    @Test
    fun actionAndCoverBackOffWhilePcFails() {
        pair()
        http.thenOffline()
        link.state()
        t = 4999
        assertEquals("Desk is offline", link.action(JSONObject().put("type", "media").put("action", "play")).getString("error"))
        try { link.cover("ab"); fail("expected offline") } catch (e: PcException) { assertEquals("Desk is offline", e.message) }
        assertEquals(1, http.requests.size)
    }

    @Test
    fun noRetryWhenAddressUnchanged() {
        pair()
        resolved = { "192.168.1.10" }
        http.respond = { throw ConnectException("refused") }
        assertEquals("Desk is offline", link.state().getString("error"))
        assertEquals(1, http.requests.size)
        assertEquals(1, bursts) // nothing new: ask for a short mDNS run
    }

    @Test
    fun actionForwardsOnlyKnownFields() {
        pair()
        http.then(200, """{"ok":true}""").then(200, """{"ok":true}""")
        val r = link.action(JSONObject().put("type", "volume").put("percent", 40).put("path", "C:\\x").put("id", 5).put("keys", "ctrl+alt+del"))
        assertTrue(r.getBoolean("ok"))
        val req = http.requests.single()
        assertEquals("POST", req.method)
        assertEquals("https://192.168.1.10:8771/action", req.url)
        assertEquals("Bearer tok-a1", req.headers["Authorization"])
        assertEquals(JSONObject().put("type", "volume").put("percent", 40).toString(), req.body)
        link.action(JSONObject().put("type", "media").put("action", "next").put("percent", "40"))
        assertEquals(JSONObject().put("type", "media").put("action", "next").toString(), http.requests[1].body)
    }

    @Test
    fun actionWithoutPcOrOffline() {
        assertEquals("Pair a computer in Settings", link.action(JSONObject().put("type", "media")).getString("error"))
        pair()
        http.thenOffline()
        val r = link.action(JSONObject().put("type", "macro").put("id", "m1"))
        assertFalse(r.getBoolean("ok"))
        assertEquals("Desk is offline", r.getString("error"))
    }

    @Test
    fun listShowsOnlineFromLastResult() {
        pair()
        pair("a2", "Laptop", "192.168.1.11")
        val before = link.list()
        assertEquals(2, before.length())
        assertFalse(before.getJSONObject(0).getBoolean("online"))
        assertTrue(http.requests.isEmpty())
        queued.clear() // the first list's probes (listProbesPcs)
        http.then(200, snapshot)
        link.state()
        val after = link.list()
        assertEquals(
            JSONObject().put("id", "a1").put("name", "Desk").put("online", true).put("selected", true).put("seenAt", 0L).toString(),
            after.getJSONObject(0).toString(),
        )
        assertEquals(
            JSONObject().put("id", "a2").put("name", "Laptop").put("online", false).put("selected", false).toString(),
            after.getJSONObject(1).toString(),
        )
        link.select("a2")
        assertTrue(link.list().getJSONObject(1).getBoolean("selected"))
    }

    @Test
    fun coverAsDataUrl() {
        pair()
        http.respond = { r ->
            if (r.url.endsWith("?v=ab12")) HttpResult(200, byteArrayOf(1, 2, 3, -1), "image/png; charset=binary") else HttpResult(404, "")
        }
        assertEquals("data:image/png;base64,AQID/w==", link.cover("ab12"))
        assertEquals("Bearer tok-a1", http.requests[0].headers["Authorization"])
        assertNull(link.cover("cd34"))
        try { link.cover("../x"); fail("expected a bad version to be refused") } catch (e: IllegalArgumentException) {}
        assertEquals(2, http.requests.size)
    }

    @Test
    fun listProbesPcsInTheBackgroundEvery30s() {
        pair()
        pair("a2", "Laptop", "192.168.1.11")
        http.respond = { r -> if ("192.168.1.11" in r.url) HttpResult(200, snapshot) else throw ConnectException("refused") }
        assertFalse(link.list().getJSONObject(1).getBoolean("online"))
        assertTrue(http.requests.isEmpty()) // never on the caller's thread
        assertEquals(1, queued.size) // one task, the PCs one after another
        runQueued()
        assertEquals(listOf("https://192.168.1.10:8771/state", "https://192.168.1.11:8771/state"), http.requests.map { it.url })
        assertEquals("Bearer tok-a2", http.requests[1].headers["Authorization"])
        val l = link.list()
        assertFalse(l.getJSONObject(0).getBoolean("online"))
        assertTrue(l.getJSONObject(1).getBoolean("online"))
        // Not again within 30 s, even with list polled every 5 s.
        t = 29_999
        link.list()
        assertTrue(queued.isEmpty())
        t = 30_000
        link.list()
        runQueued()
        assertEquals(4, http.requests.size)
    }

    @Test
    fun probeFailureNeitherThrowsNorSkipsTheNextPc() {
        pair()
        pair("a2", "Laptop", "192.168.1.11")
        http.respond = { r -> if ("192.168.1.10" in r.url) throw IllegalStateException("keystore") else HttpResult(200, snapshot) }
        link.list()
        runQueued()
        assertEquals(2, http.requests.size)
        assertTrue(link.list().getJSONObject(1).getBoolean("online"))
    }

    @Test
    fun aProbeOutOfMemoryNeitherThrowsNorSkipsTheNextPc() {
        pair()
        pair("a2", "Laptop", "192.168.1.11")
        http.respond = { r -> if ("192.168.1.10" in r.url) throw OutOfMemoryError() else HttpResult(200, snapshot) }
        link.list()
        runQueued()
        assertTrue(link.list().getJSONObject(1).getBoolean("online"))
    }

    @Test
    fun listDoesNotProbeAPcAnsweredRecently() {
        pair()
        http.then(200, snapshot)
        link.state()
        t = 29_999
        link.list()
        assertTrue(queued.isEmpty())
    }

    private val full = """{"agent":{"id":"a1","name":"Desk","version":"1.9.0"},"stats":{"cpu":{"load":22.6},"ram":{"usedGB":15.7,"totalGB":32}},
        "media":{"title":"Song","artist":"Band","playing":true}}"""

    @Test
    fun summaryOfFullState() {
        val s = PcLink.summaryOf(JSONObject(full))
        assertEquals("1.9.0", s.getString("version"))
        assertEquals(23, s.getInt("cpu"))
        assertEquals(49, s.getInt("ram"))
        assertEquals("Song", s.getJSONObject("playing").getString("title"))
        assertEquals("Band", s.getJSONObject("playing").getString("artist"))
    }

    @Test
    fun summaryOfLeavesOutWhatIsUnknown() {
        assertFalse(PcLink.summaryOf(JSONObject("""{"stats":{"cpu":{"load":null}}}""")).has("cpu"))
        assertFalse(PcLink.summaryOf(JSONObject("""{"stats":{"ram":{"usedGB":0,"totalGB":0}}}""")).has("ram"))
        assertTrue(PcLink.summaryOf(JSONObject("""{"stats":{},"media":null}""")).length() == 0)
        assertFalse(PcLink.summaryOf(JSONObject("""{"media":{"title":"Song","artist":"B","playing":false}}""")).has("playing"))
        assertFalse(PcLink.summaryOf(JSONObject("""{"media":{"title":"","artist":"B","playing":true}}""")).has("playing"))
    }

    @Test
    fun summaryOfMissingArtistIsEmpty() {
        val s = PcLink.summaryOf(JSONObject("""{"media":{"title":"Song","playing":true}}"""))
        assertEquals("", s.getJSONObject("playing").getString("artist"))
    }

    @Test
    fun listCarriesSummaryAndSeenAtWhileOnline() {
        pair()
        t = 1000
        http.then(200, full)
        link.state()
        val o = link.list().getJSONObject(0)
        assertEquals(23, o.getInt("cpu"))
        assertEquals(49, o.getInt("ram"))
        assertEquals("Song", o.getJSONObject("playing").getString("title"))
        assertEquals(1000L, o.getLong("seenAt"))
        assertFalse(o.has("error"))
    }

    @Test
    fun listAfterNetworkFailureKeepsSeenAtWithoutSummaryOrError() {
        pair()
        t = 1000
        http.then(200, full).thenOffline()
        link.state()
        t = 7000
        link.state()
        val o = link.list().getJSONObject(0)
        assertFalse(o.getBoolean("online"))
        assertFalse(o.has("cpu") || o.has("ram") || o.has("playing"))
        assertEquals(1000L, o.getLong("seenAt"))
        assertFalse(o.has("error"))
    }

    @Test
    fun listShowsErrorWordsWhenPairingIsRejected() {
        pair()
        http.then(401)
        link.state()
        val o = link.list().getJSONObject(0)
        assertEquals("Pair again (Settings)", o.getString("error"))
        assertFalse(o.has("seenAt"))
    }

    @Test
    fun listOfAPcThatNeverAnsweredHasNeitherSeenAtNorError() {
        pair()
        val o = link.list().getJSONObject(0)
        assertFalse(o.has("seenAt") || o.has("error"))
    }
}
