package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.Executor

class NewsTest {
    private fun rss(title: String = "Harbor", count: Int = 1, body: String = "<p>Full <script>x()</script>story</p>") =
        "<rss><channel><title>$title</title>" + (1..count).joinToString("") { i ->
            "<item><title>T$i</title><link>https://h.example/$i</link><guid>g$i</guid><description>Teaser $i &amp;amp; co</description>" +
                (if (body.isEmpty()) "" else "<content:encoded xmlns:content=\"http://purl.org/rss/1.0/modules/content/\"><![CDATA[$body]]></content:encoded>") + "</item>"
        } + "</channel></rss>"

    private var clock = 1_000_000L
    private val queue = ArrayDeque<Runnable>()
    private val calls = ArrayList<String>()
    private var next: (String) -> String = { rss() }
    private val logs = ArrayList<String>()
    private fun newsWith(budget: Int = 10_000_000) = News({ u -> calls.add(u); next(u) }, { clock }, Executor { queue.add(it) }, { logs.add(it) }, budget)
    private val news = newsWith()

    private fun run() { while (queue.isNotEmpty()) queue.removeFirst().run() }
    private fun feeds(vararg f: String) = news.items(f.toList())
    private fun JSONArray.row(i: Int = 0): JSONObject = getJSONObject(i)

    @Test fun firstCallLoadingThenItems() {
        assertTrue(feeds("https://a").row().getBoolean("loading"))
        assertEquals(0, calls.size)
        run()
        val r = feeds("https://a").row()
        assertEquals("Harbor", r.getString("title"))
        assertEquals(clock, r.getLong("fetchedAt"))
        val i = r.getJSONArray("items").getJSONObject(0)
        assertEquals("g1", i.getString("id"))
        assertTrue(i.getBoolean("hasContent"))
        assertFalse(i.has("published"))
    }

    @Test fun sharedFeedOneFetch() {
        val rows = feeds("https://x", "feed://x", " https://x ")
        run()
        assertEquals(3, rows.length())
        assertEquals(listOf("https://x"), calls)
        assertTrue(queue.isEmpty())
    }

    @Test fun cachedFor15MinutesRetryAfter5() {
        feeds("https://a"); run()
        clock += 14 * 60_000L
        feeds("https://a"); assertTrue(queue.isEmpty())
        clock += 60_000L
        assertFalse(feeds("https://a").row().has("loading"))
        assertEquals(1, queue.size)
        next = { throw FeedException("Offline") }
        run()
        clock += 4 * 60_000L
        feeds("https://a"); assertTrue(queue.isEmpty())
        clock += 60_000L
        feeds("https://a"); assertEquals(1, queue.size)
    }

    @Test fun failureKeepsLastItems() {
        feeds("https://a"); run()
        clock += 15 * 60_000L
        next = { throw FeedException("Offline") }
        feeds("https://a"); run()
        val r = feeds("https://a").row()
        assertEquals("Offline", r.getString("error"))
        assertEquals(1, r.getJSONArray("items").length())
    }

    @Test fun forbiddenText() {
        next = { throw FeedException("Refuses automated readers (403)") }
        feeds("https://a"); run()
        val r = feeds("https://a").row()
        assertEquals("Refuses automated readers (403)", r.getString("error"))
        assertFalse(r.has("items"))
    }

    @Test fun badSchemeRowAndLimit() {
        val rows = feeds("ftp://x", "https://a")
        assertEquals("Only http or https feeds", rows.row(0).getString("error"))
        assertTrue(rows.row(1).getBoolean("loading"))
        assertEquals("At most 40 feeds", assertThrows(IllegalArgumentException::class.java) { news.items(List(41) { "https://f$it" }) }.message)
    }

    @Test fun articleIsSanitized() {
        feeds("https://a"); run()
        val a = news.article("https://a", "g1")
        assertEquals("Harbor", a.getString("source"))
        assertEquals("T1", a.getString("title"))
        assertTrue(a.getString("html").contains("story"))
        assertFalse(a.getString("html").contains("<script"))
    }

    @Test fun summaryOnlyArticleIsEscapedParagraph() {
        next = { rss(body = "") }
        feeds("https://a"); run()
        assertEquals("<p>Teaser 1 &amp; co</p>", news.article("https://a", "g1").getString("html"))
    }

    @Test fun unknownArticle() {
        assertEquals("Article no longer available", assertThrows(IllegalArgumentException::class.java) { news.article("https://a", "g1") }.message)
        feeds("https://a"); run()
        assertEquals("Article no longer available", assertThrows(IllegalArgumentException::class.java) { news.article("https://a", "nope") }.message)
    }

    @Test fun bodyBudgetDropsOldestBodies() {
        val n = newsWith(budget = 1500)
        val big = "<p>" + "x".repeat(800) + "</p>"
        next = { rss(body = big) }
        n.items(listOf("https://old")); run()
        clock += 1000
        n.items(listOf("https://new")); run()
        val old = n.items(listOf("https://old")).row().getJSONArray("items").getJSONObject(0)
        val new = n.items(listOf("https://new")).row().getJSONArray("items").getJSONObject(0)
        assertFalse(old.getBoolean("hasContent"))
        assertTrue(new.getBoolean("hasContent"))
        assertTrue(n.article("https://old", "g1").getString("html").startsWith("<p>Teaser"))
    }

    @Test fun oversizedBodyDropped() {
        next = { rss(body = "<p>" + "x".repeat(201 * 1024) + "</p>") }
        feeds("https://a"); run()
        assertFalse(feeds("https://a").row().getJSONArray("items").getJSONObject(0).getBoolean("hasContent"))
    }

    @Test fun outOfMemoryIsTooLargeAndRetried() {
        next = { throw OutOfMemoryError("Java heap space") }
        feeds("https://a"); run()
        assertEquals("Too large", feeds("https://a").row().getString("error"))
        clock += 5 * 60_000L
        feeds("https://a"); assertEquals(1, queue.size)
    }

    @Test fun secretNeverLogged() {
        next = { throw IllegalStateException("boom") }
        feeds("https://news.example.com/feed?token=SECRET"); run()
        val text = feeds("https://news.example.com/feed?token=SECRET").toString() + logs.joinToString()
        assertFalse(text.contains("SECRET"))
        assertTrue(logs.isNotEmpty() && logs.all { it.contains("news.example.com") })
    }

    @Test fun charsetFromDeclarationHeaderOrUtf8() {
        assertEquals("é", String(byteArrayOf(0xE9.toByte()), feedCharset("<?xml version=\"1.0\" encoding=\"ISO-8859-1\"?><rss/>".toByteArray(), null)))
        assertEquals("’", String(byteArrayOf(0x92.toByte()), feedCharset("<rss/>".toByteArray(), "text/xml; charset=windows-1252")))
        assertEquals("’", String(byteArrayOf(0x92.toByte()), feedCharset("<?xml version='1.0' encoding='windows-1252'?>".toByteArray(), "text/xml; charset=utf-8")))
        assertEquals(Charsets.UTF_8, feedCharset(byteArrayOf(0xEF.toByte(), 0xBB.toByte(), 0xBF.toByte()) + "<?xml encoding=\"ISO-8859-1\"?>".toByteArray(), null))
        assertEquals(Charsets.UTF_8, feedCharset("<?xml version=\"1.0\" encoding=\"UTF-8\"?>".toByteArray(), "text/xml; charset=iso-8859-1"))
        assertEquals(Charsets.UTF_8, feedCharset("<?xml encoding=\"nonsense-9\"?>".toByteArray(), null))
        assertEquals(Charsets.UTF_8, feedCharset("<rss/>".toByteArray(), "text/xml; charset=bad name"))
        assertEquals(Charsets.UTF_8, feedCharset("<rss/>".toByteArray(), null))
    }
    @Test fun httpFeedFetchedOverHttps() {
        val rows = feeds("http://x/rss", "HTTP://x/rss", "https://x/rss")
        run()
        assertEquals(3, rows.length())
        assertEquals(listOf("https://x/rss"), calls)
        assertEquals("Harbor", feeds("http://x/rss").row().getString("title"))
    }

    @Test fun redirectToHttpRefused() {
        assertEquals("https://b.example/f", redirectTarget("https://a.example/x", "https://b.example/f"))
        assertEquals("https://a.example/g", redirectTarget("https://a.example/x", "/g"))
        assertEquals(null, redirectTarget("https://a.example/x", "ftp://a.example/g"))
        assertEquals("http-only feed (not supported)",
            assertThrows(FeedException::class.java) { redirectTarget("https://a.example/x", "http://a.example/g") }.message)
    }

    @Test fun articleByIdOrLink() {
        next = { rss(count = 2).replace("</channel>", "<item><title>No link</title><guid>g9</guid></item></channel>") }
        feeds("https://a"); run()
        assertEquals("T2", news.article("https://a", "changed-id", "https://h.example/2").getString("title"))
        assertEquals("T1", news.article("https://a", "g1", "https://h.example/2").getString("title"))
        assertEquals("Article no longer available",
            assertThrows(IllegalArgumentException::class.java) { news.article("https://a", "changed-id", "") }.message)
    }

    @Test fun futureDatesClampedToFetchTime() {
        next = {
            "<rss><channel><title>H</title>" +
                "<item><title>Future</title><link>https://h.example/f</link><pubDate>Thu, 04 Dec 2036 09:41:00 GMT</pubDate></item>" +
                "<item><title>Past</title><link>https://h.example/p</link><pubDate>Thu, 01 Jan 1970 00:00:10 GMT</pubDate></item>" +
                "</channel></rss>"
        }
        feeds("https://a"); run()
        val items = feeds("https://a").row().getJSONArray("items")
        assertEquals(clock, items.getJSONObject(0).getLong("published"))
        assertEquals(10_000L, items.getJSONObject(1).getLong("published"))
    }

    @Test fun futureDateKeepsItsFirstTimeOnRefresh() {
        next = {
            "<rss><channel><title>H</title>" +
                "<item><title>Future</title><guid>f</guid><link>https://h.example/f</link><pubDate>Thu, 04 Dec 2036 09:41:00 GMT</pubDate></item>" +
                "</channel></rss>"
        }
        feeds("https://a"); run()
        val first = clock
        clock += 16 * 60_000L
        feeds("https://a"); run()
        assertEquals(2, calls.size)
        assertEquals(first, feeds("https://a").row().getJSONArray("items").getJSONObject(0).getLong("published"))
    }
}
