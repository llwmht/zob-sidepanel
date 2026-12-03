package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class IcsTest {
    private val paris = TimeZone.getTimeZone("Europe/Paris")
    private val la = TimeZone.getTimeZone("America/Los_Angeles")

    @Suppress("DEPRECATION")
    private fun utc(y: Int, mo: Int, d: Int, h: Int, mi: Int = 0) = Date.UTC(y - 1900, mo - 1, d, h, mi, 0)

    private fun cal(vararg lines: String) =
        (listOf("BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:u1") + lines + listOf("END:VEVENT", "END:VCALENDAR"))
            .joinToString("\r\n")

    private fun one(vararg lines: String, device: TimeZone = paris) = parseIcs(cal(*lines), device).events.single()

    @Test fun unfoldsCrlfAndTabFolds() {
        val ev = parseIcs(resource("calendar/outlook.ics"), paris).events
        assertEquals("Quarterly review with the Durand team", ev[0].title)
        assertEquals("Budget call", one("DTSTART:20261203T090000Z", "SUMMARY:Budget\r\n\t call").title)
    }

    @Test fun unescapesText() {
        assertEquals("Lunch, then walk\nback", one("DTSTART:20261203T090000Z", "SUMMARY:Lunch\\, then walk\\nback").title)
        assertEquals("a;b\\c", one("DTSTART:20261203T090000Z", "SUMMARY:a\\;b\\\\c").title)
    }

    @Test fun notACalendar() {
        assertEquals("Not a calendar", assertThrows(IcsException::class.java) { parseIcs("<html>", paris) }.message)
    }

    @Test fun utcFloatingAndTzid() {
        assertEquals(utc(2026, 12, 3, 9), one("DTSTART:20261203T090000Z").start)
        assertEquals(utc(2026, 12, 3, 8), one("DTSTART:20261203T090000").start)
        assertEquals(utc(2026, 12, 3, 14), one("DTSTART;TZID=America/New_York:20261203T090000").start)
    }

    @Test fun windowsZoneMapped() {
        val e = one("DTSTART;TZID=Romance Standard Time:20261203T100000")
        assertEquals(utc(2026, 12, 3, 9), e.start)
        assertTrue(e.zoneKnown)
        assertEquals("Europe/Paris", windowsZone("Romance Standard Time"))
        assertEquals("America/New_York", windowsZone("Eastern Standard Time"))
        assertEquals("Europe/London", windowsZone("GMT Standard Time"))
        assertEquals("Europe/Berlin", windowsZone("W. Europe Standard Time"))
        assertNull(windowsZone("Mars Time"))
    }

    @Test fun gmtOffsetZones() {
        // iCloud writes TZIDs like GMT+0100: fixed offsets, not unknown zones.
        // A TZID with a colon comes quoted (RFC 5545).
        val cases = listOf("GMT-0400" to 13, "GMT+0100" to 8, "\"GMT+01:00\"" to 8, "GMT+1" to 8, "\"UTC+01:00\"" to 8, "UTC-0400" to 13)
        for ((id, h) in cases) {
            val f = parseIcs(cal("DTSTART;TZID=$id:20261203T090000"), paris)
            assertEquals(id, utc(2026, 12, 3, h), f.events.single().start)
            assertTrue(id, f.events.single().zoneKnown)
            assertTrue(id, f.unknownZones.isEmpty())
        }
        for (id in listOf("GMT+99x", "GMT+99", "\"UTC+05:75\"")) {
            val f = parseIcs(cal("DTSTART;TZID=$id:20261203T090000"), paris)
            assertFalse(id, f.events.single().zoneKnown)
            assertEquals(setOf(id.trim('"')), f.unknownZones)
        }
    }

    @Test fun unknownZoneFallsBack() {
        val vtz = listOf("BEGIN:VTIMEZONE", "TZID:Mars Time", "X-LIC-LOCATION:Europe/Lisbon", "END:VTIMEZONE")
        val withLoc = parseIcs((listOf("BEGIN:VCALENDAR") + vtz + listOf("BEGIN:VEVENT", "UID:u",
            "DTSTART;TZID=Mars Time:20261203T090000", "END:VEVENT", "END:VCALENDAR")).joinToString("\r\n"), paris).events.single()
        assertEquals("Europe/Lisbon", withLoc.zone.id)
        assertEquals(utc(2026, 12, 3, 9), withLoc.start)
        val without = one("DTSTART;TZID=Mars Time:20261203T090000")
        assertEquals(paris.id, without.zone.id)
        assertFalse(without.zoneKnown)
        assertEquals(utc(2026, 12, 3, 8), without.start)
    }

    @Test fun allDayIsLocalMidnight() {
        val lines = arrayOf("DTSTART;VALUE=DATE:20261205", "DTEND;VALUE=DATE:20261207")
        val p = one(*lines)
        assertTrue(p.allDay)
        assertEquals(2, p.days)
        assertEquals(utc(2026, 12, 4, 23), p.start)
        val l = one(*lines, device = la)
        assertEquals(utc(2026, 12, 5, 8), l.start)
        assertEquals(la.id, l.zone.id)
        assertEquals(1, one("DTSTART;VALUE=DATE:20261205").days)
    }

    @Test fun durationProperty() {
        assertEquals(5_400_000L, one("DTSTART:20261203T090000Z", "DURATION:PT1H30M").durationMs)
        assertEquals(86_400_000L, one("DTSTART:20261203T090000Z", "DURATION:P1D").durationMs)
        assertEquals(0L, one("DTSTART:20261203T090000Z").durationMs)
        assertEquals(3_600_000L, one("DTSTART:20261203T090000Z", "DTEND:20261203T100000Z").durationMs)
    }

    @Test fun rruleParsed() {
        val m = one("DTSTART:20261203T090000Z", "RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=6").rrule!!
        assertEquals(listOf(-1 to Calendar.FRIDAY), m.byDay)
        assertEquals(6, m.count)
        assertTrue(m.supported)
        val w = one("DTSTART:20261203T090000Z", "RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261231").rrule!!
        assertTrue(w.untilIsDate)
        assertEquals(listOf(0 to Calendar.TUESDAY, 0 to Calendar.THURSDAY), w.byDay)
        assertFalse(one("DTSTART:20261203T090000Z", "RRULE:FREQ=MONTHLY;BYSETPOS=1;BYDAY=MO").rrule!!.supported)
        assertFalse(one("DTSTART:20261203T090000Z", "RRULE:FREQ=HOURLY").rrule!!.supported)
    }

    @Test fun exdatesAndOverrides() {
        val text = listOf("BEGIN:VCALENDAR",
            "BEGIN:VEVENT", "UID:u1", "DTSTART:20261201T090000Z", "RRULE:FREQ=DAILY",
            "EXDATE:20261202T090000Z", "EXDATE:20261203T090000Z,20261204T090000Z", "SUMMARY:Master", "END:VEVENT",
            "BEGIN:VEVENT", "UID:u1", "DTSTART:20261205T130000Z", "RECURRENCE-ID:20261205T090000Z",
            "SUMMARY:Moved", "END:VEVENT",
            "BEGIN:VEVENT", "UID:u1", "DTSTART:20261206T090000Z", "RECURRENCE-ID:20261206T090000Z", "STATUS:CANCELLED", "END:VEVENT",
            "BEGIN:VEVENT", "UID:u2", "DTSTART:20261207T090000Z", "STATUS:CANCELLED", "END:VEVENT", "END:VCALENDAR").joinToString("\r\n")
        val ev = parseIcs(text, paris).events
        assertEquals(listOf("Master", "Moved"), ev.map { it.title })
        assertEquals(4, ev[0].exdates.size) // 3 EXDATEs + the cancelled override
        val o = ev[1]
        assertEquals(utc(2026, 12, 5, 13), o.start)
        assertEquals(utc(2026, 12, 5, 9), o.recurrenceId)
        assertTrue(utc(2026, 12, 6, 9) in ev[0].exdates)
    }

    @Test fun nestedComponentsAreIgnored() {
        val e = parseIcs(listOf("BEGIN:VCALENDAR", "BEGIN:VEVENT", "BEGIN:VALARM", "UID:alarm", "SUMMARY:Alarm", "DURATION:PT15M",
            "END:VALARM", "UID:real", "SUMMARY:Real", "DTSTART:20261203T090000Z", "END:VEVENT", "END:VCALENDAR").joinToString("\r\n"), paris).events.single()
        assertEquals("real", e.uid)
        assertEquals("Real", e.title)
        assertEquals(0L, e.durationMs)
    }

    @Test fun calendarSystemIndependentOfLocale() {
        val old = Locale.getDefault()
        try {
            Locale.setDefault(Locale.Builder().setLanguage("th").setRegion("TH").build())
            assertEquals(utc(2026, 12, 3, 9), one("DTSTART:20261203T090000Z").start)
            assertEquals(utc(2026, 12, 3, 14), one("DTSTART;TZID=America/New_York:20261203T090000").start)
        } finally { Locale.setDefault(old) }
    }

    @Test fun strictRruleAllowlist() {
        for (r in listOf("FREQ=WEEKLY;RSCALE=GREGORIAN", "FREQ=DAILY;COUNT=x", "FREQ=MONTHLY;BYMONTHDAY=1,zz", "FREQ=DAILY;UNTIL=soon", "FREQ=DAILY;INTERVAL=0x")) {
            assertFalse(r, one("DTSTART:20261203T090000Z", "RRULE:" + r).rrule!!.supported)
        }
    }

    @Test fun malformedDateTimeSkipsEvent() {
        assertTrue(parseIcs(cal("DTSTART:20261203T0900"), paris).events.isEmpty())
    }

    @Test fun overrideBeforeMasterStillExcludesInstance() {
        val text = listOf("BEGIN:VCALENDAR",
            "BEGIN:VEVENT", "UID:u1", "DTSTART:20261206T090000Z", "RECURRENCE-ID:20261206T090000Z", "STATUS:CANCELLED", "END:VEVENT",
            "BEGIN:VEVENT", "UID:u1", "DTSTART:20261201T090000Z", "RRULE:FREQ=DAILY", "END:VEVENT", "END:VCALENDAR").joinToString("\r\n")
        assertEquals(setOf(utc(2026, 12, 6, 9)), parseIcs(text, paris).events.single().exdates)
    }
}
