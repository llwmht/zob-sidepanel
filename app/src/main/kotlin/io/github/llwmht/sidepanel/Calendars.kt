package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.util.TimeZone
import java.util.concurrent.Executor

private const val FRESH_MS = 15 * 60_000L
private const val RETRY_MS = 2 * 60_000L
private const val MAX_FEEDS = 4
private const val MAX_WINDOW_MS = 31 * 24 * 3600_000L
private const val MAX_BYTES = 8 * 1024 * 1024 // the parser's peak is ~8-10x the body
private const val MAX_REDIRECTS = 3

/** The link with `webcal://` turned into `https://`; anything but https is refused. */
fun normalizeFeedUrl(url: String): String {
    val u = url.trim().let { if (it.startsWith("webcal://", true)) "https://" + it.substring(9) else it }
    require(u.startsWith("https://", true)) { "Only https or webcal links" }
    return u
}

/** The ICS text behind [url]. The link is a secret: no message or exception here may contain it. */
fun fetchIcs(url: String): String {
    var next = url
    for (hop in 0..MAX_REDIRECTS) {
        val c = try { URL(next).openConnection() as HttpURLConnection } catch (e: IOException) { throw IcsException("Offline") }
        try {
            c.requestMethod = "GET"
            c.useCaches = false
            c.instanceFollowRedirects = false
            c.connectTimeout = 10_000
            c.readTimeout = 15_000
            c.setRequestProperty("Accept", "text/calendar")
            val code = c.responseCode
            when (code) {
                in 200..299 -> {
                    val body = c.inputStream.use { it.readNBytesUpTo(MAX_BYTES + 1) }
                    if (body.size > MAX_BYTES) throw IcsException("Too large")
                    return String(body, Charsets.UTF_8)
                }
                in 300..399 -> {
                    val loc = c.getHeaderField("Location") ?: throw IcsException("HTTP $code")
                    next = URI(next).resolve(loc).toString()
                    if (!next.startsWith("https://", true)) throw IcsException("HTTP $code")
                }
                404, 410 -> throw IcsException("Link not found (404)")
                401, 403 -> throw IcsException("Link refused (403)")
                else -> throw IcsException("HTTP $code")
            }
        } catch (e: IOException) {
            throw IcsException("Offline")
        } catch (e: java.net.URISyntaxException) {
            throw IcsException("Offline")
        } finally {
            c.disconnect()
        }
    }
    throw IcsException("Too many redirects")
}

internal fun java.io.InputStream.readNBytesUpTo(max: Int): ByteArray {
    val out = java.io.ByteArrayOutputStream()
    val buf = ByteArray(8192)
    while (out.size() < max) {
        val n = read(buf, 0, minOf(buf.size, max - out.size()))
        if (n < 0) break
        out.write(buf, 0, n)
    }
    return out.toByteArray()
}

/** Parsed ICS feeds by link: answers from the cache at once, refreshes on [pool] (one fetch per link at a time). */
class Calendars(
    private val fetch: (String) -> String,
    private val now: () -> Long,
    private val pool: Executor,
    private val device: () -> TimeZone = TimeZone::getDefault,
    private val log: (String) -> Unit = {},
) {
    private class Entry {
        var feed: IcsFeed? = null
        var fetchedAt = 0L
        var error: String? = null
        var lastAttempt = 0L
        var attempted = false
        var inFlight = false
    }

    private val cache = HashMap<String, Entry>()

    fun events(feeds: List<String>, from: Long, to: Long): JSONArray {
        require(feeds.size <= MAX_FEEDS) { "At most $MAX_FEEDS calendars" }
        require(to > from && to - from <= MAX_WINDOW_MS) { "Bad window" }
        val rows = JSONArray()
        for (raw in feeds) {
            val url = try { normalizeFeedUrl(raw) } catch (e: IllegalArgumentException) {
                rows.put(JSONObject().put("error", e.message)); continue
            }
            rows.put(row(url, from, to))
        }
        return rows
    }

    private fun row(url: String, from: Long, to: Long): JSONObject {
        val (feed, fetchedAt, error, start) = synchronized(cache) {
            val e = cache.getOrPut(url) { Entry() }
            val t = now()
            val due = !e.inFlight && when {
                !e.attempted -> true
                e.error != null -> t - e.lastAttempt >= RETRY_MS
                else -> t - e.fetchedAt >= FRESH_MS
            }
            if (due) { e.inFlight = true; e.attempted = true; e.lastAttempt = t }
            Snapshot(e.feed, e.fetchedAt, e.error, due)
        }
        if (start) try { pool.execute { refresh(url) } } catch (e: RuntimeException) { synchronized(cache) { cache.getValue(url).inFlight = false } }
        if (feed == null && error == null) return JSONObject().put("loading", true)
        val r = JSONObject()
        if (error != null) r.put("error", error)
        if (feed != null) {
            val x = expand(feed, from, to)
            r.put("events", JSONArray(x.events.map { o ->
                JSONObject().put("start", o.start).put("end", o.end).put("allDay", o.allDay).put("title", o.title)
                    .also { j -> o.location?.let { j.put("location", it) } }
            })).put("fetchedAt", fetchedAt).put("skipped", x.skipped)
        }
        return r
    }

    private data class Snapshot(val feed: IcsFeed?, val fetchedAt: Long, val error: String?, val start: Boolean)

    private fun refresh(url: String) {
        var feed: IcsFeed? = null
        var error: String? = "Offline" // fixed text: an exception message could carry the link
        // Throwable: an error escaping the pool's worker would kill the app, again on every start.
        try {
            feed = parseIcs(fetch(url), device()).pruned(now() - MAX_WINDOW_MS)
            error = null
        } catch (e: IcsException) {
            error = e.message ?: "Offline"
        } catch (e: OutOfMemoryError) {
            error = "Too large"
        } catch (e: Throwable) {
        } finally {
            val t = now()
            synchronized(cache) {
                val e = cache.getValue(url)
                if (feed != null) { e.feed = feed; e.fetchedAt = t; e.error = null } else e.error = error
                e.lastAttempt = t
                e.inFlight = false
            }
        }
        if (error != null) log("calendar ${hostOf(url)}: $error")
        feed?.let { f ->
            // Rule keys and zone names only: never a title or the link.
            val bad = f.events.mapNotNull { it.rrule?.unsupported?.takeIf(Set<String>::isNotEmpty) }
            val parts = listOfNotNull(
                if (bad.isEmpty()) null else "${bad.size} rules not supported (${bad.flatten().toSortedSet().joinToString()})",
                if (f.unknownZones.isEmpty()) null else "${f.unknownZones.size} unknown zones (${f.unknownZones.joinToString()})",
            )
            if (parts.isNotEmpty()) log("calendar ${hostOf(url)}: ${parts.joinToString(", ")}")
        }
    }

    private fun hostOf(url: String) = try { URI(url).host } catch (e: Exception) { null } ?: "?"
}
