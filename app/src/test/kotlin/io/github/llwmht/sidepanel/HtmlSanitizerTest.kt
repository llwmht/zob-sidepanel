package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HtmlSanitizerTest {
    private val base = "https://harbor.example.com/news/story"
    private fun clean(html: String) = sanitizeHtml(html, base)

    // Every '<' of the output must open one of our own tags, with only our own attributes.
    private val safeTag = Regex(
        "</?(p|br|h2|h3|h4|ul|ol|li|blockquote|em|strong|b|i|figure|figcaption|a)>|" +
            "<img( src=\"https?://[^\"<>]*\")?( alt=\"[^\"<>]*\")?>|<a href=\"https?://[^\"<>]*\">"
    )

    private fun assertSafe(input: String) {
        val out = clean(input)
        var i = out.indexOf('<')
        while (i >= 0) {
            assertEquals("unsafe tag at $i in: $out", i, safeTag.find(out, i)?.range?.first)
            i = out.indexOf('<', i + 1)
        }
        assertEquals("not idempotent for: $input", out, clean(out))
    }

    private val schemeTricks = listOf(
        "java&#x0C;script:alert(1)", "java&#1;script:alert(1)", "java script:alert(1)", "&#1;javascript:alert(1)",
        "java\tscript:alert(1)", "java\nscript:alert(1)", "&#106;avascript:alert(1)", "javascript&#58;alert(1)",
        "ftp://x.example/a", "mailto:a@x.example",
    )

    private val hostile = schemeTricks.map { "<a href=\"$it\">x</a><img src=\"$it\">" } + listOf(
        "<script>alert(1)</script>",
        "<SCRIPT>alert(1)</SCRIPT>",
        "<ScRiPt src=//evil.example/x.js></sCrIpT>",
        "<scr<script>ipt>alert(1)</script>",
        "<<script>script>alert(1)<</script>/script>",
        "<img src=x onerror=alert(1)>",
        "<img src=\"java&#x09;script:alert(1)\">",
        "<img src=\"data:image/png;base64,AAAA\">",
        "<a href=\"javascript:alert(1)\">x</a>",
        "<a href=\" javascript:alert(1)\">x</a>",
        "<a href=\"JAVASCRIPT:alert(1)\">x</a>",
        "<a href=\"java&Tab;script:alert(1)\">x</a>",
        "<a href=\"jav&NewLine;ascript&colon;alert(1)\">x</a>",
        "<a href=\"vbscript:msgbox(1)\">x</a>",
        "<a href=\"file:///etc/passwd\">x</a>",
        "<a href=\"https://x.example/\" onclick=\"alert(1)\">x</a>",
        "<svg><script>alert(1)</script></svg>",
        "<svg onload=alert(1)>",
        "<math><mi xlink:href=\"javascript:alert(1)\">x</mi></math>",
        "<style>body{background:url(javascript:alert(1))}</style>",
        "<iframe src=\"https://evil.example/\"></iframe>",
        "<object data=\"x.swf\"></object><embed src=\"x.swf\"><form action=\"/x\"><input></form>",
        "<template><script>alert(1)</script></template><noscript><img src=x onerror=alert(1)></noscript>",
        "&lt;script&gt;alert(1)&lt;/script&gt;",
        "<p>unclosed <em>tags <script>alert(1)",
        "<img src=\"/a.jpg\" alt=\"&quot; onerror=alert(1) x=&quot;\">",
        "<img alt='a>b\" onerror=alert(1)' src='/x.jpg'>",
        "<p title=\"<script>\">x</p>",
        "<!-- <script>alert(1)</script> --><![CDATA[<script>alert(1)</script>]]><?php echo 1 ?><!DOCTYPE html>",
        "<a href=\"https://x.example/\"",
        "<p>x</p><img src=\"/a.jpg",
        "<p/onclick=alert(1)>x",
        "</p><p>&#60;script&#62;alert(1)&#60;/script&#62;</p>",
        "<h1 onmouseover=alert(1)>T</h1>",
    )

    @Test fun hostileContentNeverSurvives() {
        for (h in hostile) assertSafe(h)
        for (h in hostile) assertFalse(h, clean(h).contains("<script", ignoreCase = true))
    }

    @Test fun allowedMarkupRoundTrips() {
        val html = "<p>a <em>b</em> <strong>c</strong> <b>d</b> <i>e</i><br></p><h2>x</h2><h3>y</h3><h4>z</h4>" +
            "<ul><li>1</li></ul><ol><li>2</li></ol><blockquote>q</blockquote>" +
            "<figure><img src=\"https://cdn.example.com/a.jpg\" alt=\"A\"><figcaption>cap</figcaption></figure>" +
            "<a href=\"https://example.com/x\">link</a>"
        assertEquals(html, clean(html))
    }

    @Test fun scriptStyleAndSvgGoWithTheirContent() {
        assertEquals("<p>ab</p>", clean("<p>a<script>x</script>b</p>"))
        assertEquals("a", clean("a<SCRIPT type=\"text/javascript\">x()</SCRIPT >"))
        assertEquals("ab", clean("a<style>p{color:red}</style>b"))
        assertEquals("ab", clean("a<svg><script>x</script><text>t</text></svg>b"))
        assertEquals("ab", clean("a<iframe src=\"https://x.example/\">fallback</iframe>b"))
        assertEquals("a", clean("a<script>never closed <p>b</p>"))
        assertEquals("ab", clean("a<embed src=\"x\">b")) // void: only the tag goes
    }

    @Test fun scriptSplitTricks() {
        assertEquals("ipt&gt;alert(1)", clean("<scr<script>ipt>alert(1)</script>"))
        assertEquals("&lt;/script&gt;", clean("<<script>script>alert(1)<</script>/script>"))
    }

    @Test fun imagesKeepOnlyAnHttpSrcAndAlt() {
        assertEquals("<img src=\"https://harbor.example.com/news/x\">", clean("<img src=x onerror=alert(1)>"))
        assertEquals("<img alt=\"d\">", clean("<img src=\"data:image/png;base64,AAAA\" alt=\"d\">"))
        assertEquals("<img>", clean("<img src=\"java&#x09;script:alert(1)\">"))
        assertEquals("<img src=\"http://cdn.example.com/a.jpg\">", clean("<IMG SRC=\"http://cdn.example.com/a.jpg\" width=10>"))
    }

    @Test fun linksKeepOnlyAnHttpHref() {
        assertEquals("x", clean("<a href=\"javascript:alert(1)\">x</a>"))
        assertEquals("x", clean("<a href=\" javascript:alert(1)\">x</a>"))
        assertEquals("x", clean("<a href=\"java&Tab;script:alert(1)\">x</a>"))
        assertEquals("x", clean("<a href=\"vbscript:x\">x</a>"))
        assertEquals("x", clean("<a href=\"file:///etc/passwd\">x</a>"))
        assertEquals("x", clean("<a href=\"https:nohost\">x</a>"))
        assertEquals("<a href=\"https://x.example/\">x</a>", clean("<a href=\"https://x.example/\" onclick=\"alert(1)\">x</a>"))
        assertEquals("<a href=\"https://cdn.example.com/p\">x</a>", clean("<a href=\"//cdn.example.com/p\">x</a>"))
        assertEquals("<a href=\"https://harbor.example.com/other\">x</a>", clean("<a href=\"/other\">x</a>"))
        assertEquals("<a href=\"https://x.example/\">x</a>", clean("<a href=\"https://x.example/\" href=\"javascript:x\">x</a>"))
        assertEquals("<a href=\"https://h.example/x\">x</a>", sanitizeHtml("<a href=\"x\">x</a>", "https://h.example"))
        assertEquals("x", sanitizeHtml("<a href=\"x\">x</a>", "")) // nothing to resolve against
        assertEquals("<img src=\"https://h/x.jpg\">", sanitizeHtml("<img src=\"x.jpg\">", "https://h")) // base without a path
        assertEquals("x", sanitizeHtml("<a href=\"//h.example/x\">x</a>", "ftp://f.example/"))
        for (bad in schemeTricks) assertEquals(bad, "x", clean("<a href=\"$bad\">x</a>"))
    }

    @Test fun attributesUnquotedAndSingleQuoted() {
        assertEquals("<a href=\"https://example.com/a?b=1&amp;c=2\">x</a>", clean("<a href=https://example.com/a?b=1&amp;c=2>x</a>"))
        assertEquals("<img src=\"https://harbor.example.com/p.jpg\" alt=\"It&quot;s &gt; 2\">", clean("<img src='/p.jpg' alt='It\"s > 2'>"))
        assertEquals("<img src=\"https://harbor.example.com/a.jpg\" alt=\"&quot; onerror=alert(1) x=&quot;\">",
            clean("<img src=\"/a.jpg\" alt=\"&quot; onerror=alert(1) x=&quot;\">"))
    }

    @Test fun otherAttributesGo() {
        assertEquals("<p>x</p>", clean("<p style=\"color:red\" class=\"lead\" onclick=\"x()\">x</p>"))
        assertEquals("<p>x</p>", clean("<P/onclick=alert(1)>x</P>"))
    }

    @Test fun textIsReEscaped() {
        assertEquals("&lt;script&gt;alert(1)&lt;/script&gt;", clean("&lt;script&gt;alert(1)&lt;/script&gt;"))
        assertEquals("&lt;script&gt;", clean("&#60;script&#x3E;"))
        assertEquals("a &lt; b &amp; c &gt; d", clean("a < b & c > d"))
        assertEquals("caf&eacute; &amp;nope �", clean("caf&eacute; &nope &#0;")) // unknown names left to the browser
    }

    @Test fun structureIsRepaired() {
        assertEquals("<p>a</p>", clean("<div><p>a"))
        assertEquals("ab", clean("<span>a<custom-x>b</custom-x></span>"))
        assertEquals("<h2>T</h2>", clean("<h1>T</h1>"))
        assertEquals("<p>a</p><p>b</p>", clean("<p>a<p>b"))
        assertEquals("<ul><li>a</li><li>b</li></ul>", clean("<ul><li>a<li>b</ul>"))
        assertEquals("<em><strong>x</strong></em>y", clean("<em><strong>x</em>y</strong>"))
    }

    @Test fun unknownBlocksSeparateTheirText() {
        assertEquals("a<br>b", clean("<div>a</div><div>b</div>"))
        assertEquals("<p>a</p>b", clean("<p>a</p><div>b</div>"))
        assertEquals("a\n<br>b", clean("<div>a</div>\n<section><div>b</div></section>"))
        assertEquals("<em>a</em><br>b", clean("<div><em>a</em></div><div>b</div>"))
        assertEquals("a<br>b", clean("a<br><div>b</div>"))
        assertEquals("a<br><img src=\"https://harbor.example.com/x.jpg\">", clean("<div>a</div><div><img src=\"/x.jpg\"></div>"))
        assertEquals("ab", clean("<span>a</span><span>b</span>"))
    }

    @Test fun commentsCdataInstructionsAndDoctypeGo() {
        assertEquals("ab", clean("<!DOCTYPE html>a<!-- c -->b<?xml version=\"1.0\"?><![CDATA[d]]>"))
        assertEquals("a", clean("a<!-- never closed <p>b</p>"))
    }

    @Test fun unterminatedTagDropsTheRest() {
        assertEquals("<p>a</p>", clean("<p>a<img src=\"/x.jpg"))
        assertEquals("a", clean("a<b"))
    }

    @Test fun deepNestingIsCapped() {
        val html = "<blockquote>".repeat(10_000) + "x" + "</blockquote>".repeat(10_000)
        val out = clean(html)
        assertEquals(50, Regex("<blockquote>").findAll(out).count())
        assertEquals(50, Regex("</blockquote>").findAll(out).count())
        assertTrue(out.contains("x"))
    }

    @Test fun urlChecksAreCappedPerArticle() {
        assertEquals(2_000, Regex("<img src=").findAll(clean("<img src=\"/a.jpg\">".repeat(2_001))).count())
    }

    private fun timed(html: String, maxMs: Long) {
        val t = System.nanoTime()
        clean(html)
        val ms = (System.nanoTime() - t) / 1_000_000
        assertTrue("took $ms ms: ${html.take(12)}", ms < maxMs)
    }

    @Test fun linearOnHostileInput() {
        clean("<p>warm up <a href=\"/x\">x</a> &amp;</p>")
        val lts = "<".repeat(2_000_000)
        val scripts = "<script".repeat(300_000)
        val closedScripts = "<script>".repeat(250_000)
        val amps = "&a".repeat(1_000_000)
        val comments = "<!--".repeat(500_000)
        val quotes = "<a href=\"".repeat(200_000)
        val images = "<img src=x>".repeat(200_000)
        val badUrls = "<img src=\"h:\\x\">".repeat(150_000) // each throws in URI
        timed(lts, 1000)
        timed(scripts, 1000)
        timed(closedScripts, 1000)
        timed(amps, 1000)
        timed(comments, 1000)
        timed(quotes, 1000)
        timed(images, 1000)
        timed(badUrls, 1000)
    }

    @Test fun oneMegabyteArticleUnder300ms() {
        val chunk = "<p class=\"x\">Some <b>bold</b> text &amp; a <a href=\"/link?a=1&amp;b=2\">link</a>.</p>" +
            "<figure><img src=\"https://cdn.example.com/a.jpg\" alt=\"A\"><figcaption>c</figcaption></figure>" +
            "<script>var x = 1;</script><div><span>more</span></div>\n"
        val html = chunk.repeat(1_000_000 / chunk.length + 1)
        clean(chunk) // warm up
        timed(html, 300)
    }
}
