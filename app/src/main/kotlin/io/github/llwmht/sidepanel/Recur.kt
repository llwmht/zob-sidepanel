package io.github.llwmht.sidepanel

import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone

data class Occurrence(val start: Long, val end: Long, val allDay: Boolean, val title: String, val location: String?)
data class Expanded(val events: List<Occurrence>, val skipped: Int)

private const val DAY_MS = 86_400_000L
private const val MAX_PERIODS = 5_000

/** Every occurrence overlapping [from, to), sorted by start then title, plus how many events may be missing. */
fun expand(feed: IcsFeed, from: Long, to: Long): Expanded {
    val overridden = feed.events.mapNotNullTo(HashSet()) { e -> e.recurrenceId?.let { e.uid to it } }
    val out = ArrayList<Occurrence>()
    var skipped = 0
    for (e in feed.events) {
        val before = out.size
        val clock = Clock(e.zone)
        val r = e.rrule
        val missing = if (r == null || !r.supported || e.recurrenceId != null) {
            // An override is a single event; an unsupported rule shows its first occurrence only.
            clock.occurrence(e, e.start).takeIf { it.overlaps(from, to) }?.let { out += it }
            // A DATE UNTIL keeps its whole local day.
            r != null && !r.supported && e.start < to &&
                (r.until == null || if (r.untilIsDate) clock.at(clock.day(r.until) + 1, 0) > from else r.until >= from)
        } else !clock.series(e, r, from, to, overridden, out)
        if (missing || !e.zoneKnown && out.size > before) skipped++
    }
    out.sortWith(compareBy({ it.start }, { it.title }))
    return Expanded(out, skipped)
}

private fun Occurrence.overlaps(from: Long, to: Long) = start < to && (end > from || start >= from)

/** Date arithmetic on UTC epoch days; wall times resolved in [zone] so they hold across DST. */
private class Clock(val zone: TimeZone) {
    private val utc = GregorianCalendar(TimeZone.getTimeZone("UTC"))
    private val local = GregorianCalendar(zone)

    fun day(t: Long) = (t + zone.getOffset(t)).floorDiv(DAY_MS)

    fun get(day: Long, field: Int): Int { utc.timeInMillis = day * DAY_MS; return utc[field] }

    fun monthLen(day: Long): Int { utc.timeInMillis = day * DAY_MS; return utc.getActualMaximum(Calendar.DAY_OF_MONTH) }

    /** Lenient: month 12 is January of the next year. */
    fun dayOf(y: Int, m: Int, d: Int): Long { utc.clear(); utc.set(y, m, d); return utc.timeInMillis / DAY_MS }

    fun month(y: Int, m: Int) = dayOf(y, m, 1)..dayOf(y, m + 1, 1) - 1

    // Built like parseTime (clear, then fields) so EXDATE and RECURRENCE-ID instants match exactly.
    fun at(day: Long, tod: Long): Long {
        utc.timeInMillis = day * DAY_MS
        local.clear()
        local.set(utc[Calendar.YEAR], utc[Calendar.MONTH], utc[Calendar.DAY_OF_MONTH],
            (tod / 3_600_000).toInt(), (tod / 60_000 % 60).toInt(), (tod / 1000 % 60).toInt())
        local.set(Calendar.MILLISECOND, (tod % 1000).toInt())
        return local.timeInMillis
    }

    fun occurrence(e: IcsEvent, t: Long) = Occurrence(t,
        if (e.allDay) at(day(t) + e.days, 0) else t + e.durationMs, e.allDay, e.title, e.location)

    /** Adds the rule's occurrences to [out]; false when the period cap was hit. */
    fun series(e: IcsEvent, r: Rrule, from: Long, to: Long, overridden: Set<Pair<String, Long>>, out: MutableList<Occurrence>): Boolean {
        val startDay = day(e.start)
        val tod = e.start + zone.getOffset(e.start) - startDay * DAY_MS
        val y0 = get(startDay, Calendar.YEAR)
        val m0 = get(startDay, Calendar.MONTH)
        val dom0 = get(startDay, Calendar.DAY_OF_MONTH)
        val dow0 = get(startDay, Calendar.DAY_OF_WEEK)
        val weekStart = startDay - (dow0 - r.wkst).mod(7)
        val untilDay = if (r.untilIsDate) r.until?.let(::day) else null // a DATE UNTIL keeps its whole day
        val toDay = day(to)
        var k = 0L
        if (r.count == null) { // nothing to count from DTSTART: jump whole intervals to just before the window
            val need = day(from) - (if (e.allDay) e.days.toLong() else e.durationMs / DAY_MS + 1) - 1
            val units = when (r.freq) {
                "DAILY" -> need - startDay
                "WEEKLY" -> (need - weekStart).floorDiv(7L)
                "MONTHLY" -> (get(need, Calendar.YEAR) - y0) * 12L + get(need, Calendar.MONTH) - m0
                else -> (get(need, Calendar.YEAR) - y0).toLong()
            }
            k = (units.floorDiv(r.interval.toLong()) - 1).coerceAtLeast(0)
        }

        fun pick(scope: LongRange): List<Long> {
            var days = scope.filter { r.byMonth.isEmpty() || get(it, Calendar.MONTH) + 1 in r.byMonth }
            if (r.byMonthDay.isNotEmpty()) days = days.filter { d ->
                val dom = get(d, Calendar.DAY_OF_MONTH)
                r.byMonthDay.any { it == dom || it == dom - monthLen(d) - 1 }
            }
            if (r.byDay.isNotEmpty()) days = r.byDay.flatMap { (ord, wd) ->
                val same = days.filter { get(it, Calendar.DAY_OF_WEEK) == wd }
                when {
                    ord == 0 || r.freq == "DAILY" || r.freq == "WEEKLY" -> same
                    ord > 0 -> listOfNotNull(same.getOrNull(ord - 1))
                    else -> listOfNotNull(same.getOrNull(same.size + ord))
                }
            }
            if (r.byMonthDay.isEmpty() && r.byDay.isEmpty()) days = days.filter { d ->
                when (r.freq) {
                    "DAILY" -> true
                    "WEEKLY" -> get(d, Calendar.DAY_OF_WEEK) == dow0
                    "MONTHLY" -> get(d, Calendar.DAY_OF_MONTH) == dom0
                    else -> get(d, Calendar.DAY_OF_MONTH) == dom0 && (r.byMonth.isNotEmpty() || get(d, Calendar.MONTH) == m0)
                }
            }
            return days
        }

        fun emit(t: Long) {
            if (t !in e.exdates && (e.uid to t) !in overridden) occurrence(e, t).takeIf { it.overlaps(from, to) }?.let { out += it }
        }
        // RFC 5545 3.8.5.3: DTSTART always counts as the first occurrence, even when it does not fit the rule.
        if (e.start >= to) return true
        emit(e.start)
        var n = 1
        repeat(MAX_PERIODS) { i ->
            val step = ((k + i) * r.interval).toInt()
            val scopes = when (r.freq) {
                "DAILY" -> listOf(startDay + step..startDay + step)
                "WEEKLY" -> listOf(weekStart + 7L * step..weekStart + 7L * step + 6)
                "MONTHLY" -> listOf(month(y0, m0 + step))
                else -> if (r.byMonth.isEmpty()) listOf(dayOf(y0 + step, 0, 1)..dayOf(y0 + step + 1, 0, 1) - 1)
                else r.byMonth.sorted().map { month(y0 + step, it - 1) }
            }
            if (scopes.first().first > toDay) return true
            for (d in scopes.flatMap(::pick).distinct().sorted()) {
                val t = at(d, tod)
                if (t <= e.start) continue
                if (if (untilDay != null) d > untilDay else r.until != null && t > r.until) return true
                if (r.count != null && ++n > r.count) return true
                if (t >= to) return true
                emit(t)
            }
        }
        return false
    }
}
