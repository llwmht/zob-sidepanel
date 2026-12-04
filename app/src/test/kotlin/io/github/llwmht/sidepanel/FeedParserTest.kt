package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class FeedParserTest {
    private val base = "https://harbor.example.com/feed"
    private fun feed(name: String) = parseFeed(resource("feeds/$name.xml"), base)

    @Suppress("DEPRECATION")
    private fun utc(y: Int, mo: Int, d: Int, h: Int, mi: Int = 0) = java.util.Date.UTC(y - 1900, mo - 1, d, h, mi, 0)

    @Test fun rss() {
        val f = feed("rss")
        assertEquals("Harbor Daily", f.title)
        assertEquals(listOf("Crane upgrade finished", "Tugboats & pilots meet", "Undated note"), f.items.map { it.title })
        val tugs = f.items[1]
        assertEquals("tug-1", tugs.id)
        assertEquals("https://harbor.example.com/news/tugs", tugs.link) // relative link resolved
        assertEquals(utc(2026, 12, 4, 8, 41), tugs.published)
        assertEquals("Short teaser about tugs.", tugs.summary)
        assertTrue(tugs.content!!.startsWith("<p>Full story about <b>tugs</b>.</p>"))
        assertEquals("https://harbor.example.com/a.jpg", tugs.image) // <img src="/a.jpg"> resolved
        assertEquals("https://cdn.example.com/crane.jpg", f.items[0].image)
        assertEquals("https://harbor.example.com/news/crane", f.items[0].id) // no guid: the link
        assertNull(f.items[2].published)
        assertEquals("https://cdn.example.com/note.png", f.items[2].image)
    }

    @Test fun atom() {
        val f = feed("atom")
        assertEquals("Lantern Notes", f.title)
        assertEquals(listOf("Wicks", "Lamps & oil", "Glass"), f.items.map { it.title })
        val lamps = f.items[1]
        assertEquals("tag:lantern.example.com,2026:1", lamps.id)
        assertEquals("https://lantern.example.com/lamps", lamps.link)
        assertEquals("Lamps summary.", lamps.summary)
        assertEquals("<p>All about lamps.</p>", lamps.content)
        assertEquals("https://cdn.example.com/lamp.jpg", lamps.image)
        assertTrue(f.items[0].content!!.contains("<em>care</em>"))
        assertEquals("Wick care.", f.items[0].summary)
        assertEquals(utc(2026, 12, 3, 0), f.items[2].published)
        assertNull(f.items[2].content)
    }

    @Test fun rdf() {
        val f = feed("rdf")
        assertEquals("Orchard Wire", f.title)
        assertEquals(listOf("Plums", "Pears", "Apples"), f.items.map { it.title })
        assertEquals(utc(2026, 12, 3, 8), f.items[0].published)
    }

    @Test fun summaryOnly() {
        val f = feed("summary-only")
        assertEquals(3, f.items.size)
        f.items.forEach {
            assertNull(it.content)
            assertEquals(300, it.summary.length)
            assertTrue(it.summary.endsWith("…"))
        }
    }

    @Test fun dates() {
        assertEquals(utc(2026, 12, 4, 8, 41), parseFeedDate("Thu, 04 Dec 2026 09:41:00 +0100"))
        assertEquals(utc(2026, 12, 4, 9, 41), parseFeedDate("Thu, 04 Dec 2026 09:41:00 GMT"))
        assertEquals(utc(2026, 12, 4, 14, 41), parseFeedDate("Thu, 04 Dec 2026 09:41:00 EST"))
        assertEquals(utc(2026, 12, 4, 9, 41), parseFeedDate("2026-12-04T09:41:00Z"))
        assertEquals(utc(2026, 12, 4, 8, 41), parseFeedDate("2026-12-04T09:41:00+01:00"))
        assertEquals(utc(2026, 12, 4, 0), parseFeedDate("2026-12-04"))
        assertNull(parseFeedDate("garbage"))
        assertNull(parseFeedDate("2026-13-45"))
        assertNull(parseFeedDate(""))
    }

    @Test fun notAFeed() {
        assertThrows(FeedException::class.java) { parseFeed("<html><body>hi</body></html>", base) }
        assertThrows(FeedException::class.java) { parseFeed("plain text", base) }
    }

    @Test fun keepsThirtyNewest() {
        val items = (1..40).joinToString("") {
            "<item><title>T$it</title><link>https://x.example/$it</link><pubDate>Thu, 04 Dec 2026 00:00:${"%02d".format(it)} GMT</pubDate></item>"
        }
        val f = parseFeed("<rss><channel><title>x</title>$items</channel></rss>", base)
        assertEquals(30, f.items.size)
        assertEquals((40 downTo 11).map { "T$it" }.toSet(), f.items.map { it.title }.toSet().let { got -> if (got.size == 30) got else emptySet() })
    }

    @Test fun htmlEntitiesDoNotFailTheFeed() {
        val xml = "<rss><channel><title>t</title><item><title>Caf&eacute;&nbsp;racer &hellip; &foo; &amp; &#233;</title>" +
            "<link>https://a.example/1</link><content:encoded xmlns:content=\"http://purl.org/rss/1.0/modules/content/\">" +
            "<![CDATA[<p>a&nbsp;b</p>]]></content:encoded></item></channel></rss>"
        val i = parseFeed(xml, base).items.single()
        assertEquals("Café racer … &foo; & é", i.title)
        assertEquals("<p>a&nbsp;b</p>", i.content)
    }

    @Test fun externalEntitiesAreNotLoaded() {
        val marker = "XXE-MARKER-7f3a9c"
        val file = FeedParserTest::class.java.classLoader!!.getResource("feeds/secret.txt")!!.toExternalForm()
        val xml = "<?xml version=\"1.0\"?><!DOCTYPE rss [<!ENTITY x SYSTEM \"$file\">]>" +
            "<rss><channel><title>t</title><item><title>a &x; b</title><link>https://a.example/1</link></item></channel></rss>"
        try {
            assertFalse(parseFeed(xml, base).items.joinToString { it.title }.contains(marker))
        } catch (e: FeedException) {
            assertEquals("Not a feed", e.message)
        }
    }

    private fun within2s(xml: String, check: (Feed) -> Unit = {}) {
        val t = System.nanoTime()
        try { check(parseFeed(xml, base)) } catch (e: FeedException) { assertEquals("Not a feed", e.message) }
        assertTrue("took ${(System.nanoTime() - t) / 1_000_000} ms", System.nanoTime() - t < 2_000_000_000L)
    }

    private fun rssWith(body: String) =
        "<rss><channel><title>t</title><item><title>a</title><link>https://a.example/1</link>$body</item></channel></rss>"

    @Test fun manyUnknownEntitiesAreLinear() = within2s(rssWith("<description>" + "&foo;".repeat(800_000) + "</description>"))

    @Test fun unterminatedCdataIsLinear() = within2s(rssWith("<description>" + "<![CDATA[".repeat(10_000) + "</description>"))

    @Test fun hostileHtmlInSummaryIsLinear() {
        for (junk in listOf("<script", "<", "<img ", "<p")) {
            within2s(rssWith("<description><![CDATA[" + junk.repeat(2_000_000 / junk.length) + "]]></description>"))
        }
    }

    @Test fun deepNestingIsContained() = within2s(rssWith(
        "<content:encoded xmlns:content=\"http://purl.org/rss/1.0/modules/content/\">" +
            "<![CDATA[x]]>" + "<div>".repeat(50_000) + "</content:encoded>"))

    @Test fun deepXhtmlIsContained() = within2s(
        "<feed xmlns=\"http://www.w3.org/2005/Atom\"><title>t</title><entry><title>a</title><link href=\"https://a.example/1\"/>" +
            "<content type=\"xhtml\">" + "<div>".repeat(50_000) + "</content></entry></feed>")

    @Test fun mediaTitleDoesNotReplaceTitle() {
        val xml = "<rss xmlns:media=\"http://search.yahoo.com/mrss/\"><channel><title>t</title><item>" +
            "<media:title>Wrong</media:title><media:description>Wrong too</media:description>" +
            "<title>Right</title><link>https://a.example/1</link><description>Right text</description></item></channel></rss>"
        val i = parseFeed(xml, base).items.single()
        assertEquals("Right", i.title)
        assertEquals("Right text", i.summary)
    }
    @Test fun entityDeclarationsAreRefused() {
        val xml = "<?xml version=\"1.0\"?><!DOCTYPE rss [<!ENTITY a \"aaaaaaaaaa\"><!ENTITY b \"&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;\">]>" +
            "<rss><channel><title>t</title><item><title>&b;</title><link>https://a.example/1</link></item></channel></rss>"
        assertEquals("Not a feed", assertThrows(FeedException::class.java) { parseFeed(xml, base) }.message)
    }

    @Test fun tooMuchTextStopsTheParse() {
        val text = "x".repeat(90_000)
        val xml = "<rss><channel><title>t</title>" + (1..100).joinToString("") {
            "<item><title>a</title><link>https://a.example/$it</link><description>$text</description></item>"
        } + "</channel></rss>"
        assertEquals("Too large", assertThrows(FeedException::class.java) { parseFeed(xml, base) }.message)
    }

    @Test fun namedEntitiesInCdataAndEscapedHtml() {
        val names = "Eacute Egrave Ecirc Agrave Acirc Ccedil Ocirc Ucirc Icirc oelig OElig aelig AElig uuml ouml auml szlig"
        val xml = "<rss><channel><title>t</title>" +
            "<item><title><![CDATA[L&rsquo;essai]]></title><link>https://a.example/1</link>" +
            "<description>&lt;p&gt;Caf&amp;eacute; &amp;Eacute;t&amp;eacute;&lt;/p&gt;</description></item>" +
            "<item><title>&lt;b&gt;${names.split(" ").joinToString("") { "&amp;$it;" }}&lt;/b&gt;</title><link>https://a.example/2</link>" +
            "<description><![CDATA[<p>&laquo;&nbsp;&OElig;uvre&nbsp;&raquo;</p>]]></description></item></channel></rss>"
        val (a, b) = parseFeed(xml, base).items
        assertEquals("L’essai", a.title)
        assertEquals("Café Été", a.summary)
        assertEquals("ÉÈÊÀÂÇÔÛÎœŒæÆüöäß", b.title)
        assertEquals("« Œuvre »", b.summary)
    }

    @Test fun zoneNames() {
        for ((zone, h) in listOf("CET" to 8, "CEST" to 7, "BST" to 8, "MET" to 8, "MEST" to 7, "EET" to 7, "EEST" to 6,
            "WET" to 9, "WEST" to 8, "XYZ" to 9, "A" to 9)) {
            assertEquals(zone, utc(2026, 12, 4, h, 41), parseFeedDate("Thu, 04 Dec 2026 09:41:00 $zone"))
        }
    }
}
