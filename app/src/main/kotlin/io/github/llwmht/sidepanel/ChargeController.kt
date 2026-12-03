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
        if (!enabled) write(sw, true)
    }

    @Synchronized fun onBattery(level: Int, plugged: Boolean) {
        lastLevel = level
        lastPlugged = plugged
        if (detecting != null || !enabled) return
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
        if (on) lastLevel?.let { onBattery(it, lastPlugged) } else write(sw, true)
    }

    /** False, with nothing saved, when the pair is not valid. */
    @Synchronized fun setThresholds(stop: Int, resume: Int): Boolean {
        if (!validThresholds(stop, resume)) return false
        store.put("stop", stop.toString())
        store.put("resume", resume.toString())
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
            switch?.let { if (exists(it)) write(it, true) }
            for (sw in KNOWN_CHARGE_SWITCHES.filter(::exists)) {
                detecting = "Testing ${sw.label}…"
                // Two rounds, the same shift both times: drift (the screen dimming, a load) rarely repeats.
                val shifts = (1..2).map {
                    write(sw, true)
                    sleep(SETTLE_MS)
                    val baseline = readings()
                    if (baseline.isEmpty()) return "No current reading on this device: the test cannot run"
                    write(sw, false)
                    sleep(SETTLE_MS)
                    val cut = readings()
                    write(sw, true)
                    cutShift(baseline, cut)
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

    fun state(): String = detecting ?: when {
        !enabled || switch == null -> "Limit off"
        rootError != null -> rootError!!
        switchMissing -> "Switch not found, find it again"
        last == false -> "Now: held (charger off)"
        else -> "Now: charging"
    }

    private fun write(sw: ChargeSwitch, on: Boolean) {
        if (!exists(sw)) return
        if (shell.run("echo '${if (on) sw.on else sw.off}' > '${sw.path}'") == null) rootError = rootWords()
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
        const val SETTLE_MS = 4_000L
        const val READINGS = 5
        const val READING_GAP_MS = 1_000L
        val SU_PATHS = listOf("/sbin/su", "/system/xbin/su", "/system/bin/su", "/su/bin/su")
    }
}
