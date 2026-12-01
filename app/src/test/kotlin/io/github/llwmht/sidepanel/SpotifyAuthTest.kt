package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.URI
import java.net.URLDecoder

class FakeCipher : SecretCipher {
    var broken = false
    override fun encrypt(plain: String) = "enc:$plain"
    override fun decrypt(stored: String) = if (broken || !stored.startsWith("enc:")) null else stored.removePrefix("enc:")
}

class MapStore : KeyValue {
    val map = HashMap<String, String>()
    override fun get(key: String) = map[key]
    override fun put(key: String, value: String?) { if (value == null) map.remove(key) else map[key] = value }
}

fun form(body: String?): Map<String, String> =
    (body ?: "").split("&").filter { it.isNotEmpty() }
        .associate { it.substringBefore("=") to URLDecoder.decode(it.substringAfter("="), "UTF-8") }

fun query(url: String): Map<String, String> = form(URI(url).rawQuery)

/** A SpotifyAuth on fakes, for this test and SpotifyPlayerTest. */
class AuthFixture {
    var clock = 1_000_000_000L
    val http = FakeHttp()
    val cipher = FakeCipher()
    val store = MapStore()
    var connectedCalls = 0
    val auth = SpotifyAuth(http, cipher, store, { n -> ByteArray(n) { it.toByte() } }, { clock }, { connectedCalls++ })

    fun tokenReply(access: String = "at1", refresh: String? = "rt1", expires: Int = 3600, scope: String? = null) =
        "{\"access_token\":\"$access\",\"token_type\":\"Bearer\",\"expires_in\":$expires" +
            (if (refresh != null) ",\"refresh_token\":\"$refresh\"" else "") +
            (if (scope != null) ",\"scope\":\"$scope\"" else "") + "}"

    /** Signs in; [scope] is what Spotify grants (null: a reply without `scope`, as before M12). */
    fun connect(scope: String? = SpotifyAuth.SCOPES): AuthFixture {
        val state = query(auth.authorizeUrl("cid42"))["state"]!!
        http.then(200, tokenReply(scope = scope))
        auth.complete(mapOf("code" to "thecode", "state" to state))
        http.requests.clear()
        return this
    }
}

class SpotifyAuthTest {
    private val f = AuthFixture()
    private val verifier = randomToken(ByteArray(64) { it.toByte() })

    private fun startState() = query(f.auth.authorizeUrl("cid42"))["state"]!!

    @Test fun pkceVector() =
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))

    @Test fun randomTokenIsBase64UrlWithoutPadding() {
        assertEquals("AAECAw", randomToken(byteArrayOf(0, 1, 2, 3)))
        assertEquals("-_8", randomToken(byteArrayOf(-5, -1)))
    }

    @Test fun authorizeUrlHasEverything() {
        val url = f.auth.authorizeUrl("cid42")
        assertTrue(url.startsWith("https://accounts.spotify.com/authorize?"))
        val q = query(url)
        assertEquals("cid42", q["client_id"])
        assertEquals("code", q["response_type"])
        assertEquals("http://127.0.0.1:8770/spotify/callback", SpotifyAuth.REDIRECT_URI)
        assertEquals(SpotifyAuth.REDIRECT_URI, q["redirect_uri"])
        assertEquals("S256", q["code_challenge_method"])
        assertEquals(
            "user-read-playback-state user-modify-playback-state user-read-currently-playing user-read-recently-played " +
                "user-library-read user-library-modify",
            q["scope"],
        )
        assertEquals(pkceChallenge(verifier), q["code_challenge"])
        assertTrue(q["state"]!!.length >= 16)
    }

    @Test fun completeExchangesCode() {
        val state = startState()
        f.http.then(200, f.tokenReply())
        val page = f.auth.complete(mapOf("code" to "thecode", "state" to state))
        val r = f.http.requests.single()
        assertEquals("POST", r.method)
        assertEquals("https://accounts.spotify.com/api/token", r.url)
        assertEquals("application/x-www-form-urlencoded", r.headers["Content-Type"])
        val body = form(r.body)
        assertEquals("authorization_code", body["grant_type"])
        assertEquals("thecode", body["code"])
        assertEquals(SpotifyAuth.REDIRECT_URI, body["redirect_uri"])
        assertEquals("cid42", body["client_id"])
        assertEquals(verifier, body["code_verifier"])
        assertEquals("enc:rt1", f.store.get("refresh"))
        assertTrue(f.auth.connected)
        assertTrue(page.contains("Spotify is connected"))
        assertEquals(1, f.connectedCalls)
        assertEquals("at1", f.auth.accessToken())
        assertEquals(1, f.http.requests.size)
    }

    @Test fun stateIsSingleUse() {
        val state = startState()
        f.http.then(200, f.tokenReply())
        f.auth.complete(mapOf("code" to "c", "state" to state))
        val again = f.auth.complete(mapOf("code" to "c", "state" to state))
        assertEquals(1, f.http.requests.size)
        assertTrue(again.contains("Start again from Settings on the device"))
    }

    @Test fun wrongOrMissingStateIsRefused() {
        startState()
        assertTrue(f.auth.complete(mapOf("code" to "c", "state" to "other")).contains("Start again from Settings on the device"))
        assertTrue(f.auth.complete(mapOf("code" to "c")).contains("Start again from Settings on the device"))
        assertTrue(f.http.requests.isEmpty())
    }

    @Test fun stateExpires() {
        val state = startState()
        f.clock += 10 * 60_000 + 1_000
        assertTrue(f.auth.complete(mapOf("code" to "c", "state" to state)).contains("Start again from Settings on the device"))
        assertTrue(f.http.requests.isEmpty())
    }

    @Test fun deniedByUser() {
        val state = startState()
        val page = f.auth.complete(mapOf("error" to "access_denied", "state" to state))
        assertTrue(page.contains("Spotify sign-in was cancelled"))
        assertTrue(f.store.map.isEmpty())
        assertFalse(f.auth.connected)
    }

    @Test fun exchangeFailureSaysWhy() {
        val state = startState()
        f.http.then(400, "{\"error\":\"invalid_grant\",\"error_description\":\"Invalid redirect URI <x>\"}")
        val page = f.auth.complete(mapOf("code" to "c", "state" to state))
        assertTrue(page, page.contains("Spotify sign-in failed: Invalid redirect URI &lt;x&gt;"))
        assertFalse(f.auth.connected)
    }

    @Test fun pageNeverEchoesSecrets() {
        val state = startState()
        f.http.then(200, f.tokenReply())
        val pages = listOf(
            f.auth.complete(mapOf("code" to "thecode", "state" to state)),
            f.auth.complete(mapOf("code" to "thecode", "state" to state)),
        )
        for (p in pages) for (secret in listOf("thecode", verifier, "at1", "rt1")) assertFalse(secret, p.contains(secret))
    }

    @Test fun refreshesBeforeExpiry() {
        f.connect()
        f.clock += 3_539_000
        assertEquals("at1", f.auth.accessToken())
        assertTrue(f.http.requests.isEmpty())
        f.clock += 2_000
        f.http.then(200, f.tokenReply(access = "at2", refresh = null))
        assertEquals("at2", f.auth.accessToken())
        val body = form(f.http.requests.single().body)
        assertEquals("refresh_token", body["grant_type"])
        assertEquals("rt1", body["refresh_token"])
        assertEquals("cid42", body["client_id"])
        assertEquals("enc:rt1", f.store.get("refresh"))
        f.auth.invalidate()
        f.http.then(200, f.tokenReply(access = "at3", refresh = "rt2"))
        assertEquals("at3", f.auth.accessToken())
        assertEquals("enc:rt2", f.store.get("refresh"))
    }

    @Test fun invalidGrantDisconnects() {
        f.connect()
        f.auth.invalidate()
        f.http.then(400, "{\"error\":\"invalid_grant\",\"error_description\":\"Refresh token revoked\"}")
        val e = assertThrows(SpotifyException::class.java) { f.auth.accessToken() }
        assertEquals("Sign in again on the device (Settings)", e.message)
        assertFalse(f.auth.connected)
        assertNull(f.store.get("refresh"))
        assertEquals("Sign in again on the device (Settings)", f.auth.lastError)
    }

    @Test fun offlineRefreshKeepsConnection() {
        f.connect()
        f.auth.invalidate()
        f.http.thenOffline()
        assertEquals("Offline", assertThrows(SpotifyException::class.java) { f.auth.accessToken() }.message)
        assertTrue(f.auth.connected)
    }

    @Test fun notConnected() {
        assertFalse(f.auth.connected)
        assertEquals("Not connected", assertThrows(SpotifyException::class.java) { f.auth.accessToken() }.message)
    }

    @Test fun storedTokenSurvivesRestart() {
        f.connect()
        val fresh = SpotifyAuth(f.http, f.cipher, f.store, { ByteArray(it) }, { f.clock }, {})
        assertTrue(fresh.connected)
        f.http.then(200, f.tokenReply(access = "at9", refresh = null))
        assertEquals("at9", fresh.accessToken())
    }

    @Test fun undecryptableTokenIsDisconnected() {
        f.connect()
        f.cipher.broken = true
        val fresh = SpotifyAuth(f.http, f.cipher, f.store, { ByteArray(it) }, { f.clock }, {})
        assertFalse(fresh.connected)
    }

    @Test fun slowRefreshDoesNotBlockSettings() {
        f.connect()
        f.auth.invalidate()
        val inRefresh = java.util.concurrent.CountDownLatch(1)
        val release = java.util.concurrent.CountDownLatch(1)
        f.http.respond = { inRefresh.countDown(); release.await(); HttpResult(200, f.tokenReply(access = "late", refresh = "rtLate")) }
        val worker = Thread { try { f.auth.accessToken() } catch (e: SpotifyException) { } }
        worker.start()
        inRefresh.await()
        val t0 = System.nanoTime()
        assertTrue(f.auth.connected)
        f.auth.authorizeUrl("cid42")
        f.auth.disconnect()
        val ms = (System.nanoTime() - t0) / 1_000_000
        release.countDown()
        worker.join(2000)
        assertTrue("Settings calls waited $ms ms", ms < 300)
        // The refresh that finished after the disconnect must not sign the owner back in.
        assertFalse(f.auth.connected)
        assertNull(f.store.get("refresh"))
    }

    @Test fun grantedScopeIsStoredAndReadBack() {
        f.connect(scope = "user-read-playback-state user-library-read")
        assertEquals("enc:user-read-playback-state user-library-read", f.store.get("spotify_scope"))
        assertTrue(f.auth.hasScope("user-library-read"))
        assertFalse(f.auth.hasScope("user-library-modify"))
        val fresh = SpotifyAuth(f.http, f.cipher, f.store, { ByteArray(it) }, { f.clock }, {})
        assertTrue(fresh.hasScope("user-library-read"))
        // A refresh reply without `scope` keeps what was granted; one with it replaces it.
        f.auth.invalidate()
        f.http.then(200, f.tokenReply(access = "at2", refresh = null))
        f.auth.accessToken()
        assertTrue(f.auth.hasScope("user-library-read"))
        f.auth.invalidate()
        f.http.then(200, f.tokenReply(access = "at3", refresh = null, scope = SpotifyAuth.SCOPES))
        f.auth.accessToken()
        assertTrue(f.auth.hasScope("user-library-modify"))
    }

    @Test fun noStoredScopeMeansTheOldTwo() {
        f.connect(scope = null)
        assertTrue(f.auth.hasScope("user-read-playback-state"))
        assertTrue(f.auth.hasScope("user-modify-playback-state"))
        assertFalse(f.auth.hasScope("user-read-recently-played"))
        assertFalse(f.auth.hasScope("user-library-read"))
    }

    @Test fun newSignInWithoutScopeForgetsTheOldGrant() {
        f.connect()
        assertTrue(f.auth.hasScope("user-library-read"))
        f.connect(scope = null)
        assertFalse(f.auth.hasScope("user-library-read"))
        assertNull(f.store.get("spotify_scope"))
    }

    @Test fun disconnectForgetsEverything() {
        f.connect()
        f.auth.disconnect()
        assertFalse(f.auth.connected)
        assertTrue(f.store.map.isEmpty())
    }
}
