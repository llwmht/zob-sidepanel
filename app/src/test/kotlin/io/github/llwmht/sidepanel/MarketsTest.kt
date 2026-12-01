package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

class MarketsTest {
    private val aapl = resource("yahoo-aapl.json")
    private val unknown = resource("yahoo-unknown.json")
    private var clock = 1_000_000L
    private val pool = Executors.newFixedThreadPool(4)
    private val http = FakeHttp { r -> if (r.url.contains("/AAPL?")) HttpResult(200, aapl) else HttpResult(404, unknown) }
    private val quotes = Quotes(http, { clock }, pool)

    @After fun stop() { pool.shutdownNow() }

    @Test fun normalizes() =
        assertEquals(listOf("AAPL", "SPY", "^GSPC"), normalizeSymbols(listOf(" aapl", "SPY", "aapl", "", "^gspc")))

    @Test fun tooMany() {
        val e = assertThrows(IllegalArgumentException::class.java) { normalizeSymbols((1..21).map { "S$it" }) }
        assertEquals("At most 20 symbols", e.message)
    }

    @Test fun parsesSample() {
        val meta = JSONObject(aapl).getJSONObject("chart").getJSONArray("result").getJSONObject(0).getJSONObject("meta")
        val q = parseChart(aapl)
        assertEquals("AAPL", q.getString("symbol"))
        assertEquals("USD", q.getString("currency"))
        assertEquals("Apple Inc.", q.getString("name"))
        val price = meta.getDouble("regularMarketPrice")
        val prev = meta.getDouble("chartPreviousClose")
        assertEquals(price, q.getDouble("price"), 1e-9)
        assertEquals(prev, q.getDouble("previousClose"), 1e-9)
        assertEquals(price - prev, q.getDouble("change"), 1e-9)
        assertEquals((price - prev) / prev * 100, q.getDouble("changePercent"), 1e-9)
    }

    @Test fun seriesDropsNulls() {
        val closes = JSONObject(aapl).getJSONObject("chart").getJSONArray("result").getJSONObject(0)
            .getJSONObject("indicators").getJSONArray("quote").getJSONObject(0).getJSONArray("close")
        val nonNull = (0 until closes.length()).count { !closes.isNull(it) }
        assertTrue(nonNull < closes.length())
        assertEquals(nonNull, parseChart(aapl).getJSONArray("series").length())
    }

    @Test fun missingPreviousClose() {
        val doc = JSONObject(aapl)
        val meta = doc.getJSONObject("chart").getJSONArray("result").getJSONObject(0).getJSONObject("meta")
        meta.remove("chartPreviousClose"); meta.remove("previousClose")
        val q = parseChart(doc.toString())
        assertTrue(q.isNull("change")); assertTrue(q.isNull("changePercent")); assertTrue(q.isNull("previousClose"))
        assertTrue(q.has("price"))
    }

    @Test fun unknownSymbolIsRowError() {
        val e = assertThrows(QuoteException::class.java) { parseChart(unknown) }
        assertEquals("No data found, symbol may be delisted", e.message)
        val row = quotes.quotes(listOf("ZZZZNOTREAL1")).getJSONObject(0)
        assertEquals("No data found, symbol may be delisted", row.getString("error"))
    }

    @Test fun invalidSymbolNeverFetched() {
        val rows = quotes.quotes(listOf("AAPL", "A/B"))
        assertEquals("A/B", rows.getJSONObject(1).getString("symbol"))
        assertEquals("Invalid symbol", rows.getJSONObject(1).getString("error"))
        assertEquals(1, http.requests.size)
        assertTrue(http.requests[0].url.endsWith("/chart/AAPL?range=1d&interval=5m"))
        assertTrue(http.requests[0].url.startsWith("https://query1.finance.yahoo.com/v8/finance/chart/"))
    }

    @Test fun urlEncodesSymbol() {
        quotes.quotes(listOf("^GSPC", "EURUSD=X"))
        val urls = http.requests.map { it.url }.toSet()
        assertTrue(urls.any { it.contains("/chart/%5EGSPC?range=1d&interval=5m") })
        assertTrue(urls.any { it.contains("/chart/EURUSD%3DX?range=1d&interval=5m") })
    }

    @Test fun cachesSixtySeconds() {
        quotes.quotes(listOf("AAPL"))
        clock += 59_000
        quotes.quotes(listOf("AAPL"))
        assertEquals(1, http.requests.size)
        clock += 2_000
        quotes.quotes(listOf("AAPL"))
        assertEquals(2, http.requests.size)
    }

    @Test fun offlineIsRowError() {
        http.respond = { r -> if (r.url.contains("/AAPL?")) throw IOException("down") else HttpResult(200, aapl.replace("\"AAPL\"", "\"SPY\"")) }
        val rows = quotes.quotes(listOf("AAPL", "SPY"))
        assertEquals("Offline", rows.getJSONObject(0).getString("error"))
        assertFalse(rows.getJSONObject(1).has("error"))
    }

    @Test fun slowSymbolTimesOut() {
        val latch = CountDownLatch(1)
        http.respond = { r -> if (r.url.contains("/SLOW?")) { latch.await(); HttpResult(200, aapl) } else HttpResult(200, aapl) }
        val t0 = System.nanoTime()
        val rows = quotes.quotes(listOf("AAPL", "SLOW"))
        val ms = (System.nanoTime() - t0) / 1_000_000
        latch.countDown()
        assertTrue("took $ms ms", ms < 4800)
        assertEquals("Timed out", rows.getJSONObject(1).getString("error"))
        assertFalse(rows.getJSONObject(0).has("error"))
    }

    private fun url(i: Int) = http.requests[i].url

    @Test fun rangeUrl() {
        for ((id, iv) in listOf("5d" to "30m", "1mo" to "1d", "1y" to "1d")) {
            quotes.quotes(listOf("AAPL"), QuoteRange.of(id))
            assertTrue(http.requests.last().url.contains("range=$id&interval=$iv"))
        }
    }

    @Test fun unknownRangeIsDay() {
        assertEquals(QuoteRange.D1, QuoteRange.of("10y"))
        assertEquals(QuoteRange.D1, QuoteRange.of(null))
        assertEquals(QuoteRange.D1, QuoteRange.of(""))
    }

    @Test fun cachePerRange() {
        quotes.quotes(listOf("AAPL")); quotes.quotes(listOf("AAPL"), QuoteRange.M1)
        assertEquals(2, http.requests.size)
        quotes.quotes(listOf("AAPL")); quotes.quotes(listOf("AAPL"), QuoteRange.M1)
        assertEquals(2, http.requests.size)
        clock += 61_000
        quotes.quotes(listOf("AAPL")); quotes.quotes(listOf("AAPL"), QuoteRange.M1)
        assertEquals(3, http.requests.size)
        assertTrue(url(2).contains("range=1d"))
        clock += 30 * 60_000 + 1_000
        quotes.quotes(listOf("AAPL"), QuoteRange.M1)
        assertEquals(4, http.requests.size)
        assertTrue(url(3).contains("range=1mo"))
    }

    @Test fun errorsCachedOneMinute() {
        quotes.quotes(listOf("ZZZ"), QuoteRange.Y1)
        clock += 59_000
        quotes.quotes(listOf("ZZZ"), QuoteRange.Y1)
        assertEquals(1, http.requests.size)
        clock += 2_000
        quotes.quotes(listOf("ZZZ"), QuoteRange.Y1)
        assertEquals(2, http.requests.size)
    }

    @Test fun thinKeepsLast() {
        val big = JSONArray().apply { for (i in 0 until 1000) put(i.toDouble()) }
        val t = thin(big)
        assertTrue(t.length() <= 300)
        assertEquals(0.0, t.getDouble(0), 0.0)
        assertEquals(999.0, t.getDouble(t.length() - 1), 0.0)
        val small = JSONArray().apply { for (i in 0 until 10) put(i.toDouble()) }
        assertEquals(small.toString(), thin(small).toString())
    }

    @Test fun periodChangeFromChartPreviousClose() {
        val doc = JSONObject(aapl)
        val meta = doc.getJSONObject("chart").getJSONArray("result").getJSONObject(0).getJSONObject("meta")
        meta.put("regularMarketPrice", 110.0).put("chartPreviousClose", 100.0).put("previousClose", 50.0)
        val q = parseChart(doc.toString())
        assertEquals(10.0, q.getDouble("change"), 1e-9)
        assertEquals(10.0, q.getDouble("changePercent"), 1e-9)
    }

    private fun result(doc: JSONObject) = doc.getJSONObject("chart").getJSONArray("result").getJSONObject(0)
    private fun stamps() = result(JSONObject(aapl)).getJSONArray("timestamp")

    @Test fun timesParallelToSeries() {
        val q = parseChart(aapl)
        val doc = result(JSONObject(aapl))
        val closes = doc.getJSONObject("indicators").getJSONArray("quote").getJSONObject(0).getJSONArray("close")
        val kept = (0 until closes.length()).filter { !closes.isNull(it) }
        assertEquals(kept.map { doc.getJSONArray("timestamp").getLong(it) }, List(q.getJSONArray("times").length()) { q.getJSONArray("times").getLong(it) })
    }

    @Test fun timesStayAlignedThroughThinning() {
        val doc = JSONObject(aapl)
        val r = result(doc)
        val ts = JSONArray(); val cl = JSONArray()
        for (i in 0 until 1000) { ts.put(1_700_000_000L + i * 60); cl.put((1_700_000_000L + i * 60).toDouble()) } // close = its own time
        r.put("timestamp", ts); r.getJSONObject("indicators").getJSONArray("quote").getJSONObject(0).put("close", cl)
        val q = parseChart(doc.toString())
        val s = q.getJSONArray("series"); val t = q.getJSONArray("times")
        assertTrue(s.length() <= 300)
        assertEquals(s.length(), t.length())
        for (i in 0 until s.length()) assertEquals(s.getDouble(i), t.getLong(i).toDouble(), 0.0)
        assertEquals(1_700_000_000L + 999 * 60, t.getLong(t.length() - 1))
    }

    @Test fun noTimestampsGiveEmptyTimes() {
        val doc = JSONObject(aapl); result(doc).remove("timestamp")
        assertEquals(0, parseChart(doc.toString()).getJSONArray("times").length())
    }

    @Test fun windowKeepsPointsSinceAndMeasuresFromTheFirst() {
        val ts = stamps()
        val since = ts.getLong(ts.length() - 10)
        val q = parseChart(aapl, since)
        val t = q.getJSONArray("times"); val s = q.getJSONArray("series")
        assertTrue(t.length() in 1..10)
        for (i in 0 until t.length()) assertTrue(t.getLong(i) >= since)
        assertEquals(s.getDouble(0), q.getDouble("previousClose"), 1e-9)
        assertEquals((q.getDouble("price") - s.getDouble(0)) / s.getDouble(0) * 100, q.getDouble("changePercent"), 1e-9)
        val none = parseChart(aapl, ts.getLong(ts.length() - 1) + 1)
        assertEquals(0, none.getJSONArray("series").length())
        assertTrue(none.isNull("changePercent"))
    }

    @Test fun windowRangesFetchLongerAndCutToNow() {
        for ((id, fetch, iv) in listOf(Triple("24h", "5d", "15m"), Triple("7d", "1mo", "60m"), Triple("30d", "3mo", "1d"), Triple("365d", "1y", "1d"))) {
            quotes.quotes(listOf("AAPL"), QuoteRange.of(id))
            assertTrue(http.requests.last().url.contains("range=$fetch&interval=$iv"))
        }
        val last = stamps().getLong(stamps().length() - 1)
        clock = (last + 86_400 - 30 * 60) * 1000 // the 24 h window starts 30 min before the last point
        val rows = Quotes(http, { clock }, pool).quotes(listOf("AAPL"), QuoteRange.H24)
        val t = rows.getJSONObject(0).getJSONArray("times")
        assertTrue(t.length() in 1..7)
        for (i in 0 until t.length()) assertTrue(t.getLong(i) >= last - 30 * 60)
    }

    @Test fun windowCachedApartFromDay() {
        quotes.quotes(listOf("AAPL")); quotes.quotes(listOf("AAPL"), QuoteRange.H24)
        assertEquals(2, http.requests.size)
        quotes.quotes(listOf("AAPL"), QuoteRange.H24)
        assertEquals(2, http.requests.size)
        clock += 61_000
        quotes.quotes(listOf("AAPL"), QuoteRange.H24)
        assertEquals(3, http.requests.size)
    }
}
