package io.github.llwmht.sidepanel

import java.io.File

/**
 * Holds the battery between Resume and Stop by writing a charger switch as root (spec
 * docs/superpowers/specs/2026-12-03-m8-charge-limit-design.md). The app calls [onBattery] on every battery broadcast
 * and [tick] every minute, both off the UI thread; [detect] blocks for seconds and runs on a background thread too.
 * Only paths from [KNOWN_CHARGE_SWITCHES] are ever written.
 */
class ChargeController(
    private val shell: Shell,
    private val store: KeyValue,
    private val apiCurrent: () -> Long?,
    private val sleep: (Long) -> Unit,
    private val suExists: () -> Boolean = { SU_PATHS.any { File(it).exists() } },
) {
    val enabled get() = store.get("enabled") == "1"
    val stop get() = store.get("stop")?.toIntOrNull() ?: 60
    val resume get() = store.get("resume")?.toIntOrNull() ?: 55
    val switch get() = store.get("switch")?.let { p -> KNOWN_CHARGE_SWITCHES.firstOrNull { it.path == p } }
    private val last get() = when (store.get("last")) { "on" -> true; "off" -> false; else -> null }

    @Volatile private var detecting: String? = null
    @Volatile private var rootError: String? = null
    @Volatile private var switchMissing = false
    private var lastLevel: Int? = null
    private var lastPlugged = false

    /** At app start: a limit turned off must not leave the charger off from an earlier run. */
    @Synchronized fun onStart() {
        val sw = switch ?: return
        if (!enabled) restore(sw)
    }

    @Synchronized fun onBattery(level: Int, plugged: Boolean) {
        lastLevel = level
        lastPlugged = plugged
        if (detecting != null) return
        retryRestores()
        if (!enabled) return
        val sw = switch ?: return
        // Written on every call, not only on a change: some drivers turn charging back on at replug.
        val on = chargeDecision(level, stop, resume, last)
        store.put("last", if (on) "on" else "off")
        write(sw, on)
    }

    /** Every minute: the driver may turn charging back on with no broadcast. */
    @Synchronized fun tick() {
        val level = lastLevel ?: return
        if (lastPlugged) onBattery(level, true)
    }

    @Synchronized fun setEnabled(on: Boolean) {
        store.put("enabled", if (on) "1" else null)
        val sw = switch ?: return
        if (on) lastLevel?.let { onBattery(it, lastPlugged) } else restore(sw)
    }

    /** False, with nothing saved, when the pair is not valid. */
    @Synchronized fun setThresholds(stop: Int, resume: Int): Boolean {
        if (!validThresholds(stop, resume)) return false
        store.put("stop", stop.toString())
        store.put("resume", resume.toString())
        // Decide afresh: a held charger resumes when Stop was raised above the level.
        store.put("last", null)
        if (enabled) lastLevel?.let { onBattery(it, lastPlugged) }
        return true
    }

    /** Finds the switch that really stops charging; returns "Found: <label>" or the reason it could not. */
    fun detect(level: Int, plugged: Boolean): String {
        if (!plugged) return "Plug in the charger to test"
        if (level > 95) return "Charge the battery below 95 % to test"
        if (shell.run("id")?.contains("uid=0") != true) return rootWords()
        detecting = "Testing…"
        try {
            // Start from a charging battery: the limiter may be holding the charger off.
            switch?.let { if (exists(it)) restore(it) }
            for (sw in KNOWN_CHARGE_SWITCHES.filter(::exists)) {
                detecting = "Testing ${sw.label}…"
                // Two rounds in opposite order (on then off, off then on), the same shift both times: a switch
                // shifts the current the same way both times, a drift (load settling, charge tapering) does not.
                val shifts = listOf(true, false).map { onFirst ->
                    val firstReadings = phase(sw, onFirst)
                    val secondReadings = firstReadings?.let { phase(sw, !onFirst) }
                    restore(sw)
                    if (firstReadings == null || secondReadings == null) return "No current reading on this device: the test cannot run"
                    if (onFirst) cutShift(firstReadings, secondReadings) else cutShift(secondReadings, firstReadings)
                }
                if (shifts[0] != 0 && shifts[0] == shifts[1]) {
                    synchronized(this) {
                        store.put("switch", sw.path)
                        store.put("last", "on")
                        switchMissing = false
                    }
                    return "Found: ${sw.label}"
                }
            }
            return "No known switch works on this device"
        } finally {
            detecting = null
        }
    }

    fun state(): String = detecting ?: rootError ?: when {
        !enabled || switch == null -> "Limit off"
        switchMissing -> "Switch not found, find it again"
        last == false -> "Now: held (charger off)"
        else -> "Now: charging"
    }

    /** Sets [sw] and waits, then reads the current; null when there is no reading at all. */
    private fun phase(sw: ChargeSwitch, on: Boolean): List<Long>? {
        write(sw, on)
        sleep(SETTLE_MS)
        return readings().ifEmpty { null }
    }

    /** False only when root failed; a missing file is nothing to write. */
    private fun write(sw: ChargeSwitch, on: Boolean): Boolean {
        if (!exists(sw)) return rootError == null
        if (shell.run("echo '${if (on) sw.on else sw.off}' > '${sw.path}'") == null) {
            rootError = rootWords()
            return false
        }
        return true
    }

    /** Turns charging back on, and keeps trying at each battery broadcast if root fails now. */
    private fun restore(sw: ChargeSwitch) {
        val pending = restores()
        if (write(sw, true)) pending -= sw.path else pending += sw.path
        saveRestores(pending)
    }

    private fun restores(): MutableSet<String> = store.get("restore")?.split('|')?.toMutableSet() ?: mutableSetOf()

    private fun saveRestores(paths: Set<String>) = store.put("restore", paths.joinToString("|").ifEmpty { null })

    private fun retryRestores() {
        // The limiter's own switch gets its decision written next instead.
        val limiter = if (enabled) switch?.path else null
        for (path in restores()) {
            if (path != limiter) KNOWN_CHARGE_SWITCHES.firstOrNull { it.path == path }?.let(::restore)
        }
        if (limiter != null) saveRestores(restores() - limiter)
    }

    private fun exists(sw: ChargeSwitch): Boolean {
        val answer = shell.run("test -e '${sw.path}' && echo y")
        if (answer == null) {
            rootError = rootWords()
            return false
        }
        rootError = null
        val found = answer == "y"
        if (sw == switch) switchMissing = !found
        return found
    }

    private fun readings(): List<Long> = (1..READINGS).mapNotNull {
        val value = shell.run("cat $CURRENT_NOW")?.toLongOrNull() ?: apiCurrent()
        sleep(READING_GAP_MS)
        value
    }

    private fun rootWords() = if (suExists()) "Root access was refused" else "Root not available"

    private companion object {
        const val CURRENT_NOW = "/sys/class/power_supply/battery/current_now"
        // Measured on the K1: after the button press the screen load takes 3-4 s to fade from the current.
        const val SETTLE_MS = 6_000L
        const val READINGS = 5
        const val READING_GAP_MS = 1_000L
        val SU_PATHS = listOf("/sbin/su", "/system/xbin/su", "/system/bin/su", "/su/bin/su")
    }
}
