package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.Date
import java.util.GregorianCalendar
import java.util.Locale
import java.util.TimeZone

class RecurTest {
    private val paris = TimeZone.getTimeZone("Europe/Paris")

    @Suppress("DEPRECATION")
    private fun utc(y: Int, mo: Int, d: Int, h: Int, mi: Int = 0) = Date.UTC(y - 1900, mo - 1, d, h, mi, 0)

    private fun at(y: Int, mo: Int, d: Int, h: Int = 0, mi: Int = 0): Long =
        GregorianCalendar(paris).apply { clear(); set(y, mo - 1, d, h, mi, 0) }.timeInMillis

    private fun local(t: Long): String {
        val c = GregorianCalendar(paris).apply { timeInMillis = t }
        return String.format(Locale.ROOT, "%04d-%02d-%02d %02d:%02d", c[Calendar.YEAR], c[Calendar.MONTH] + 1,
            c[Calendar.DAY_OF_MONTH], c[Calendar.HOUR_OF_DAY], c[Calendar.MINUTE])
    }

    private fun vevent(vararg lines: String) = listOf("BEGIN:VEVENT", "UID:u1", "SUMMARY:E") + lines + "END:VEVENT"

    private fun feed(vararg events: List<String>) =
        parseIcs((listOf("BEGIN:VCALENDAR") + events.flatMap { it } + "END:VCALENDAR").joinToString("\r\n"), paris)

    private fun run(from: Long, to: Long, vararg lines: String) = expand(feed(vevent(*lines)), from, to)

    private fun starts(x: Expanded) = x.events.map { local(it.start) }

    @Test fun weeklyKeepsWallTimeAcrossDst() {
        val x = run(at(2026, 10, 19), at(2026, 11, 9), "DTSTART;TZID=Europe/Paris:20261020T093000",
            "DTEND;TZID=Europe/Paris:20261020T103000", "RRULE:FREQ=WEEKLY;BYDAY=TU")
        assertEquals(listOf(utc(2026, 10, 20, 7, 30), utc(2026, 10, 27, 8, 30), utc(2026, 11, 3, 8, 30)), x.events.map { it.start })
        assertTrue(x.events.all { it.end - it.start == 3_600_000L && !it.allDay && it.title == "E" })
        assertEquals(0, x.skipped)
    }

    @Test fun monthlyLastFridayAndSecondMonday() {
        assertEquals(listOf("2026-01-30 10:00", "2026-02-27 10:00", "2026-03-27 10:00"),
            starts(run(at(2026, 1, 1), at(2026, 4, 1), "DTSTART:20260130T100000", "RRULE:FREQ=MONTHLY;BYDAY=-1FR")))
        assertEquals(listOf("2026-01-12 10:00", "2026-02-09 10:00", "2026-03-09 10:00"),
            starts(run(at(2026, 1, 1), at(2026, 4, 1), "DTSTART:20260112T100000", "RRULE:FREQ=MONTHLY;BYDAY=2MO")))
    }

    @Test fun monthlyNegativeMonthDay() {
        assertEquals(listOf("2026-01-31 10:00", "2026-02-28 10:00", "2026-03-31 10:00"),
            starts(run(at(2026, 1, 1), at(2026, 4, 1), "DTSTART:20260131T100000", "RRULE:FREQ=MONTHLY;BYMONTHDAY=-1")))
    }

    @Test fun yearlyByMonth() {
        val x = run(at(2024, 1, 1), at(2027, 1, 1), "DTSTART;VALUE=DATE:20241225", "RRULE:FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=25")
        assertEquals(listOf("2024-12-25 00:00", "2025-12-25 00:00", "2026-12-25 00:00"), starts(x))
        assertTrue(x.events.all { it.allDay })
        assertEquals(at(2026, 12, 26), x.events.last().end)
    }

    @Test fun countAndUntil() {
        assertEquals(3, run(at(2020, 1, 1), at(2030, 1, 1), "DTSTART:20261201T090000", "RRULE:FREQ=DAILY;COUNT=3").events.size)
        val date = run(at(2026, 11, 1), at(2027, 1, 1), "DTSTART;TZID=Europe/Paris:20261201T090000", "RRULE:FREQ=DAILY;UNTIL=20261210")
        assertEquals(10, date.events.size)
        assertEquals("2026-12-10 09:00", local(date.events.last().start))
        val time = run(at(2026, 11, 1), at(2027, 1, 1), "DTSTART;TZID=Europe/Paris:20261201T233000",
            "RRULE:FREQ=DAILY;UNTIL=20261210T222959Z")
        assertEquals("2026-12-09 23:30", local(time.events.last().start))
    }

    @Test fun dtstartAlwaysFirst() {
        // 2 Nov 2026 is a Monday: it is shown and counts as one of the three.
        assertEquals(listOf("2026-11-02 10:00", "2026-11-03 10:00", "2026-11-10 10:00"),
            starts(run(at(2026, 11, 1), at(2027, 1, 1), "DTSTART:20261102T100000", "RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=3")))
    }

    @Test fun intervalTwoWeeks() {
        assertEquals(listOf("2026-11-02 08:00", "2026-11-16 08:00", "2026-11-30 08:00", "2026-12-14 08:00", "2026-12-28 08:00"),
            starts(run(at(2026, 11, 1), at(2027, 1, 1), "DTSTART:20261102T080000", "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;WKST=MO")))
        // RFC 5545 3.8.5.3: only WKST differs between the two.
        val ny = TimeZone.getTimeZone("America/New_York")
        fun aug(wkst: String) = run(at(1997, 8, 1), at(1997, 10, 1), "DTSTART;TZID=America/New_York:19970805T090000",
            "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=$wkst")
            .events.map { GregorianCalendar(ny).apply { timeInMillis = it.start }[Calendar.DAY_OF_MONTH] }
        assertEquals(listOf(5, 10, 19, 24), aug("MO"))
        assertEquals(listOf(5, 17, 19, 31), aug("SU"))
    }

    @Test fun exdateRemovesOccurrence() {
        val x = run(at(2026, 10, 19), at(2026, 12, 1), "DTSTART;TZID=Europe/Paris:20261020T093000",
            "RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=3", "EXDATE;TZID=Europe/Paris:20261027T093000")
        // The excluded Tuesday still uses up one of the three.
        assertEquals(listOf("2026-10-20 09:30", "2026-11-03 09:30"), starts(x))
    }

    @Test fun overrideMovesOccurrence() {
        val master = vevent("DTSTART;TZID=Europe/Paris:20261020T093000", "DTEND;TZID=Europe/Paris:20261020T103000",
            "RRULE:FREQ=WEEKLY;BYDAY=TU")
        val moved = listOf("BEGIN:VEVENT", "UID:u1", "SUMMARY:Moved", "RECURRENCE-ID;TZID=Europe/Paris:20261103T093000",
            "DTSTART;TZID=Europe/Paris:20261104T140000", "DTEND;TZID=Europe/Paris:20261104T150000", "END:VEVENT")
        val x = expand(feed(master, moved), at(2026, 10, 19), at(2026, 11, 9))
        assertEquals(listOf("2026-10-20 09:30", "2026-10-27 09:30", "2026-11-04 14:00"), starts(x))
        assertEquals("Moved", x.events.last().title)
        assertEquals(at(2026, 11, 4, 15), x.events.last().end)
    }

    @Test fun allDayMultiDayAcrossDst() {
        val e = run(at(2026, 10, 1), at(2026, 11, 1), "DTSTART;VALUE=DATE:20261024", "DTEND;VALUE=DATE:20261026").events.single()
        assertEquals(at(2026, 10, 24), e.start)
        assertEquals(at(2026, 10, 26), e.end)
        assertTrue(e.allDay)
    }

    @Test fun overlapNotStartInWindow() {
        val x = run(at(2026, 12, 1), at(2026, 12, 8), "DTSTART;VALUE=DATE:20261130", "DTEND;VALUE=DATE:20261203")
        assertEquals(listOf(at(2026, 11, 30)), x.events.map { it.start })
        assertEquals(0, run(at(2026, 12, 1), at(2026, 12, 8), "DTSTART:20261130T090000", "DTEND:20261201T000000").events.size)
    }

    @Test fun unsupportedCountsOnce() {
        val open = run(at(2026, 12, 1), at(2026, 12, 8), "DTSTART:20190107T100000", "RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=1")
        assertEquals(0, open.events.size)
        assertEquals(1, open.skipped)
        val ended = run(at(2026, 12, 1), at(2026, 12, 8), "DTSTART:20190107T100000",
            "RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=1;UNTIL=20200101T000000Z")
        assertEquals(0, ended.skipped)
        // A DATE UNTIL keeps its whole day: a window from noon that day is still touched.
        val sameDay = run(at(2026, 12, 1, 12), at(2026, 12, 8), "DTSTART:20190107T100000",
            "RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=1;UNTIL=20261201")
        assertEquals(1, sameDay.skipped)
        // An unknown zone that is also unsupported still counts once; its first occurrence shows.
        val both = run(at(2026, 12, 1), at(2026, 12, 8), "DTSTART;TZID=Mars Time:20261202T100000", "RRULE:FREQ=HOURLY")
        assertEquals(1, both.events.size)
        assertEquals(1, both.skipped)
    }

    @Test(timeout = 2000) fun expansionStopsAtTo() {
        val x = run(at(2026, 12, 1), at(2026, 12, 22), "DTSTART:20000101T090000", "RRULE:FREQ=DAILY")
        assertEquals(21, x.events.size)
        assertEquals("2026-12-01 09:00", local(x.events.first().start))
        assertEquals(0, x.skipped)
    }

    // The jump ahead (no COUNT): a series from 2024 lands on its own weeks and months in a 2026 window.
    @Test fun jumpAheadKeepsBiweeklyParity() {
        // 2024-01-01 to 2026-11-30 is 152 weeks: 30 Nov is on, so 14 and 28 Dec.
        assertEquals(listOf("2026-12-14 10:00", "2026-12-28 10:00"),
            starts(run(at(2026, 12, 1), at(2027, 1, 1), "DTSTART:20240101T100000", "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO")))
    }

    @Test fun jumpAheadMonthlyLastFriday() {
        assertEquals(listOf("2026-12-25 10:00", "2027-01-29 10:00"),
            starts(run(at(2026, 12, 1), at(2027, 2, 1), "DTSTART:20240126T100000", "RRULE:FREQ=MONTHLY;BYDAY=-1FR")))
    }

    @Test fun countedSeriesStartingBeforeTheWindow() {
        assertEquals(listOf("2026-12-01 10:00", "2026-12-02 10:00"),
            starts(run(at(2026, 12, 1), at(2026, 12, 10), "DTSTART:20261128T100000", "RRULE:FREQ=DAILY;COUNT=5")))
    }
}
