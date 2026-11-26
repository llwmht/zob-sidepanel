package io.github.llwmht.sidepanel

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
}
