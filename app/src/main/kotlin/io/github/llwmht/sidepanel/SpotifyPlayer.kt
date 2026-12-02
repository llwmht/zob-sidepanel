package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder

/**
 * Spotify Web API player calls (Premium needed for control). Replies are reshaped for the widget; the token
 * stays here. Errors become short messages the widget shows as they are. Bridge table: docs/bridge.md.
 */
class SpotifyPlayer(private val http: Http, private val auth: SpotifyAuth) {

    /** What is playing, where. Never throws: problems come back in `error`. */
    fun state(): JSONObject {
        if (!auth.connected) return JSONObject().put("connected", false).apply { auth.lastError?.let { put("error", it) } }
        return try {
            val r = call("GET", "")
            if (r.status == 204 || r.body.isBlank()) idle() else mapState(JSONObject(r.body))
        } catch (e: SpotifyException) {
            if (!auth.connected) JSONObject().put("connected", false).put("error", e.message) else idle().put("error", e.message)
        }
    }

    /** Devices playback can move to (restricted devices without an id are left out). */
    fun devices(): JSONArray {
        val list = JSONObject(call("GET", "/devices").body).optJSONArray("devices") ?: JSONArray()
        return JSONArray().apply {
            for (i in 0 until list.length()) {
                val d = list.getJSONObject(i)
                if (d.isNull("id")) continue
                put(device(d).put("active", d.optBoolean("is_active")))
            }
        }
    }

    fun play() { call("PUT", "/play") }
    fun pause() { call("PUT", "/pause") }
    fun next() { call("POST", "/next") }
    fun previous() { call("POST", "/previous") }
    fun seek(positionMs: Long) { call("PUT", "/seek?position_ms=" + positionMs.coerceAtLeast(0)) }
    fun volume(percent: Int) { call("PUT", "/volume?volume_percent=" + percent.coerceIn(0, 100)) }

    fun transfer(deviceId: String, play: Boolean) {
        call("PUT", "", JSONObject().put("device_ids", JSONArray().put(deviceId)).put("play", play).toString())
    }

    fun shuffle(on: Boolean) { call("PUT", "/shuffle?state=$on") }

    fun repeat(mode: String) {
        require(mode in listOf("off", "context", "track")) { "mode must be off, context or track" }
        call("PUT", "/repeat?state=$mode")
    }

    /** Plays [uri]; inside [context] (a playlist or album it was played from) when given, so what follows it plays
     *  next. Spotify refuses the offset when the track is no longer there: the track alone then. */
    fun playUri(uri: String, context: String? = null) {
        require(PLAYABLE.matches(uri)) { "not a Spotify track or episode uri" }
        if (!context.isNullOrEmpty()) {
            require(CONTEXT.matches(context)) { "not a Spotify playlist or album uri" }
            try {
                call("PUT", "/play", JSONObject().put("context_uri", context).put("offset", JSONObject().put("uri", uri)).toString())
                return
            } catch (_: SpotifyException) { /* the track alone, below */ }
        }
        call("PUT", "/play", JSONObject().put("uris", JSONArray().put(uri)).toString())
    }

    /** The next (at most 10) items in the queue, in order. */
    fun queue(): JSONArray {
        val list = JSONObject(scoped("user-read-currently-playing", "GET", "/queue").body).optJSONArray("queue") ?: JSONArray()
        return JSONArray((0 until minOf(10, list.length())).map { item(list.getJSONObject(it)) })
    }

    /** The last 10 tracks played, newest first. */
    fun recent(): JSONArray {
        val list = JSONObject(scoped("user-read-recently-played", "GET", "/recently-played?limit=10").body).optJSONArray("items") ?: JSONArray()
        return JSONArray((0 until minOf(10, list.length())).map {
            val h = list.getJSONObject(it)
            // Where it was played from, when Spotify can start there at this track (a playlist or an album).
            val context = h.optJSONObject("context")?.optString("uri")?.takeIf { c -> CONTEXT.matches(c) }
            item(h.getJSONObject("track")).apply { remove("durationMs") }.put("playedAt", h.optString("played_at"))
                .put("context", context ?: JSONObject.NULL)
        })
    }

    /** Whether the track is in the owner's library. */
    fun liked(id: String): Boolean =
        JSONArray(scoped("user-library-read", "GET", "$LIBRARY/contains?uris=" + trackUri(id)).body).optBoolean(0)

    fun like(id: String, on: Boolean) { scoped("user-library-modify", if (on) "PUT" else "DELETE", "$LIBRARY?uris=" + trackUri(id)) }

    private fun trackUri(id: String): String {
        require(ID.matches(id)) { "bad track id" }
        return URLEncoder.encode("spotify:track:$id", "UTF-8")
    }

    /** A call that needs a scope added in M12: fails with `reconnect` when it was not granted or Spotify refuses it. */
    private fun scoped(scope: String, method: String, path: String): HttpResult {
        if (auth.connected && !auth.hasScope(scope)) throw SpotifyException(RECONNECT)
        return call(method, path, reconnect = true)
    }

    /** One authorised request (to [path] under the player, or a full URL); a 401 refreshes the token and retries once. */
    private fun call(method: String, path: String, body: String? = null, reconnect: Boolean = false): HttpResult {
        var retried = false
        while (true) {
            val headers = mutableMapOf("Authorization" to "Bearer " + auth.accessToken())
            if (body != null) headers["Content-Type"] = "application/json"
            val url = if (path.startsWith("https://")) path else BASE + path
            val r = try { http.request(method, url, headers, body) } catch (e: IOException) { throw SpotifyException("Offline") }
            if (r.status == 401 && !retried) { auth.invalidate(); retried = true; continue }
            if (r.status in 200..299) return r
            if (reconnect && (r.status == 401 || r.status == 403)) throw SpotifyException(RECONNECT)
            throw SpotifyException(message(r))
        }
    }

    private fun message(r: HttpResult): String = when (r.status) {
        401 -> "Spotify refused the request (401)"
        403 -> "Spotify Premium is needed to control playback"
        404 -> if (r.body.contains("NO_ACTIVE_DEVICE")) "No active device. Pick one from the list." else "Spotify error 404"
        429 -> "Spotify is busy, try again in a moment"
        else -> "Spotify error ${r.status}"
    }

    private fun idle() = JSONObject()
        .put("connected", true).put("playing", false).put("track", JSONObject.NULL)
        .put("progressMs", 0).put("device", JSONObject.NULL).put("shuffle", false).put("repeat", "off")

    /** A track, or an episode (its show stands in for artist and album). */
    private fun item(it: JSONObject): JSONObject {
        val artists = it.optJSONArray("artists")
        val show = it.optJSONObject("show")?.optString("name")
        return JSONObject()
            // Local files have no id (JSON null; Android's optString would turn that into "null") and a
            // spotify:local: uri that cannot be played or liked, so both come out null.
            .put("id", if (it.isNull("id")) JSONObject.NULL else it.optString("id"))
            .put("uri", if (it.isNull("id") || it.isNull("uri")) JSONObject.NULL else it.optString("uri"))
            .put("title", it.optString("name"))
            .put("artists", artists?.let { a -> (0 until a.length()).joinToString(", ") { i -> a.getJSONObject(i).optString("name") } } ?: show ?: "")
            .put("album", it.optJSONObject("album")?.optString("name") ?: show ?: "")
            .put("imageUrl", imageUrl(it.optJSONObject("album")?.optJSONArray("images") ?: it.optJSONArray("images")) ?: JSONObject.NULL)
            .put("durationMs", it.optLong("duration_ms"))
    }

    private fun mapState(p: JSONObject): JSONObject {
        val track = p.optJSONObject("item")?.let { item(it) }
        return JSONObject()
            .put("connected", true)
            .put("playing", p.optBoolean("is_playing"))
            .put("shuffle", p.optBoolean("shuffle_state"))
            .put("repeat", p.optString("repeat_state", "off"))
            .put("track", track ?: JSONObject.NULL)
            .put("progressMs", if (track == null) 0 else p.optLong("progress_ms"))
            .put("device", p.optJSONObject("device")?.let { device(it) } ?: JSONObject.NULL)
    }

    private fun device(d: JSONObject) = JSONObject()
        .put("id", d.optString("id"))
        .put("name", d.optString("name"))
        .put("type", d.optString("type"))
        .put("volumePercent", if (d.isNull("volume_percent")) JSONObject.NULL else d.optInt("volume_percent"))
        .put("supportsVolume", d.optBoolean("supports_volume"))

    /** The smallest cover at least 200 px wide (sharp enough for the cell), else the first one. */
    private fun imageUrl(images: JSONArray?): String? {
        if (images == null || images.length() == 0) return null
        val all = (0 until images.length()).map { images.getJSONObject(it) }
        return (all.filter { it.optInt("width") >= 200 }.minByOrNull { it.optInt("width") } ?: all.first()).optString("url")
    }

    companion object {
        private const val BASE = "https://api.spotify.com/v1/me/player"
        // Web API reference (2026): Save/Remove Items to/from Library and Check User's Saved Items, `uris` in the query.
        private const val LIBRARY = "https://api.spotify.com/v1/me/library"
        const val RECONNECT = "reconnect"
        private val ID = Regex("[A-Za-z0-9]{1,64}")
        private val PLAYABLE = Regex("spotify:(track|episode):[A-Za-z0-9]{1,64}")
        private val CONTEXT = Regex("spotify:(playlist|album):[A-Za-z0-9]{1,64}")
    }
}
