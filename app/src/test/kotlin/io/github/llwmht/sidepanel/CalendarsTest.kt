package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.TimeZone
import java.util.concurrent.Executor

class CalendarsTest {
    private val ics = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART:20300101T100000Z\r\nDTEND:20300101T110000Z\r\nSUMMARY:Hi\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"
    private val from = 1893456000000L - 86400_000L // 2029-12-31
    private val to = from + 3 * 86400_000L

    private var clock = 1_000_000L
    private val queue = ArrayDeque<Runnable>()
    private val calls = ArrayList<String>()
    private var next: () -> String = { ics }
    private val logs = ArrayList<String>()
    private val cal = Calendars({ u -> calls.add(u); next() }, { clock }, Executor { queue.add(it) }, { TimeZone.getTimeZone("UTC") }, { logs.add(it) })

    private fun run() { while (queue.isNotEmpty()) queue.removeFirst().run() }
    private fun ev(vararg f: String) = cal.events(f.toList(), from, to)
    private fun JSONArray.row(i: Int = 0): JSONObject = getJSONObject(i)

    @Test fun firstCallAnswersLoadingAndFetchesInBackground() {
        assertEquals(true, ev("https://a").row().getBoolean("loading"))
        assertEquals(0, calls.size)
        run()
        assertEquals(1, calls.size)
        val r = ev("https://a").row()
        assertEquals(clock, r.getLong("fetchedAt"))
        assertEquals("Hi", r.getJSONArray("events").getJSONObject(0).getString("title"))
    }

    @Test fun cachedFor15Minutes() {
        ev("https://a"); run()
        clock += 14 * 60_000L
        ev("https://a"); assertTrue(queue.isEmpty())
        clock += 60_000L
        val r = ev("https://a").row()
        assertEquals(1, queue.size)
        assertFalse(r.has("loading"))
        assertEquals(1, r.getJSONArray("events").length())
    }

    @Test fun failureKeepsLastEventsAndRetriesAfter2Min() {
        ev("https://a"); run()
        val first = clock
        clock += 15 * 60_000L
        next = { throw IcsException("Offline") }
        ev("https://a"); run()
        val r = ev("https://a").row()
        assertEquals("Offline", r.getString("error"))
        assertEquals(1, r.getJSONArray("events").length())
        assertEquals(first, r.getLong("fetchedAt"))
        clock += 60_000L
        ev("https://a"); assertTrue(queue.isEmpty())
        clock += 60_000L
        ev("https://a"); assertEquals(1, queue.size)
    }

    @Test fun firstFailureIsErrorWithoutEvents() {
        next = { throw IcsException("Link not found (404)") }
        ev("https://a"); run()
        val r = ev("https://a").row()
        assertEquals("Link not found (404)", r.getString("error"))
        assertFalse(r.has("events"))
    }

    @Test fun sameLinkTwiceOneFetch() {
        val rows = ev("https://x", "webcal://x", "https://x")
        run()
        assertEquals(3, rows.length())
        assertEquals(listOf("https://x"), calls)
    }

    @Test fun oneInFlightPerLink() {
        ev("https://a"); ev("https://a")
        assertEquals(1, queue.size)
    }

    @Test fun badSchemeRow() {
        val rows = ev("http://x", "https://a")
        assertEquals("Only https or webcal links", rows.row(0).getString("error"))
        assertTrue(rows.row(1).getBoolean("loading"))
    }

    @Test fun limits() {
        assertEquals("At most 4 calendars", assertThrows(IllegalArgumentException::class.java) { ev("https://1", "https://2", "https://3", "https://4", "https://5") }.message)
        assertEquals("Bad window", assertThrows(IllegalArgumentException::class.java) { cal.events(listOf("https://a"), from, from + 32 * 86400_000L) }.message)
        assertEquals("Bad window", assertThrows(IllegalArgumentException::class.java) { cal.events(listOf("https://a"), from, from) }.message)
    }

    @Test fun secretNeverLogged() {
        val url = "https://calendar.google.com/calendar/ical/abc%40group/private-SECRET/basic.ics"
        next = { throw IcsException("Offline") }
        ev(url); run()
        val text = ev(url).toString() + logs.joinToString()
        assertFalse(text.contains("SECRET") || text.contains("private-"))
        assertTrue(logs.single().contains("calendar.google.com"))
    }

    @Test fun unexpectedExceptionTextIsNotKept() {
        next = { throw IllegalStateException("boom https://a/private-SECRET") }
        ev("https://a"); run()
        assertEquals("Offline", ev("https://a").row().getString("error"))
        assertFalse(logs.joinToString().contains("SECRET"))
    }

    @Test fun outOfMemoryIsTooLargeAndRetried() {
        next = { throw OutOfMemoryError("Java heap space") }
        ev("https://a"); run()
        val r = ev("https://a").row()
        assertEquals("Too large", r.getString("error"))
        assertFalse(r.has("events"))
        clock += 2 * 60_000L
        ev("https://a"); assertEquals(1, queue.size)
    }

    @Test fun oldOneOffEventsPrunedRecurringKept() {
        clock = 1796256000000L // 2026-12-03
        next = { "BEGIN:VCALENDAR\r\n" +
            "BEGIN:VEVENT\r\nUID:r\r\nDTSTART:20190304T100000Z\r\nDTEND:20190304T110000Z\r\nRRULE:FREQ=WEEKLY\r\nSUMMARY:Weekly\r\nEND:VEVENT\r\n" +
            "BEGIN:VEVENT\r\nUID:o\r\nDTSTART:20190305T100000Z\r\nDTEND:20190305T110000Z\r\nSUMMARY:Once\r\nEND:VEVENT\r\n" +
            "END:VCALENDAR\r\n" }
        ev("https://a"); run()
        val week2019 = 1551657600000L // 2019-03-04
        val evs = cal.events(listOf("https://a"), week2019, week2019 + 7 * 86400_000L).row().getJSONArray("events")
        assertEquals(listOf("Weekly"), (0 until evs.length()).map { evs.getJSONObject(it).getString("title") })
    }

    @Test fun unsupportedRulesAndUnknownZonesLoggedOnce() {
        val url = "https://calendar.example.com/private-SECRET/basic.ics"
        next = { "BEGIN:VCALENDAR\r\n" +
            "BEGIN:VEVENT\r\nUID:1\r\nDTSTART:20300101T100000Z\r\nRRULE:FREQ=MONTHLY;BYSETPOS=-1;BYDAY=MO,TU\r\nSUMMARY:SECRET plan\r\nEND:VEVENT\r\n" +
            "BEGIN:VEVENT\r\nUID:2\r\nDTSTART;TZID=Mars/Olympus:20300102T100000\r\nSUMMARY:SECRET trip\r\nEND:VEVENT\r\n" +
            "END:VCALENDAR\r\n" }
        ev(url); run()
        assertEquals(listOf("calendar calendar.example.com: 1 rules not supported (BYSETPOS), 1 unknown zones (Mars/Olympus)"), logs)
    }

    @Test fun expandsCachedFeedForAnotherWindow() {
        ev("https://a"); run()
        val r = cal.events(listOf("https://a"), from + 86400_000L, to + 86400_000L).row()
        assertEquals(1, r.getJSONArray("events").length())
        assertEquals(1, calls.size)
    }

    @Test fun normalizeFeedUrl() {
        assertEquals("https://p01-caldav.icloud.com/published/2/x", normalizeFeedUrl(" webcal://p01-caldav.icloud.com/published/2/x "))
        assertEquals("HTTPS://A", normalizeFeedUrl("HTTPS://A"))
        assertThrows(IllegalArgumentException::class.java) { normalizeFeedUrl("ftp://a") }
    }
}
