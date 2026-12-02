package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Test

class WebFramingTest {
    private fun h(vararg p: Pair<String, String>) = p.groupBy({ it.first }, { it.second })

    @Test fun noHeadersAllowed() = assertEquals("allowed", framingOf(emptyMap()))

    @Test fun xFrameOptionsRefuses() {
        assertEquals("refused", framingOf(h("X-Frame-Options" to "DENY")))
        assertEquals("refused", framingOf(h("x-frame-options" to "SAMEORIGIN")))
        assertEquals("refused", framingOf(h("X-Frame-Options" to "deny")))
    }

    @Test fun frameAncestorsDecides() {
        for (v in listOf("'none'", "'self'", "https://x.com")) {
            assertEquals(v, "refused", framingOf(h("Content-Security-Policy" to "default-src 'self'; frame-ancestors $v")))
        }
        assertEquals("allowed", framingOf(h("Content-Security-Policy" to "frame-ancestors *")))
        assertEquals("allowed", framingOf(h("Content-Security-Policy" to "FRAME-ANCESTORS http://127.0.0.1:8770")))
        assertEquals("allowed", framingOf(h("X-Frame-Options" to "DENY", "Content-Security-Policy" to "frame-ancestors *")))
    }

    @Test fun severalCspHeadersAnyExcludingRefuses() {
        assertEquals("refused", framingOf(h("Content-Security-Policy" to "frame-ancestors *", "content-security-policy" to "frame-ancestors 'none'")))
    }

    @Test fun cspWithoutFrameAncestorsAllowed() =
        assertEquals("allowed", framingOf(h("Content-Security-Policy" to "default-src 'self'")))

    private var t = 0L
    private val calls = ArrayList<String>()
    private fun framing(vararg replies: Any, fetch: ((String) -> HeadReply)? = null): WebFraming {
        val queue = ArrayDeque(replies.toList())
        return WebFraming({ url, _ ->
            calls += url
            fetch?.invoke(url) ?: when (val r = queue.removeFirst()) {
                is HeadReply -> r
                else -> throw java.io.IOException("down")
            }
        }, { t })
    }
    private fun ok(vararg p: Pair<String, String>) = HeadReply(200, h(*p))
    private fun redirect(to: String, code: Int = 301) = HeadReply(code, h("Location" to to))

    @Test fun followsRedirect() {
        val f = framing(redirect("/home"), ok("X-Frame-Options" to "DENY"))
        assertEquals("refused", f.framing("https://a.com/x"))
        assertEquals(listOf("https://a.com/x", "https://a.com/home"), calls)
    }

    @Test fun fourRedirectsUnknown() {
        val f = framing(redirect("/1"), redirect("/2"), redirect("/3"), redirect("/4"), ok())
        assertEquals("unknown", f.framing("https://a.com/"))
    }

    @Test fun threeRedirectsFollowed() {
        val f = framing(redirect("/1"), redirect("/2"), redirect("/3"), ok())
        assertEquals("allowed", f.framing("https://a.com/"))
    }

    @Test fun httpLocationUnknown() =
        assertEquals("unknown", framing(redirect("http://a.com/")).framing("https://a.com/"))

    @Test fun fetchThrowsUnknownNotCached() {
        val f = framing(Unit, ok())
        assertEquals("unknown", f.framing("https://a.com/"))
        assertEquals("allowed", f.framing("https://a.com/"))
        assertEquals(2, calls.size)
    }

    @Test fun errorStatusUnknownNotCached() {
        val f = framing(HeadReply(500, emptyMap()), ok())
        assertEquals("unknown", f.framing("https://a.com/"))
        assertEquals("allowed", f.framing("https://a.com/"))
    }

    @Test fun cachedThenExpires() {
        val f = framing(ok(), ok())
        assertEquals("allowed", f.framing("https://a.com/"))
        t = 599_999
        assertEquals("allowed", f.framing("https://a.com/"))
        assertEquals(1, calls.size)
        t = 600_000
        f.framing("https://a.com/")
        assertEquals(2, calls.size)
    }

    @Test fun freshSkipsCache() {
        val f = framing(ok(), ok())
        f.framing("https://a.com/")
        f.framing("https://a.com/", fresh = true)
        assertEquals(2, calls.size)
    }

    @Test fun budgetSpentBetweenRedirects() {
        val f = framing(fetch = { url ->
            if (url.endsWith("/")) { t = 4000; redirect("/next") } else ok()
        })
        assertEquals("unknown", f.framing("https://a.com/"))
        assertEquals(1, calls.size)
    }

    @Test fun fetchGetsRemainingBudget() {
        val given = ArrayList<Int>()
        val f = WebFraming({ url, ms -> given += ms; if (url.endsWith("/")) { t = 1000; redirect("/n") } else ok() }, { t })
        f.framing("https://a.com/")
        assertEquals(listOf(4000, 3000), given)
    }

    @Test fun redirectWithoutLocationUnknown() =
        assertEquals("unknown", framing(HeadReply(302, emptyMap())).framing("https://a.com/"))
}
