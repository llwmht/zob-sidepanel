package io.github.llwmht.sidepanel

import kotlin.math.abs

/** A file that switches the charger: writing [off] stops charging, [on] resumes it. */
data class ChargeSwitch(val label: String, val path: String, val on: String, val off: String)

/**
 * The charger switches the app knows. Detection tries them in this order; adding a device is adding a line here
 * (see device/README.md). Only switches with a plain on/off value, never percentage thresholds.
 */
val KNOWN_CHARGE_SWITCHES = listOf(
    ChargeSwitch("TI bq2419x (Shield K1)", "/sys/devices/platform/7000c400.i2c/i2c-1/1-006b/charging_state", "enabled", "disabled"),
    ChargeSwitch("Generic", "/sys/class/power_supply/battery/charging_enabled", "1", "0"),
    ChargeSwitch("Generic", "/sys/class/power_supply/battery/battery_charging_enabled", "1", "0"),
    ChargeSwitch("Qualcomm", "/sys/class/power_supply/battery/input_suspend", "0", "1"),
    ChargeSwitch("Samsung", "/sys/class/power_supply/battery/store_mode", "0", "1"),
    ChargeSwitch("Samsung", "/sys/class/power_supply/battery/batt_slate_mode", "0", "1"),
    ChargeSwitch("MediaTek", "/sys/class/power_supply/battery/charge_disable", "0", "1"),
    ChargeSwitch("Generic", "/sys/class/power_supply/ac/charging_enabled", "1", "0"),
)

/** A shift of the mean current smaller than this (raw µA or mA) is noise. */
const val NEAR_ZERO_CURRENT = 10L

/** True when the charger should be on: off from [stop] up, on from [resume] down, otherwise the [last] decision. */
fun chargeDecision(level: Int, stop: Int, resume: Int, last: Boolean?): Boolean = when {
    level >= stop -> false
    level <= resume -> true
    else -> last ?: true
}

fun validThresholds(stop: Int, resume: Int): Boolean = stop in 20..100 && resume in 20..100 && resume <= stop - 5

/**
 * How cutting a switch moved the battery current: 1 when every reading with the switch off is above every reading
 * with it on, -1 when below, 0 when they overlap (the switch did nothing). Kernels disagree on the sign and unit of
 * `current_now`, and on a weak charger the current barely moves off zero (measured on the K1 over USB), so neither a
 * sign change nor a direction can be required: only a clean shift.
 */
fun cutShift(baseline: List<Long>, cut: List<Long>): Int {
    if (baseline.isEmpty() || cut.isEmpty() || abs(cut.average() - baseline.average()) < NEAR_ZERO_CURRENT) return 0
    return when {
        cut.min() > baseline.max() -> 1
        cut.max() < baseline.min() -> -1
        else -> 0
    }
}
