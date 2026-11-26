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

/** Trims, uppercases, drops empties and duplicates (order kept). More than 20 is an error. */
fun normalizeSymbols(input: List<String>): List<String> {
    val out = input.map { it.trim().uppercase() }.filter { it.isNotEmpty() }.distinct()
    require(out.size <= MAX_SYMBOLS) { "At most $MAX_SYMBOLS symbols" }
    return out
}

/**
 * One quote from a Yahoo chart reply: {symbol, name?, price, previousClose, change, changePercent, currency, series}.
 * previousClose, change and changePercent are null when Yahoo gives no previous close.
 * Throws [QuoteException] with Yahoo's message when the reply holds no data.
 */
fun parseChart(json: String): JSONObject {
    val chart = try { JSONObject(json).getJSONObject("chart") } catch (e: Exception) { throw QuoteException("Unreadable reply") }
    val result = chart.optJSONArray("result")?.optJSONObject(0)
        ?: throw QuoteException(chart.optJSONObject("error")?.optString("description")?.takeIf { it.isNotEmpty() } ?: "No data")
    val meta = result.getJSONObject("meta")
    if (!meta.has("regularMarketPrice")) throw QuoteException("No price")
    val price = meta.getDouble("regularMarketPrice")
    val prev = when {
        meta.has("chartPreviousClose") -> meta.getDouble("chartPreviousClose")
        meta.has("previousClose") -> meta.getDouble("previousClose")
        else -> null
    }
    val closes = result.optJSONObject("indicators")?.optJSONArray("quote")?.optJSONObject(0)?.optJSONArray("close")
    val series = JSONArray()
    if (closes != null) for (i in 0 until closes.length()) if (!closes.isNull(i)) series.put(closes.getDouble(i))
    val change = prev?.let { price - it }
    return JSONObject()
        .put("symbol", meta.optString("symbol"))
        .apply { meta.optString("shortName").takeIf { it.isNotEmpty() }?.let { put("name", it) } }
        .put("price", price)
        .put("previousClose", prev ?: JSONObject.NULL)
        .put("change", change ?: JSONObject.NULL)
        .put("changePercent", if (change != null && prev != null && prev != 0.0) change / prev * 100 else JSONObject.NULL)
        .put("currency", meta.optString("currency"))
        .put("series", series)
}

/**
 * Quotes from Yahoo's chart endpoint (no key). Only symbols matching [SYMBOL] reach the URL. Every row,
 * errors included, is cached for a minute so several widgets or reloads do not multiply requests.
 */
class Quotes(private val http: Http, private val now: () -> Long, private val pool: ExecutorService) {
    private class Entry(val at: Long, val row: JSONObject)
    private val cache = HashMap<String, Entry>()

    fun quotes(symbols: List<String>): JSONArray {
        val list = normalizeSymbols(symbols)
        val rows = arrayOfNulls<JSONObject>(list.size)
        val toFetch = mutableListOf<Int>()
        synchronized(cache) {
            list.forEachIndexed { i, s ->
                val hit = cache[s]
                when {
                    !SYMBOL.matches(s) -> rows[i] = error(s, "Invalid symbol")
                    hit != null && now() - hit.at < CACHE_MS -> rows[i] = hit.row
                    else -> toFetch += i
                }
            }
        }
        if (toFetch.isNotEmpty()) {
            val futures = pool.invokeAll(toFetch.map { i -> Callable { fetch(list[i]) } }, DEADLINE_MS, TimeUnit.MILLISECONDS)
            toFetch.forEachIndexed { n, i ->
                val row = try { futures[n].get() } catch (e: CancellationException) { null } catch (e: ExecutionException) { null }
                if (row == null) {
                    rows[i] = error(list[i], "Timed out")
                } else {
                    rows[i] = row
                    synchronized(cache) { cache[list[i]] = Entry(now(), row) }
                }
            }
        }
        return JSONArray().apply { rows.forEach { put(it) } }
    }

    private fun fetch(symbol: String): JSONObject {
        val url = "https://query1.finance.yahoo.com/v8/finance/chart/" + URLEncoder.encode(symbol, "UTF-8") + "?range=1d&interval=5m"
        return try {
            val r = http.get(url, mapOf("User-Agent" to "Mozilla/5.0"))
            try {
                parseChart(r.body).put("symbol", symbol)
            } catch (e: QuoteException) {
                error(symbol, if (r.status == 200 || r.body.contains("\"chart\"")) e.message!! else "Yahoo error ${r.status}")
            }
        } catch (e: IOException) {
            error(symbol, "Offline")
        }
    }

    private fun error(symbol: String, message: String) = JSONObject().put("symbol", symbol).put("error", message)

    companion object {
        const val CACHE_MS = 60_000L
        /** Below the bridge's 5 s timeout. */
        const val DEADLINE_MS = 4500L
    }
}
