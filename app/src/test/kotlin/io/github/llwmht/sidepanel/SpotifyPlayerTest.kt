package io.github.llwmht.sidepanel

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class SpotifyPlayerTest {
    private val f = AuthFixture().connect()
    private val player = SpotifyPlayer(f.http, f.auth)

    private val playing = """
        {"device":{"id":"d1","is_active":true,"name":"Phone","type":"Smartphone","volume_percent":40,"supports_volume":true},
         "progress_ms":61000,"is_playing":true,"shuffle_state":true,"repeat_state":"context",
         "item":{"id":"t1","uri":"spotify:track:t1","name":"Song","duration_ms":200000,"artists":[{"name":"A"},{"name":"B"}],
           "album":{"name":"Alb","images":[{"url":"big","width":640},{"url":"mid","width":300},{"url":"small","width":64}]}}}
    """.trimIndent()

    @Test fun mapsPlayer() {
        f.http.then(200, playing)
        val s = player.state()
        val r = f.http.requests.single()
        assertEquals("GET", r.method)
        assertEquals("https://api.spotify.com/v1/me/player", r.url)
        assertEquals("Bearer at1", r.headers["Authorization"])
        assertTrue(s.getBoolean("connected"))
        assertTrue(s.getBoolean("playing"))
        assertEquals(61000, s.getLong("progressMs"))
        val t = s.getJSONObject("track")
        assertEquals("Song", t.getString("title"))
        assertEquals("A, B", t.getString("artists"))
        assertEquals("Alb", t.getString("album"))
        assertEquals("mid", t.getString("imageUrl"))
        assertEquals(200000, t.getLong("durationMs"))
        assertEquals("t1", t.getString("id"))
        assertEquals("spotify:track:t1", t.getString("uri"))
        assertTrue(s.getBoolean("shuffle"))
        assertEquals("context", s.getString("repeat"))
        val d = s.getJSONObject("device")
        assertEquals("d1", d.getString("id")); assertEquals("Phone", d.getString("name")); assertEquals("Smartphone", d.getString("type"))
        assertEquals(40, d.getInt("volumePercent")); assertTrue(d.getBoolean("supportsVolume"))
        assertFalse(s.has("error"))
    }

    @Test fun smallImagesFallBackToFirst() {
        f.http.then(200, playing.replace("\"width\":640", "\"width\":150").replace("\"width\":300", "\"width\":100"))
        assertEquals("big", player.state().getJSONObject("track").getString("imageUrl"))
    }

    @Test fun noContentIsIdle() {
        f.http.then(204)
        val s = player.state()
        assertTrue(s.getBoolean("connected")); assertFalse(s.getBoolean("playing"))
        assertTrue(s.isNull("track")); assertTrue(s.isNull("device")); assertEquals(0, s.getLong("progressMs"))
    }

    @Test fun nullItemIsIdle() {
        f.http.then(200, JSONObject(playing).put("item", JSONObject.NULL).toString())
        val s = player.state()
        assertTrue(s.isNull("track"))
        assertEquals("d1", s.getJSONObject("device").getString("id"))
    }

    @Test fun retriesOnceOn401() {
        f.http.then(401, "{}").then(200, f.tokenReply(access = "at2")).then(200, playing)
        assertTrue(player.state().getBoolean("playing"))
        assertEquals("Bearer at2", f.http.requests.last().headers["Authorization"])

        f.http.then(401, "{}").then(200, f.tokenReply(access = "at3")).then(401, "{}")
        assertEquals("Spotify refused the request (401)", player.state().getString("error"))
    }

    @Test fun concurrentCallsRefreshOnce() {
        f.clock += 3_600_000
        val gate = CountDownLatch(1)
        f.http.respond = { r ->
            if (r.url.contains("accounts.spotify.com")) { gate.await(2, TimeUnit.SECONDS); HttpResult(200, f.tokenReply(access = "at2")) }
            else HttpResult(200, playing)
        }
        val pool = Executors.newFixedThreadPool(2)
        val a = pool.submit<JSONObject> { player.state() }
        val b = pool.submit<JSONObject> { player.state() }
        Thread.sleep(200)
        gate.countDown()
        assertTrue(a.get(3, TimeUnit.SECONDS).getBoolean("playing"))
        assertTrue(b.get(3, TimeUnit.SECONDS).getBoolean("playing"))
        pool.shutdownNow()
        assertEquals(1, f.http.requests.count { it.body?.contains("grant_type=refresh_token") == true })
    }

    private fun playError(status: Int, body: String = "{}"): String {
        f.http.then(status, body)
        return assertThrows(SpotifyException::class.java) { player.play() }.message!!
    }

    @Test fun errorMapping() {
        assertEquals("Spotify Premium is needed to control playback", playError(403))
        assertEquals("No active device. Pick one from the list.",
            playError(404, """{"error":{"status":404,"message":"Player command failed: No active device found","reason":"NO_ACTIVE_DEVICE"}}"""))
        assertEquals("Spotify is busy, try again in a moment", playError(429))
        assertEquals("Spotify error 500", playError(500))
        f.http.queue.addLast(IOException("down"))
        assertEquals("Offline", assertThrows(SpotifyException::class.java) { player.play() }.message)
    }

    @Test fun stateCarriesErrors() {
        f.http.then(429)
        val s = player.state()
        assertTrue(s.getBoolean("connected"))
        assertEquals("Spotify is busy, try again in a moment", s.getString("error"))
        assertTrue(s.isNull("track"))
    }

    @Test fun requests() {
        repeat(8) { f.http.then(204) }
        player.play(); player.pause(); player.next(); player.previous()
        player.seek(61000); player.volume(140); player.volume(-3); player.transfer("d1", true)
        val r = f.http.requests
        val base = "https://api.spotify.com/v1/me/player"
        assertEquals(listOf(
            "PUT $base/play", "PUT $base/pause", "POST $base/next", "POST $base/previous",
            "PUT $base/seek?position_ms=61000", "PUT $base/volume?volume_percent=100", "PUT $base/volume?volume_percent=0", "PUT $base",
        ), r.map { it.method + " " + it.url })
        val body = JSONObject(r.last().body!!)
        assertEquals("d1", body.getJSONArray("device_ids").getString(0)); assertTrue(body.getBoolean("play"))
        assertTrue(r.all { it.headers["Authorization"] == "Bearer at1" })
    }

    @Test fun devices() {
        f.http.then(200, """{"devices":[{"id":"d1","is_active":true,"name":"Phone","type":"Smartphone","volume_percent":40,"supports_volume":true},
            {"id":null,"is_active":false,"name":"Restricted","type":"Speaker","volume_percent":null,"supports_volume":false}]}""")
        val list = player.devices()
        assertEquals("https://api.spotify.com/v1/me/player/devices", f.http.requests.single().url)
        assertEquals(1, list.length())
        val d = list.getJSONObject(0)
        assertEquals("d1", d.getString("id")); assertTrue(d.getBoolean("active")); assertEquals(40, d.getInt("volumePercent"))
    }

    private fun track(n: Int) =
        """{"type":"track","id":"t$n","uri":"spotify:track:t$n","name":"Song $n","duration_ms":${n * 1000},
            "artists":[{"name":"A$n"}],"album":{"name":"Alb$n","images":[{"url":"img$n","width":300}]}}"""

    @Test fun shuffleAndRepeat() {
        repeat(3) { f.http.then(204) }
        player.shuffle(true); player.repeat("track")
        assertThrows(IllegalArgumentException::class.java) { player.repeat("all") }
        player.repeat("off")
        val base = "https://api.spotify.com/v1/me/player"
        assertEquals(listOf("PUT $base/shuffle?state=true", "PUT $base/repeat?state=track", "PUT $base/repeat?state=off"),
            f.http.requests.map { it.method + " " + it.url })
    }

    @Test fun queueKeepsOrderAndCapsAtTen() {
        f.http.then(200, """{"currently_playing":${track(0)},"queue":[${(1..12).joinToString(",") { track(it) }}]}""")
        val q = player.queue()
        assertEquals("GET https://api.spotify.com/v1/me/player/queue", f.http.requests.single().let { it.method + " " + it.url })
        assertEquals(10, q.length())
        assertEquals((1..10).map { "Song $it" }, (0 until 10).map { q.getJSONObject(it).getString("title") })
        val first = q.getJSONObject(0)
        assertEquals("A1", first.getString("artists")); assertEquals("Alb1", first.getString("album"))
        assertEquals("img1", first.getString("imageUrl")); assertEquals(1000, first.getLong("durationMs"))
        assertEquals("spotify:track:t1", first.getString("uri"))
    }

    @Test fun queueMapsEpisodes() {
        f.http.then(200, """{"currently_playing":null,"queue":[{"type":"episode","uri":"spotify:episode:e1","name":"Ep","duration_ms":5,
            "images":[{"url":"epimg","width":300}],"show":{"name":"Show"}}]}""")
        val e = player.queue().getJSONObject(0)
        assertEquals("Ep", e.getString("title")); assertEquals("Show", e.getString("artists")); assertEquals("epimg", e.getString("imageUrl"))
        assertTrue(e.isNull("id"))
    }

    @Test fun localTracksHaveNoIdOrUri() {
        val local = """{"type":"track","id":null,"uri":"spotify:local:Artist:Album:Song:180","name":"Song","duration_ms":180000,
            "artists":[{"name":"Artist"}],"album":{"name":"Album","images":[]}}"""
        f.http.then(200, """{"items":[{"track":$local,"played_at":"2026-12-01T10:00:00.000Z"}]}""")
        val t = player.recent().getJSONObject(0)
        assertTrue(t.isNull("id")); assertTrue(t.isNull("uri"))
        f.http.then(200, JSONObject(playing).put("item", JSONObject(local)).toString())
        assertTrue(player.state().getJSONObject("track").isNull("uri"))
    }

    @Test fun recentMapsPlayedAtAndCaps() {
        f.http.then(200, """{"items":[${(1..12).joinToString(",") { """{"track":${track(it)},"played_at":"2026-12-01T10:0$it:00.000Z"}""" }}]}""")
        val r = player.recent()
        val req = f.http.requests.single()
        assertEquals("GET https://api.spotify.com/v1/me/player/recently-played?limit=10", req.method + " " + req.url)
        assertEquals(10, r.length())
        val first = r.getJSONObject(0)
        assertEquals("Song 1", first.getString("title")); assertEquals("2026-12-01T10:01:00.000Z", first.getString("playedAt"))
        assertEquals("spotify:track:t1", first.getString("uri")); assertEquals("img1", first.getString("imageUrl"))
        assertTrue(first.isNull("context"))
        f.http.then(200, """{"items":[{"track":${track(1)},"played_at":"x","context":{"type":"playlist","uri":"spotify:playlist:p1"}},
            {"track":${track(2)},"played_at":"x","context":{"type":"artist","uri":"spotify:artist:a1"}}]}""")
        val c = player.recent()
        assertEquals("spotify:playlist:p1", c.getJSONObject(0).getString("context")); assertTrue(c.getJSONObject(1).isNull("context"))
    }

    @Test fun playUriSendsUris() {
        f.http.then(204)
        player.playUri("spotify:track:t1")
        val r = f.http.requests.single()
        assertEquals("PUT https://api.spotify.com/v1/me/player/play", r.method + " " + r.url)
        assertEquals("spotify:track:t1", JSONObject(r.body!!).getJSONArray("uris").getString(0))
        assertThrows(IllegalArgumentException::class.java) { player.playUri("https://evil") }
    }

    @Test fun playUriInItsContextElseAlone() {
        f.http.then(204).then(404, "{}").then(204).then(204)
        player.playUri("spotify:track:t1", "spotify:playlist:p1")
        val b = JSONObject(f.http.requests[0].body!!)
        assertEquals("spotify:playlist:p1", b.getString("context_uri"))
        assertEquals("spotify:track:t1", b.getJSONObject("offset").getString("uri"))
        player.playUri("spotify:track:t1", "spotify:album:a1") // refused: the track alone
        assertEquals("spotify:track:t1", JSONObject(f.http.requests[2].body!!).getJSONArray("uris").getString(0))
        player.playUri("spotify:track:t1", "") // App passes "" when the widget sends none
        assertTrue(JSONObject(f.http.requests[3].body!!).has("uris"))
        assertThrows(IllegalArgumentException::class.java) { player.playUri("spotify:track:t1", "spotify:artist:x") }
    }

    // Library endpoints per the Web API reference (2026): GET /me/library/contains, PUT and DELETE /me/library, `uris` in the query.
    @Test fun likedAndLike() {
        f.http.then(200, "[true]").then(200).then(200)
        assertTrue(player.liked("t1"))
        player.like("t1", true); player.like("t1", false)
        val lib = "https://api.spotify.com/v1/me/library"
        assertEquals(listOf(
            "GET $lib/contains?uris=spotify%3Atrack%3At1", "PUT $lib?uris=spotify%3Atrack%3At1", "DELETE $lib?uris=spotify%3Atrack%3At1",
        ), f.http.requests.map { it.method + " " + it.url })
        assertThrows(IllegalArgumentException::class.java) { player.liked("a/b") }
    }

    @Test fun missingScopeNeedsReconnectButOldCallsWork() {
        val old = AuthFixture().connect(scope = null)
        val p = SpotifyPlayer(old.http, old.auth)
        for (call in listOf<() -> Unit>({ p.queue() }, { p.recent() }, { p.liked("t1") }, { p.like("t1", true) })) {
            assertEquals("reconnect", assertThrows(SpotifyException::class.java) { call() }.message)
        }
        assertTrue(old.http.requests.isEmpty())
        old.http.then(204)
        p.play()
        assertEquals(1, old.http.requests.size)
    }

    @Test fun refusedNewCallsNeedReconnect() {
        f.http.then(403)
        assertEquals("reconnect", assertThrows(SpotifyException::class.java) { player.queue() }.message)
        f.http.then(401, "{}").then(200, f.tokenReply(access = "at2")).then(401, "{}")
        assertEquals("reconnect", assertThrows(SpotifyException::class.java) { player.liked("t1") }.message)
        assertEquals("Spotify Premium is needed to control playback", playError(403))
    }

    @Test fun notConnected() {
        f.auth.disconnect()
        f.http.requests.clear()
        val s = player.state()
        assertFalse(s.getBoolean("connected"))
        assertTrue(f.http.requests.isEmpty())
    }
}
