package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException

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

    /** One authorised request; a 401 refreshes the token and retries once. */
    private fun call(method: String, path: String, body: String? = null): HttpResult {
        var retried = false
        while (true) {
            val headers = mutableMapOf("Authorization" to "Bearer " + auth.accessToken())
            if (body != null) headers["Content-Type"] = "application/json"
            val r = try { http.request(method, BASE + path, headers, body) } catch (e: IOException) { throw SpotifyException("Offline") }
            if (r.status == 401 && !retried) { auth.invalidate(); retried = true; continue }
            if (r.status in 200..299) return r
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
        .put("progressMs", 0).put("device", JSONObject.NULL)

    private fun mapState(p: JSONObject): JSONObject {
        val item = p.optJSONObject("item")
        val track = item?.let {
            val artists = it.optJSONArray("artists") ?: JSONArray()
            JSONObject()
                .put("title", it.optString("name"))
                .put("artists", (0 until artists.length()).joinToString(", ") { i -> artists.getJSONObject(i).optString("name") })
                .put("album", it.optJSONObject("album")?.optString("name") ?: "")
                .put("imageUrl", imageUrl(it.optJSONObject("album")?.optJSONArray("images")) ?: JSONObject.NULL)
                .put("durationMs", it.optLong("duration_ms"))
        }
        return JSONObject()
            .put("connected", true)
            .put("playing", p.optBoolean("is_playing"))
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
    }
}
