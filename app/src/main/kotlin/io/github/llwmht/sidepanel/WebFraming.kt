package io.github.llwmht.sidepanel

import java.net.HttpURLConnection
import java.net.URI
import java.net.URL

private const val PANEL_ORIGIN = "http://127.0.0.1:8770"

/** "refused" when the headers forbid framing the page in the panel, else "allowed". CSP `frame-ancestors` decides alone, as in Chromium. */
internal fun framingOf(headers: Map<String, List<String>>): String {
    fun values(name: String) = headers.filterKeys { it.equals(name, true) }.values.flatten()
    // shortcut: a comma inside a quoted source would split a policy wrongly, none exists in the CSP grammar
    val ancestors = values("Content-Security-Policy").flatMap { it.split(',') }.mapNotNull { policy ->
        policy.split(';').map { it.trim().split(Regex("[ \\t]+")) }
            .firstOrNull { it[0].equals("frame-ancestors", true) }?.drop(1)
    }
    if (ancestors.isNotEmpty()) {
        return if (ancestors.all { src -> src.any { it.lowercase() in PANEL_SOURCES } }) "allowed" else "refused"
    }
    // Chromium ignores values it does not know (ALLOWALL, ALLOW-FROM, empty).
    val xfo = values("X-Frame-Options").flatMap { it.split(',') }.map { it.trim().lowercase() }
    return if (xfo.any { it == "deny" || it == "sameorigin" }) "refused" else "allowed"
}

/** The `frame-ancestors` sources that match the panel's origin. */
private val PANEL_SOURCES = setOf("*", PANEL_ORIGIN, "http:", "http://*", "http://127.0.0.1:*")

data class HeadReply(val status: Int, val headers: Map<String, List<String>>)

/** Whether an https page may be framed: its headers only, redirects followed, `allowed`/`refused` cached. */
class WebFraming(private val fetch: (url: String, timeoutMs: Int) -> HeadReply, private val now: () -> Long) {
    // shortcut: the cache is never pruned, one small entry per page URL asked, bound it if widgets ever ask for many distinct URLs
    private val cache = HashMap<String, Pair<String, Long>>()

    fun framing(url: String, fresh: Boolean = false): String {
        if (!fresh) synchronized(cache) { cache[url] }?.let { (answer, expires) -> if (now() < expires) return answer }
        val answer = check(url)
        if (answer != "unknown") synchronized(cache) { cache[url] = answer to now() + CACHE_MS }
        return answer
    }

    private fun check(first: String): String {
        val start = now()
        var url = first
        for (hop in 0..MAX_REDIRECTS) {
            val left = BUDGET_MS - (now() - start)
            if (left <= 0) return "unknown"
            val r = try { fetch(url, left.toInt()) } catch (e: Exception) { return "unknown" }
            when (r.status) {
                in 200..299 -> return framingOf(r.headers)
                in 300..399 -> {
                    val loc = r.headers.entries.firstOrNull { it.key.equals("Location", true) }?.value?.firstOrNull()
                    url = try { URI(url).resolve(loc ?: return "unknown").toString() } catch (e: Exception) { return "unknown" }
                    if (!url.startsWith("https://", true)) return "unknown"
                }
                else -> return "unknown"
            }
        }
        return "unknown"
    }

    private companion object {
        const val MAX_REDIRECTS = 3
        const val BUDGET_MS = 4000L
        const val CACHE_MS = 600_000L
    }
}

// At most 4 checks at once; one more is rejected at submit, which WebFraming.check turns into "unknown".
private val fetchPool = java.util.concurrent.ThreadPoolExecutor(0, 4, 30, java.util.concurrent.TimeUnit.SECONDS,
    java.util.concurrent.SynchronousQueue()) { r -> Thread(r).apply { isDaemon = true } }

/** The production fetch: one cookie-less GET, status and headers only, answered or failed within [timeoutMs] in all (timeouts alone are per phase). */
fun headFetch(url: String, timeoutMs: Int): HeadReply {
    val c = URL(url).openConnection() as HttpURLConnection
    val job = fetchPool.submit<HeadReply> {
        c.requestMethod = "GET"
        c.useCaches = false
        c.instanceFollowRedirects = false
        c.connectTimeout = timeoutMs
        c.readTimeout = timeoutMs
        HeadReply(c.responseCode, c.headerFields.filterKeys { it != null })
    }
    try {
        return job.get(timeoutMs.toLong(), java.util.concurrent.TimeUnit.MILLISECONDS)
    } catch (e: java.util.concurrent.ExecutionException) {
        throw e.cause ?: e
    } finally {
        job.cancel(true)
        c.disconnect()
    }
}
