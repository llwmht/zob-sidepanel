package io.github.llwmht.sidepanel

import android.os.BatteryManager
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException

/**
 * The battery level over the last 24 h, kept as `battery-history.json` in app storage so a restart keeps it.
 * One point per 5 minutes, or sooner when the level or the plugged state changes. A corrupt file reads as empty.
 * The list changes on the calling thread; [save] runs the file write (the app passes its background executor).
 */
class BatteryHistory(private val dir: File, private val save: (Runnable) -> Unit) {
    data class Point(val t: Long, val level: Int, val plugged: String?)

    private var loaded: MutableList<Point>? = null
    private var version = 0 // guarded by this
    private val fileLock = Any()
    private var written = 0 // guarded by fileLock

    @Synchronized fun record(now: Long, level: Int, plugged: String?) {
        val list = list()
        val last = list.lastOrNull()
        if (last != null && last.level == level && last.plugged == plugged && now - last.t in 0 until STEP_MS) return
        // A clock set back leaves points "in the future"; they would keep the list out of order.
        list.removeAll { it.t > now || it.t < now - DAY_MS }
        list.add(Point(now, level, plugged))
        version++
        save(Runnable { write() })
    }

    @Synchronized fun points(now: Long): List<Point> = list().filter { it.t in now - DAY_MS..now }

    private fun list(): MutableList<Point> = loaded ?: read().also { loaded = it }

    private fun read(): MutableList<Point> = try {
        val a = JSONArray(File(dir, FILE).readText())
        MutableList(a.length()) {
            val o = a.getJSONObject(it)
            Point(o.getLong("t"), o.getInt("level"), if (o.isNull("plugged")) null else o.getString("plugged"))
        }
    } catch (e: Exception) {
        mutableListOf()
    }

    /** Writes the current list; a write that lost the race to a newer one is skipped, so the file is never stale. */
    private fun write() {
        val (v, text) = synchronized(this) { version to pointsJson(list()).toString() }
        synchronized(fileLock) {
            if (v <= written) return
            // Runs on an executor thread, where an uncaught exception ends the app; the next point writes again.
            try {
                dir.mkdirs()
                val tmp = File(dir, "$FILE.tmp")
                tmp.writeText(text)
                val target = File(dir, FILE)
                if (!tmp.renameTo(target)) {
                    target.delete()
                    if (!tmp.renameTo(target)) throw IOException("rename to $FILE failed")
                }
                written = v
            } catch (e: Exception) {
                Log.w(App.TAG, "battery history not saved", e)
            }
        }
    }

    companion object {
        const val FILE = "battery-history.json"
        const val STEP_MS = 5 * 60 * 1000L
        const val DAY_MS = 24 * 60 * 60 * 1000L
    }
}

fun pointsJson(points: List<BatteryHistory.Point>) = JSONArray().apply {
    points.forEach { put(JSONObject().put("t", it.t).put("level", it.level).put("plugged", it.plugged ?: JSONObject.NULL)) }
}

fun batteryPercent(level: Int, scale: Int) = if (level < 0 || scale <= 0) 0 else level * 100 / scale

fun pluggedWord(plugged: Int): String? = when (plugged) {
    BatteryManager.BATTERY_PLUGGED_AC -> "ac"
    BatteryManager.BATTERY_PLUGGED_USB -> "usb"
    BatteryManager.BATTERY_PLUGGED_WIRELESS -> "wireless"
    else -> null
}

/** The `battery` bridge reply (docs/bridge.md) from the `ACTION_BATTERY_CHANGED` extras. */
fun batteryJson(level: Int, scale: Int, status: Int, plugged: Int, temperatureTenths: Int?, health: Int,
                history: List<BatteryHistory.Point>): JSONObject = JSONObject()
    .put("level", batteryPercent(level, scale))
    .put("charging", status == BatteryManager.BATTERY_STATUS_CHARGING)
    .put("status", when (status) {
        BatteryManager.BATTERY_STATUS_CHARGING -> "charging"
        BatteryManager.BATTERY_STATUS_FULL -> "full"
        BatteryManager.BATTERY_STATUS_DISCHARGING, BatteryManager.BATTERY_STATUS_NOT_CHARGING -> "discharging"
        else -> "unknown"
    })
    .put("plugged", pluggedWord(plugged) ?: JSONObject.NULL)
    .put("temperature", temperatureTenths?.let { it / 10.0 } ?: JSONObject.NULL)
    .put("health", when (health) {
        BatteryManager.BATTERY_HEALTH_GOOD -> "good"
        BatteryManager.BATTERY_HEALTH_OVERHEAT -> "overheat"
        BatteryManager.BATTERY_HEALTH_DEAD -> "dead"
        BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE -> "overvoltage"
        BatteryManager.BATTERY_HEALTH_COLD -> "cold"
        BatteryManager.BATTERY_HEALTH_UNSPECIFIED_FAILURE -> "failure"
        else -> "unknown"
    })
    .put("history", pointsJson(history))
