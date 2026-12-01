package io.github.llwmht.sidepanel

import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder
import java.security.MessageDigest
import kotlin.io.encoding.Base64

class SpotifyException(message: String) : Exception(message)

/** Encrypts the stored refresh token. [decrypt] returns null when the value cannot be read back. */
interface SecretCipher {
    fun encrypt(plain: String): String
    fun decrypt(stored: String): String?
}

/** Small persistent store (SharedPreferences in the app). A null value removes the key. */
interface KeyValue {
    fun get(key: String): String?
    fun put(key: String, value: String?)
}

private val base64Url = Base64.UrlSafe.withPadding(Base64.PaddingOption.ABSENT)

/** Base64url without padding, as PKCE and URL parameters need. */
fun randomToken(bytes: ByteArray): String = base64Url.encode(bytes)

/** PKCE S256 challenge of a verifier (RFC 7636). */
fun pkceChallenge(verifier: String): String =
    base64Url.encode(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)))

/**
 * Spotify sign-in with PKCE (no client secret) and the tokens that follow. The refresh token is stored
 * encrypted; the access token only lives in memory. Nothing here ever returns a token to web code:
 * [accessToken] is for [SpotifyPlayer] only.
 */
class SpotifyAuth(
    private val http: Http,
    private val cipher: SecretCipher,
    private val store: KeyValue,
    private val random: (Int) -> ByteArray,
    private val now: () -> Long,
    private val onConnected: () -> Unit = {},
) {
    private class Pending(val clientId: String, val verifier: String, val state: String, val at: Long)

    private var pending: Pending? = null
    private var refresh: String? = store.get(KEY_REFRESH)?.let { cipher.decrypt(it) }
    /** The scopes Spotify granted (its `scope` reply field); null for a sign-in from before M12. */
    private var scope: String? = store.get(KEY_SCOPE)?.let { cipher.decrypt(it) }
    private var access: String? = null
    private var accessExpiresAt = 0L
    /** Bumped by every sign-in and disconnect, so a refresh that started before one of them is dropped. */
    private var generation = 0
    private val refreshLock = Any()

    /** The last sign-in or refresh problem, shown in Settings and by the widget. */
    @Volatile var lastError: String? = null

    val connected: Boolean @Synchronized get() = refresh != null && store.get(KEY_CLIENT_ID) != null

    /** Whether the sign-in granted [s]; one without a stored scope has only the two pre-M12 scopes. */
    @Synchronized fun hasScope(s: String): Boolean = s in (scope ?: OLD_SCOPES).split(" ")

    /** Starts a sign-in: a new verifier and state; an earlier unfinished sign-in stops working. */
    @Synchronized fun authorizeUrl(clientId: String): String {
        val p = Pending(clientId, randomToken(random(64)), randomToken(random(16)), now())
        pending = p
        return "https://accounts.spotify.com/authorize?" + formOf(
            "client_id" to clientId,
            "response_type" to "code",
            "redirect_uri" to REDIRECT_URI,
            "code_challenge_method" to "S256",
            "code_challenge" to pkceChallenge(p.verifier),
            "state" to p.state,
            "scope" to SCOPES,
        )
    }

    /** Handles the redirect (`/spotify/callback?…`). Returns the page shown in the browser; never echoes secrets. */
    fun complete(params: Map<String, String>): String {
        val p = synchronized(this) {
            val p = pending
            if (p == null || params["state"] != p.state || now() - p.at > STATE_TTL_MS) return page(INVALID)
            pending = null
            p
        }
        if (params["error"] == "access_denied") return page("Spotify sign-in was cancelled.")
        val code = params["code"] ?: return page(failed(params["error"] ?: "no code"))
        val reply = try {
            tokenRequest(
                "grant_type" to "authorization_code",
                "code" to code,
                "redirect_uri" to REDIRECT_URI,
                "client_id" to p.clientId,
                "code_verifier" to p.verifier,
            )
        } catch (e: SpotifyException) {
            lastError = "Spotify sign-in failed: ${e.message}"
            return page(failed(e.message!!))
        }
        synchronized(this) {
            generation++
            store.put(KEY_CLIENT_ID, p.clientId)
            // A new sign-in's grant replaces the old one; a reply without `scope` counts as the old two scopes.
            scope = null
            store.put(KEY_SCOPE, null)
            keepTokens(reply)
            lastError = null
        }
        onConnected()
        return page("Spotify is connected. You can go back to the panel.")
    }

    /**
     * A valid access token, refreshed first when it expires within a minute. Only one refresh runs at a time
     * ([refreshLock]); the object lock is never held across the network, so Settings (UI thread) never waits on it.
     */
    fun accessToken(): String = synchronized(refreshLock) {
        val token: String
        val clientId: String
        val gen: Int
        synchronized(this) {
            access?.let { if (now() < accessExpiresAt - EARLY_REFRESH_MS) return it }
            token = refresh ?: throw SpotifyException("Not connected")
            clientId = store.get(KEY_CLIENT_ID) ?: throw SpotifyException("Not connected")
            gen = generation
        }
        val reply = try {
            tokenRequest("grant_type" to "refresh_token", "refresh_token" to token, "client_id" to clientId)
        } catch (e: RevokedException) {
            synchronized(this) {
                if (gen == generation) {
                    disconnect()
                    lastError = SIGN_IN_AGAIN
                }
            }
            throw SpotifyException(SIGN_IN_AGAIN)
        }
        synchronized(this) {
            // Disconnected or signed in again while this refresh was on the network: its result is stale.
            if (gen != generation) throw SpotifyException("Not connected")
            keepTokens(reply)
            access!!
        }
    }

    /** Forgets the access token after Spotify refused it, so the next call refreshes. */
    @Synchronized fun invalidate() {
        access = null
    }

    @Synchronized fun disconnect() {
        generation++
        refresh = null
        access = null
        store.put(KEY_REFRESH, null)
        store.put(KEY_CLIENT_ID, null)
        scope = null
        store.put(KEY_SCOPE, null)
        lastError = null
    }

    private class RevokedException : Exception()

    private fun keepTokens(reply: JSONObject) {
        access = reply.getString("access_token")
        accessExpiresAt = now() + reply.optLong("expires_in", 3600) * 1000
        // Spotify may or may not send a new refresh token; the old one stays valid when it does not.
        reply.optString("refresh_token").takeIf { it.isNotEmpty() }?.let {
            refresh = it
            store.put(KEY_REFRESH, cipher.encrypt(it))
        }
        reply.optString("scope").takeIf { it.isNotEmpty() }?.let {
            scope = it
            store.put(KEY_SCOPE, cipher.encrypt(it))
        }
    }

    private fun tokenRequest(vararg fields: Pair<String, String>): JSONObject {
        val r = try {
            http.request("POST", TOKEN_URL, mapOf("Content-Type" to "application/x-www-form-urlencoded"), formOf(*fields))
        } catch (e: IOException) {
            throw SpotifyException("Offline")
        }
        val json = try { JSONObject(r.body) } catch (e: Exception) { JSONObject() }
        if (r.status == 200 && json.has("access_token")) return json
        if (json.optString("error") == "invalid_grant" && fields.first().second == "refresh_token") throw RevokedException()
        throw SpotifyException(json.optString("error_description").takeIf { it.isNotEmpty() } ?: "Spotify error ${r.status}")
    }

    private fun failed(reason: String) = "Spotify sign-in failed: $reason. Start again from Settings on the device."

    companion object {
        const val REDIRECT_URI = "http://127.0.0.1:8770/spotify/callback"
        const val SCOPES = "user-read-playback-state user-modify-playback-state user-read-currently-playing " +
            "user-read-recently-played user-library-read user-library-modify"
        private const val OLD_SCOPES = "user-read-playback-state user-modify-playback-state"
        const val SIGN_IN_AGAIN = "Sign in again on the device (Settings)"
        private const val TOKEN_URL = "https://accounts.spotify.com/api/token"
        private const val STATE_TTL_MS = 10 * 60_000L
        private const val EARLY_REFRESH_MS = 60_000L
        private const val KEY_REFRESH = "refresh"
        private const val KEY_CLIENT_ID = "clientId"
        private const val KEY_SCOPE = "spotify_scope"
        private const val INVALID = "This sign-in link is no longer valid. Start again from Settings on the device."

        private fun formOf(vararg fields: Pair<String, String>) =
            fields.joinToString("&") { (k, v) -> k + "=" + URLEncoder.encode(v, "UTF-8").replace("+", "%20") }

        private fun escape(s: String) =
            s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")

        private fun page(text: String) =
            "<!doctype html><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\">" +
                "<title>zob-sidepanel</title><body style=\"background:#000;color:#fff;font:20px sans-serif;padding:2em\">" +
                "<p>" + escape(text) + "</p></body>"
    }
}
