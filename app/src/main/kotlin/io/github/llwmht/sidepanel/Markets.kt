package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.Callable
import java.util.concurrent.CancellationException
import java.util.concurrent.ExecutionException
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit

private const val MAX_SYMBOLS = 20
private val SYMBOL = Regex("""[A-Za-z0-9.\-^=]{1,20}""")

class QuoteException(message: String) : Exception(message)

private const val DAY_MS = 86_400_000L

/**
 * Chart range a quote covers, with Yahoo's interval for it and how long a row stays cached. The rolling windows
 * (Compare) fetch Yahoo's longer [fetch] range and keep only the last [windowMs]: one clock for every symbol.
 */
enum class QuoteRange(val id: String, val interval: String, val cacheMs: Long, val fetch: String = id, val windowMs: Long = 0) {
    D1("1d", "5m", 60_000), D5("5d", "30m", 300_000), M1("1mo", "1d", 1_800_000), Y1("1y", "1d", 1_800_000),
    H24("24h", "15m", 60_000, "5d", DAY_MS), W7("7d", "60m", 300_000, "1mo", 7 * DAY_MS),
    D30("30d", "1d", 1_800_000, "3mo", 30 * DAY_MS), D365("365d", "1d", 1_800_000, "1y", 365 * DAY_MS);

    companion object {
        fun of(id: String?): QuoteRange = entries.firstOrNull { it.id == id } ?: D1
    }
}

/** At most [max] points, evenly picked; first and last point are kept. */
fun thin(series: JSONArray, max: Int = 300): JSONArray {
    val n = series.length()
    if (n <= max) return series
    return JSONArray().apply { for (k in 0 until max) put(series.get(k * (n - 1) / (max - 1))) }
}

/** Trims, uppercases, drops empties and duplicates (order kept). More than 20 is an error. */
fun normalizeSymbols(input: List<String>): List<String> {
    val out = input.map { it.trim().uppercase() }.filter { it.isNotEmpty() }.distinct()
    require(out.size <= MAX_SYMBOLS) { "At most $MAX_SYMBOLS symbols" }
    return out
}

/**
 * One quote from a Yahoo chart reply: {symbol, name?, price, previousClose, change, changePercent, currency, series, times}.
 * times holds each series point's unix seconds (empty when Yahoo gives none). previousClose, change and changePercent
 * are null when Yahoo gives no previous close. With [since] (unix seconds) only points from then on are kept, and the
 * change is measured from the first of them (null when there is none).
 * Throws [QuoteException] with Yahoo's message when the reply holds no data.
 */
fun parseChart(json: String, since: Long? = null): JSONObject {
    val chart = try { JSONObject(json).getJSONObject("chart") } catch (e: Exception) { throw QuoteException("Unreadable reply") }
    val result = chart.optJSONArray("result")?.optJSONObject(0)
        ?: throw QuoteException(chart.optJSONObject("error")?.optString("description")?.takeIf { it.isNotEmpty() } ?: "No data")
    val meta = result.getJSONObject("meta")
    if (!meta.has("regularMarketPrice")) throw QuoteException("No price")
    val price = meta.getDouble("regularMarketPrice")
    val closes = result.optJSONObject("indicators")?.optJSONArray("quote")?.optJSONObject(0)?.optJSONArray("close")
    val stamps = result.optJSONArray("timestamp")?.takeIf { closes != null && it.length() == closes.length() }
    val series = JSONArray()
    val times = JSONArray()
    if (closes != null) for (i in 0 until closes.length()) {
        if (closes.isNull(i) || (since != null && (stamps == null || stamps.optLong(i) < since))) continue
        series.put(closes.getDouble(i))
        stamps?.let { times.put(it.optLong(i)) }
    }
    val prev = when {
        since != null -> if (series.length() > 0) series.getDouble(0) else null
        meta.has("chartPreviousClose") -> meta.getDouble("chartPreviousClose")
        meta.has("previousClose") -> meta.getDouble("previousClose")
        else -> null
    }
    val change = prev?.let { price - it }
    return JSONObject()
        .put("symbol", meta.optString("symbol"))
        .apply { meta.optString("shortName").takeIf { it.isNotEmpty() }?.let { put("name", it) } }
        .put("price", price)
        .put("previousClose", prev ?: JSONObject.NULL)
        .put("change", change ?: JSONObject.NULL)
        .put("changePercent", if (change != null && prev != null && prev != 0.0) change / prev * 100 else JSONObject.NULL)
        .put("currency", meta.optString("currency"))
        .put("series", thin(series))
        .put("times", thin(times)) // same length as series, so thin picks the same indexes
}

/**
 * Quotes from Yahoo's chart endpoint (no key). Only symbols matching [SYMBOL] reach the URL. Every row,
 * errors included, is cached (by range; errors for a minute) so several widgets or reloads do not multiply requests.
 */
class Quotes(private val http: Http, private val now: () -> Long, private val pool: ExecutorService) {
    private class Entry(val at: Long, val ttl: Long, val row: JSONObject)
    private val cache = HashMap<String, Entry>()

    fun quotes(symbols: List<String>, range: QuoteRange = QuoteRange.D1): JSONArray {
        val list = normalizeSymbols(symbols)
        val rows = arrayOfNulls<JSONObject>(list.size)
        val toFetch = mutableListOf<Int>()
        synchronized(cache) {
            list.forEachIndexed { i, s ->
                val hit = cache["$s|${range.id}"]
                when {
                    !SYMBOL.matches(s) -> rows[i] = error(s, "Invalid symbol")
                    hit != null && now() - hit.at < hit.ttl -> rows[i] = hit.row
                    else -> toFetch += i
                }
            }
        }
        if (toFetch.isNotEmpty()) {
            val futures = pool.invokeAll(toFetch.map { i -> Callable { fetch(list[i], range) } }, DEADLINE_MS, TimeUnit.MILLISECONDS)
            toFetch.forEachIndexed { n, i ->
                val row = try { futures[n].get() } catch (e: CancellationException) { null } catch (e: ExecutionException) { null }
                if (row == null) {
                    rows[i] = error(list[i], "Timed out")
                } else {
                    rows[i] = row
                    synchronized(cache) { cache["${list[i]}|${range.id}"] = Entry(now(), if (row.has("error")) ERROR_MS else range.cacheMs, row) }
                }
            }
        }
        return JSONArray().apply { rows.forEach { put(it) } }
    }

    private fun fetch(symbol: String, range: QuoteRange): JSONObject {
        val url = "https://query1.finance.yahoo.com/v8/finance/chart/" + URLEncoder.encode(symbol, "UTF-8") + "?range=${range.fetch}&interval=${range.interval}"
        val since = if (range.windowMs > 0) (now() - range.windowMs) / 1000 else null
        return try {
            val r = http.get(url, mapOf("User-Agent" to "Mozilla/5.0"))
            try {
                parseChart(r.body, since).put("symbol", symbol)
            } catch (e: QuoteException) {
                error(symbol, if (r.status == 200 || r.body.contains("\"chart\"")) e.message!! else "Yahoo error ${r.status}")
            }
        } catch (e: IOException) {
            error(symbol, "Offline")
        }
    }

    private fun error(symbol: String, message: String) = JSONObject().put("symbol", symbol).put("error", message)

    companion object {
        /** Error rows are retried after a minute. */
        const val ERROR_MS = 60_000L
        /** Below the bridge's 5 s timeout. */
        const val DEADLINE_MS = 4500L
    }
}

/**
 * Yahoo's symbol search for the editor (Yahoo sends no CORS headers, so the editor asks the app):
 * `[{symbol, name, exchange, type}]`, only entries with a symbol. Throws on a network or Yahoo error.
 */
class SymbolSearch(private val http: Http) {
    fun search(query: String): String {
        val url = "https://query2.finance.yahoo.com/v1/finance/search?q=" + URLEncoder.encode(query, "UTF-8") + "&quotesCount=8&newsCount=0"
        val r = http.get(url, mapOf("User-Agent" to "Mozilla/5.0"))
        if (r.status != 200) throw IOException("Yahoo error ${r.status}")
        val quotes = JSONObject(r.body).optJSONArray("quotes") ?: JSONArray()
        val out = JSONArray()
        for (i in 0 until quotes.length()) {
            val q = quotes.optJSONObject(i) ?: continue
            val symbol = q.optString("symbol").takeIf { it.isNotEmpty() } ?: continue
            out.put(JSONObject()
                .put("symbol", symbol)
                .put("name", q.optString("longname").ifEmpty { q.optString("shortname") })
                .put("exchange", q.optString("exchDisp"))
                .put("type", q.optString("typeDisp")))
        }
        return out.toString()
    }
}
