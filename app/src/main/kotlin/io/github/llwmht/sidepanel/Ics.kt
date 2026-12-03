package io.github.llwmht.sidepanel

import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone

class IcsException(message: String) : Exception(message)

data class Rrule(
    val freq: String, val interval: Int, val count: Int?, val until: Long?, val untilIsDate: Boolean,
    val byDay: List<Pair<Int, Int>>, // (ordinal, Calendar.MONDAY..SUNDAY); ordinal 0 = every
    val byMonthDay: List<Int>, val byMonth: List<Int>, val wkst: Int,
    val unsupported: Set<String>, // the keys that made the rule unsupported (never read as infinite)
) {
    val supported get() = unsupported.isEmpty()
}

data class IcsEvent(
    val uid: String, val title: String, val location: String?,
    val start: Long, val zone: TimeZone, val allDay: Boolean,
    val durationMs: Long, // timed events
    val days: Int, // all-day events, >= 1
    val rrule: Rrule?, val exdates: Set<Long>, val recurrenceId: Long?, val zoneKnown: Boolean,
)

data class IcsFeed(val events: List<IcsEvent>, val unknownZones: Set<String> = emptySet())

/** Without the one-off events that ended before [t]: they can never enter a window again. */
fun IcsFeed.pruned(t: Long) = copy(events = events.filter {
    it.rrule != null || it.recurrenceId != null || it.start + (if (it.allDay) it.days * DAY_MS else it.durationMs) >= t
})

private class Prop(val name: String, val params: Map<String, String>, val value: String)

private const val DAY_MS = 86_400_000L
private val KNOWN_IDS = TimeZone.getAvailableIDs().toSet()
private val DAYS = mapOf("MO" to Calendar.MONDAY, "TU" to Calendar.TUESDAY, "WE" to Calendar.WEDNESDAY,
    "TH" to Calendar.THURSDAY, "FR" to Calendar.FRIDAY, "SA" to Calendar.SATURDAY, "SU" to Calendar.SUNDAY)
// The only properties an event keeps: a feed's DESCRIPTION, ATTENDEE... lines can be most of its size.
private val EVENT_PROPS = setOf("DTSTART", "DTEND", "DURATION", "SUMMARY", "LOCATION", "UID", "RRULE", "EXDATE", "RECURRENCE-ID", "STATUS")
private val RRULE_KEYS = setOf("FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH", "WKST")

fun parseIcs(text: String, device: TimeZone): IcsFeed {
    if (!text.trimStart('﻿', ' ', '\r', '\n', '\t').startsWith("BEGIN:VCALENDAR", ignoreCase = true)) {
        throw IcsException("Not a calendar")
    }
    val vtzLocations = HashMap<String, String>() // TZID -> X-LIC-LOCATION
    val raw = ArrayList<List<Prop>>()
    var event: MutableList<Prop>? = null
    var tzid: String? = null
    var inTz = false
    var nested = 0 // depth of components (VALARM...) inside the current VEVENT
    for (p in unfold(text).asSequence().mapNotNull(::parseLine)) {
        when {
            p.name == "BEGIN" && p.value.equals("VEVENT", true) -> { event = ArrayList(); nested = 0 }
            p.name == "END" && p.value.equals("VEVENT", true) -> { event?.let { raw += it }; event = null }
            p.name == "BEGIN" && p.value.equals("VTIMEZONE", true) -> { inTz = true; tzid = null }
            p.name == "END" && p.value.equals("VTIMEZONE", true) -> inTz = false
            event != null && p.name == "BEGIN" -> nested++
            event != null && p.name == "END" && nested > 0 -> nested--
            event != null && nested > 0 -> {}
            event != null -> if (p.name in EVENT_PROPS) event.add(p)
            inTz && p.name == "TZID" -> tzid = p.value
            inTz && p.name == "X-LIC-LOCATION" -> tzid?.let { vtzLocations[it] = p.value }
        }
    }

    val unknownZones = LinkedHashSet<String>()
    fun resolve(id: String?): Pair<TimeZone, Boolean> {
        if (id == null) return device to true
        val olson = id.takeIf { it in KNOWN_IDS } ?: windowsZone(id) ?: vtzLocations[id]?.takeIf { it in KNOWN_IDS }
        val zone = olson?.let(TimeZone::getTimeZone) ?: offsetZone(id)
        if (zone == null) unknownZones += id
        return if (zone != null) zone to true else device to false
    }

    class Built(val ev: IcsEvent, val cancelled: Boolean)
    val built = raw.mapNotNull { props ->
        val dtStart = props.firstOrNull { it.name == "DTSTART" } ?: return@mapNotNull null
        val (zone, known) = resolve(dtStart.params["TZID"])
        val allDay = dtStart.params["VALUE"].equals("DATE", true) || dtStart.value.length == 8
        val evZone = if (allDay) device else zone
        // All-day dates are anchored in the device zone; a trailing Z or a TZID on a date makes no sense.
        fun instant(p: Prop, value: String = p.value): Long? =
            if (allDay || value.length == 8) parseTime(value, device) else parseTime(value, resolve(p.params["TZID"]).first)
        val start = instant(dtStart) ?: return@mapNotNull null
        val dtEnd = props.firstOrNull { it.name == "DTEND" }?.let { instant(it) }
        val dur = props.firstOrNull { it.name == "DURATION" }?.let { parseDuration(it.value) }
        val spanMs = dtEnd?.minus(start) ?: dur
        val days = if (!allDay) 1 else {
            val e = props.firstOrNull { it.name == "DTEND" }?.value
            val s = dtStart.value
            when {
                e != null && e.length == 8 -> ((utcDay(e) - utcDay(s)) / DAY_MS).toInt()
                dur != null -> (dur / DAY_MS).toInt()
                else -> 1
            }.coerceAtLeast(1)
        }
        fun text(n: String) = props.firstOrNull { it.name == n }?.value?.let(::unescape)
        val exdates = props.filter { it.name == "EXDATE" }
            .flatMap { p -> p.value.split(',').mapNotNull { v -> if (allDay) parseTime(v.trim(), device) else instant(p, v.trim()) } }
            .toSet()
        val uid = text("UID") ?: start.toString()
        val rrule = props.firstOrNull { it.name == "RRULE" }?.let { parseRrule(it.value, evZone) }
        Built(
            IcsEvent(uid, text("SUMMARY") ?: "", text("LOCATION")?.takeIf { it.isNotBlank() }, start, evZone, allDay,
                if (allDay) 1 else spanMs?.coerceAtLeast(0) ?: 0, days, rrule, exdates,
                props.firstOrNull { it.name == "RECURRENCE-ID" }?.let { instant(it) }, known),
            text("STATUS").equals("CANCELLED", true),
        )
    }
    val cancelledOverrides = built.filter { it.cancelled && it.ev.recurrenceId != null }
        .groupBy({ it.ev.uid }, { it.ev.recurrenceId!! })
    return IcsFeed(built.filter { !it.cancelled }.map {
        if (it.ev.recurrenceId == null) it.ev.copy(exdates = it.ev.exdates + cancelledOverrides[it.ev.uid].orEmpty()) else it.ev
    }, unknownZones)
}

private fun unfold(text: String): List<String> {
    val out = ArrayList<StringBuilder>()
    for (line in text.split("\r\n", "\n", "\r")) {
        if (line.isNotEmpty() && (line[0] == ' ' || line[0] == '\t') && out.isNotEmpty()) out.last().append(line, 1, line.length)
        else out.add(StringBuilder(line))
    }
    return out.map { it.toString() }
}

// Splits "NAME;P=V;P2=\"V:2\":value" at the first unquoted colon.
private fun parseLine(line: String): Prop? {
    var quoted = false
    var colon = -1
    for (i in line.indices) {
        val c = line[i]
        if (c == '"') quoted = !quoted
        else if (c == ':' && !quoted) { colon = i; break }
    }
    if (colon <= 0) return null
    val head = line.substring(0, colon)
    val parts = ArrayList<String>()
    var from = 0
    quoted = false
    for (i in head.indices) {
        if (head[i] == '"') quoted = !quoted
        else if (head[i] == ';' && !quoted) { parts += head.substring(from, i); from = i + 1 }
    }
    parts += head.substring(from)
    val params = HashMap<String, String>()
    for (p in parts.drop(1)) {
        val eq = p.indexOf('=')
        if (eq > 0) params[p.substring(0, eq).uppercase()] = p.substring(eq + 1).trim('"')
    }
    return Prop(parts[0].uppercase(), params, line.substring(colon + 1))
}

private fun unescape(s: String): String {
    if ('\\' !in s) return s
    val sb = StringBuilder()
    var i = 0
    while (i < s.length) {
        val c = s[i]
        if (c == '\\' && i + 1 < s.length) {
            val n = s[++i]
            sb.append(if (n == 'n' || n == 'N') '\n' else n)
        } else sb.append(c)
        i++
    }
    return sb.toString()
}

private val OFFSET_ID = Regex("""(?:GMT|UTC)([+-])(\d{1,2})(?::?(\d{2}))?""", RegexOption.IGNORE_CASE)

/** iCloud's "GMT+0100", "GMT-04:00", "UTC+1" as a fixed-offset zone; null when [id] is not one. */
private fun offsetZone(id: String): TimeZone? {
    val (sign, h, m) = OFFSET_ID.matchEntire(id.trim())?.destructured ?: return null
    val mm = m.ifEmpty { "00" }
    if (h.toInt() > 23 || mm.toInt() > 59) return null
    // The canonical custom ID reads the same on the JVM and on Android; "GMT" back means it was refused.
    return TimeZone.getTimeZone("GMT$sign${h.padStart(2, '0')}:$mm").takeIf { it.id != "GMT" }
}

/** "yyyyMMdd" (midnight in [zone]), "yyyyMMdd'T'HHmmss" (in [zone]) or the same with a trailing Z (UTC). */
private fun parseTime(v: String, zone: TimeZone): Long? {
    if (v.length < 8 || !v.take(8).all { it.isDigit() }) return null
    val utc = v.endsWith("Z", true)
    val c = GregorianCalendar(if (utc) TimeZone.getTimeZone("UTC") else zone)
    c.clear()
    val n = { a: Int, b: Int -> v.substring(a, b).toIntOrNull() }
    val time = v.length != 8
    if (time && !(v.length == 15 || v.length == 16 && utc) || time && v[8] != 'T') return null
    c.set(n(0, 4) ?: return null, (n(4, 6) ?: return null) - 1, n(6, 8) ?: return null,
        if (time) n(9, 11) ?: return null else 0, if (time) n(11, 13) ?: return null else 0, if (time) n(13, 15) ?: return null else 0)
    return c.timeInMillis
}

private fun utcDay(v: String): Long = parseTime(v.take(8), TimeZone.getTimeZone("UTC")) ?: 0L

private fun parseDuration(v: String): Long? {
    val m = Regex("([+-])?P(?:(\\d+)W)?(?:(\\d+)D)?(?:T(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+)S)?)?").matchEntire(v.trim().uppercase()) ?: return null
    val g = m.groupValues.drop(2).map { it.toLongOrNull() ?: 0L }
    val ms = ((g[0] * 7 + g[1]) * 24 + g[2]) * 3_600_000L + g[3] * 60_000L + g[4] * 1000L
    return if (m.groupValues[1] == "-") -ms else ms
}

private fun parseRrule(v: String, zone: TimeZone): Rrule {
    val kv = v.split(';').filter { it.isNotBlank() }.associate { p ->
        val eq = p.indexOf('=')
        (if (eq > 0) p.substring(0, eq).uppercase() else p.uppercase()) to (if (eq > 0) p.substring(eq + 1) else "")
    }
    // Allowlist: any other key, or a value that does not parse, makes the rule unsupported (never read as infinite).
    val bad = kv.keys.filterTo(LinkedHashSet()) { it !in RRULE_KEYS }
    val freq = kv["FREQ"]?.uppercase() ?: ""
    if (freq !in setOf("DAILY", "WEEKLY", "MONTHLY", "YEARLY")) bad += "FREQ"
    fun int(k: String): Int? = kv[k]?.let { x -> x.toIntOrNull().also { if (it == null) bad += k } }
    val interval = int("INTERVAL")?.coerceAtLeast(1) ?: 1
    val count = int("COUNT")
    val untilRaw = kv["UNTIL"]
    val until = untilRaw?.let { x -> parseTime(x, zone).also { if (it == null) bad += "UNTIL" } }
    val byDay = (kv["BYDAY"] ?: "").split(',').filter { it.isNotBlank() }.mapNotNull { t ->
        val day = DAYS[t.takeLast(2).uppercase()]
        val ord = t.dropLast(2).ifEmpty { "0" }.toIntOrNull()
        if (day == null || ord == null) { bad += "BYDAY"; null } else ord to day
    }
    fun ints(k: String) = (kv[k] ?: "").split(',').filter { it.isNotBlank() }.mapNotNull { x -> x.trim().toIntOrNull().also { if (it == null) bad += k } }
    val wkst = kv["WKST"]?.let { x -> DAYS[x.uppercase()].also { if (it == null) bad += "WKST" } } ?: Calendar.MONDAY
    return Rrule(freq, interval, count, until, untilRaw != null && untilRaw.length == 8,
        byDay, ints("BYMONTHDAY"), ints("BYMONTH"), wkst, bad)
}
