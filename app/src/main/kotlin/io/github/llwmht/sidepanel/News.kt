package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.util.concurrent.Executor

private const val NEWS_FRESH_MS = 15 * 60_000L
private const val NEWS_RETRY_MS = 5 * 60_000L
private const val NEWS_MAX_FEEDS = 40
private const val NEWS_MAX_BYTES = 4 * 1024 * 1024
private const val NEWS_MAX_BODY = 200 * 1024
private const val NEWS_BODY_BUDGET = 20 * 1024 * 1024
private const val NEWS_MAX_REDIRECTS = 3

/** The link trimmed, `feed://` turned into `https://`; anything but http or https is refused. */
fun normalizeNewsUrl(url: String): String {
    val u = url.trim().let { if (it.startsWith("feed://", true)) "https://" + it.substring(7) else it }
    require(u.startsWith("https://", true) || u.startsWith("http://", true)) { "Only http or https feeds" }
    return u
}

/** The charset of a feed: its XML declaration, else the Content-Type header, else UTF-8 (also for an unknown name). */
fun feedCharset(head: ByteArray, contentType: String?): java.nio.charset.Charset {
    if (head.size >= 3 && head[0] == 0xEF.toByte() && head[1] == 0xBB.toByte() && head[2] == 0xBF.toByte()) return Charsets.UTF_8
    val decl = Regex("""^\s*<\?xml[^>]*?encoding\s*=\s*["']([^"']+)["']""").find(String(head, Charsets.US_ASCII))?.groupValues?.get(1)
    val header = contentType?.let { Regex("""charset\s*=\s*["']?([^\s;"']+)""", RegexOption.IGNORE_CASE).find(it)?.groupValues?.get(1) }
    val name = decl ?: header ?: return Charsets.UTF_8
    return try { java.nio.charset.Charset.forName(name) } catch (e: IllegalArgumentException) { Charsets.UTF_8 }
}

/** The feed text behind [url]. No message or exception here may contain the link. */
fun fetchFeed(url: String): String {
    var next = url
    for (hop in 0..NEWS_MAX_REDIRECTS) {
        val c = try { URL(next).openConnection() as HttpURLConnection } catch (e: IOException) { throw FeedException("Offline") }
        try {
            c.requestMethod = "GET"
            c.useCaches = false
            c.instanceFollowRedirects = false
            c.connectTimeout = 10_000
            c.readTimeout = 15_000
            c.setRequestProperty("User-Agent", "zob-sidepanel (RSS)")
            c.setRequestProperty("Accept", "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5")
            val code = c.responseCode
            when (code) {
                in 200..299 -> {
                    val body = try { c.inputStream.use { it.readNBytesUpTo(NEWS_MAX_BYTES + 1) } } catch (e: OutOfMemoryError) { throw FeedException("Too large") }
                    if (body.size > NEWS_MAX_BYTES) throw FeedException("Too large")
                    return String(body, feedCharset(body.copyOf(minOf(body.size, 200)), c.contentType)).removePrefix("﻿")
                }
                in 300..399 -> {
                    val loc = c.getHeaderField("Location") ?: throw FeedException("HTTP $code")
                    next = URI(next).resolve(loc).toString()
                    if (!next.startsWith("https://", true) && !next.startsWith("http://", true)) throw FeedException("HTTP $code")
                }
                404, 410 -> throw FeedException("Feed not found (404)")
                401, 403 -> throw FeedException("Refuses automated readers (403)")
                else -> throw FeedException("HTTP $code")
            }
        } catch (e: IOException) {
            throw FeedException("Offline")
        } catch (e: java.net.URISyntaxException) {
            throw FeedException("Offline")
        } finally {
            c.disconnect()
        }
    }
    throw FeedException("Too many redirects")
}

/** Parsed news feeds by link: answers from the cache at once, refreshes on [pool] (one fetch per link at a time). */
class News(
    private val fetch: (String) -> String,
    private val now: () -> Long,
    private val pool: Executor,
    private val log: (String) -> Unit = {},
    private val bodyBudget: Int = NEWS_BODY_BUDGET,
) {
    private class Entry {
        var feed: Feed? = null
        var fetchedAt = 0L
        var error: String? = null
        var lastAttempt = 0L
        var attempted = false
        var inFlight = false
    }

    private data class Snapshot(val feed: Feed?, val fetchedAt: Long, val error: String?, val start: Boolean)

    private val cache = HashMap<String, Entry>()

    fun items(feeds: List<String>): JSONArray {
        require(feeds.size <= NEWS_MAX_FEEDS) { "At most $NEWS_MAX_FEEDS feeds" }
        val rows = JSONArray()
        for (raw in feeds) {
            val url = try { normalizeNewsUrl(raw) } catch (e: IllegalArgumentException) {
                rows.put(JSONObject().put("error", e.message)); continue
            }
            rows.put(row(url))
        }
        return rows
    }

    fun article(feed: String, id: String): JSONObject {
        val url = try { normalizeNewsUrl(feed) } catch (e: IllegalArgumentException) { throw IllegalArgumentException("Article no longer available") }
        val f = synchronized(cache) { cache[url]?.feed }
        val item = f?.items?.firstOrNull { it.id == id } ?: throw IllegalArgumentException("Article no longer available")
        val raw = item.content ?: "<p>" + item.summary.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;") + "</p>"
        return JSONObject().put("title", item.title).put("link", item.link).put("source", f.title)
            .put("html", sanitizeHtml(raw, item.link))
            .also { j -> item.published?.let { j.put("published", it) }; item.image?.let { j.put("image", it) } }
    }

    private fun row(url: String): JSONObject {
        val (feed, fetchedAt, error, start) = synchronized(cache) {
            val e = cache.getOrPut(url) { Entry() }
            val t = now()
            val due = !e.inFlight && when {
                !e.attempted -> true
                e.error != null -> t - e.lastAttempt >= NEWS_RETRY_MS
                else -> t - e.fetchedAt >= NEWS_FRESH_MS
            }
            if (due) { e.inFlight = true; e.attempted = true; e.lastAttempt = t }
            Snapshot(e.feed, e.fetchedAt, e.error, due)
        }
        if (start) try { pool.execute { refresh(url) } } catch (e: RuntimeException) { synchronized(cache) { cache.getValue(url).inFlight = false } }
        if (feed == null && error == null) return JSONObject().put("loading", true)
        val r = JSONObject()
        if (error != null) r.put("error", error)
        if (feed != null) {
            r.put("title", feed.title).put("fetchedAt", fetchedAt).put("items", JSONArray(feed.items.map { i ->
                JSONObject().put("id", i.id).put("title", i.title).put("link", i.link).put("summary", i.summary)
                    .put("hasContent", i.content != null)
                    .also { j -> i.published?.let { j.put("published", it) }; i.image?.let { j.put("image", it) } }
            }))
        }
        return r
    }

    private fun refresh(url: String) {
        var feed: Feed? = null
        var error: String? = "Offline" // fixed text: an exception message could carry the link
        // Throwable: an error escaping the pool's worker would kill the app, again on every start.
        try {
            val f = parseFeed(fetch(url), url)
            feed = f.copy(items = f.items.map { if ((it.content?.length ?: 0) > NEWS_MAX_BODY) it.copy(content = null) else it })
            error = null
        } catch (e: FeedException) {
            error = e.message ?: "Offline"
        } catch (e: OutOfMemoryError) {
            error = "Too large"
        } catch (e: Throwable) {
            log("news ${hostOf(url)}: unexpected ${e.javaClass.simpleName}")
        } finally {
            val t = now()
            synchronized(cache) {
                val e = cache.getValue(url)
                if (feed != null) { e.feed = feed; e.fetchedAt = t; e.error = null } else e.error = error
                e.lastAttempt = t
                e.inFlight = false
                trimBodies()
            }
        }
        if (error != null) log("news ${hostOf(url)}: $error")
    }

    /** Over budget: the oldest feeds lose their bodies first (their items keep summaries). Call under the lock. */
    private fun trimBodies() {
        fun size(e: Entry) = e.feed?.items?.sumOf { it.content?.length ?: 0 } ?: 0
        var total = cache.values.sumOf(::size)
        for (e in cache.values.filter { size(it) > 0 }.sortedBy { it.fetchedAt }) {
            if (total <= bodyBudget) break
            total -= size(e)
            e.feed = e.feed!!.let { f -> f.copy(items = f.items.map { it.copy(content = null) }) }
        }
    }

    private fun hostOf(url: String) = try { URI(url).host } catch (e: Exception) { null } ?: "?"
}
