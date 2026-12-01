package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.IOException

class SymbolSearchTest {
    private val reply = """{"count":3,"quotes":[
        {"exchange":"PAR","shortname":"LVMH","quoteType":"EQUITY","symbol":"MC.PA","typeDisp":"Equity","longname":"LVMH Moët Hennessy","exchDisp":"Paris"},
        {"shortname":"SPDR S&P 500","symbol":"SPY","typeDisp":"ETF","exchDisp":"NYSEArca"},
        {"index":"news","shortname":"no symbol"}
    ],"news":[]}"""

    @Test fun mapsQuotesAndSkipsEntriesWithoutSymbol() {
        val http = FakeHttp().then(200, reply)
        val out = JSONArray(SymbolSearch(http).search("lvmh moet"))
        assertEquals(2, out.length())
        val mc = out.getJSONObject(0)
        assertEquals("MC.PA", mc.getString("symbol"))
        assertEquals("LVMH Moët Hennessy", mc.getString("name")) // longname first
        assertEquals("Paris", mc.getString("exchange"))
        assertEquals("Equity", mc.getString("type"))
        assertEquals("SPDR S&P 500", out.getJSONObject(1).getString("name")) // shortname when no longname
        val req = http.requests[0]
        assertEquals("https://query2.finance.yahoo.com/v1/finance/search?q=lvmh+moet&quotesCount=8&newsCount=0", req.url)
        assertEquals("Mozilla/5.0", req.headers["User-Agent"])
    }

    @Test fun emptyReply() {
        assertEquals("[]", SymbolSearch(FakeHttp().then(200, """{"quotes":[]}""")).search("zzzz"))
        assertEquals("[]", SymbolSearch(FakeHttp().then(200, "{}")).search("zzzz"))
    }

    @Test fun upstreamFailureThrows() {
        assertThrows(IOException::class.java) { SymbolSearch(FakeHttp().then(500, "oops")).search("a") }
        assertThrows(IOException::class.java) { SymbolSearch(FakeHttp().thenOffline()).search("a") }
        assertThrows(Exception::class.java) { SymbolSearch(FakeHttp().then(200, "<html>")).search("a") }
    }
}
