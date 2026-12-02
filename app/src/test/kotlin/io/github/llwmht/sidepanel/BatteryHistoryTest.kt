package io.github.llwmht.sidepanel

import android.os.BatteryManager
import io.github.llwmht.sidepanel.BatteryHistory.Point
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class BatteryHistoryTest {
    @get:Rule val tmp = TemporaryFolder()

    private val min = 60_000L
    private val hour = 60 * min
    private val t0 = 1_800_000_000_000L

    private fun history() = BatteryHistory(tmp.root) { it.run() }

    @Test fun sameLevelWithinFiveMinutesIsOnePoint() {
        val h = history()
        h.record(t0, 50, null)
        h.record(t0 + 2 * min, 50, null)
        h.record(t0 + 4 * min, 50, null)
        assertEquals(listOf(Point(t0, 50, null)), h.points(t0 + 4 * min))
    }

    @Test fun levelChangeIsANewPoint() {
        val h = history()
        h.record(t0, 50, null)
        h.record(t0 + min, 49, null)
        assertEquals(listOf(Point(t0, 50, null), Point(t0 + min, 49, null)), h.points(t0 + min))
    }

    @Test fun pluggedChangeIsANewPoint() {
        val h = history()
        h.record(t0, 50, null)
        h.record(t0 + min, 50, "ac")
        assertEquals(listOf(Point(t0, 50, null), Point(t0 + min, 50, "ac")), h.points(t0 + min))
    }

    @Test fun fiveMinutesIsANewPoint() {
        val h = history()
        h.record(t0, 50, null)
        h.record(t0 + 5 * min, 50, null)
        assertEquals(2, h.points(t0 + 5 * min).size)
    }

    @Test fun keepsTheLast24Hours() {
        val h = history()
        h.record(t0, 80, null)
        h.record(t0 + hour, 70, null)
        h.record(t0 + 25 * hour, 60, null)
        assertEquals(listOf(Point(t0 + hour, 70, null), Point(t0 + 25 * hour, 60, null)), h.points(t0 + 25 * hour))
        assertEquals(listOf(Point(t0 + 25 * hour, 60, null)), h.points(t0 + 25 * hour + 2 * hour))
    }

    @Test fun clockGoingBackStillRecords() {
        val h = history()
        h.record(t0, 50, null)
        h.record(t0 - hour, 50, null)
        assertEquals(listOf(Point(t0 - hour, 50, null)), h.points(t0 - hour))
    }

    @Test fun restartReadsTheFile() {
        history().apply { record(t0, 50, "usb"); record(t0 + min, 51, "usb") }
        assertEquals(listOf(Point(t0, 50, "usb"), Point(t0 + min, 51, "usb")), history().points(t0 + min))
        assertFalse(File(tmp.root, "battery-history.json.tmp").exists())
    }

    @Test fun corruptFileIsEmptyAndOverwritten() {
        val f = File(tmp.root, "battery-history.json")
        f.writeText("{not json")
        val h = history()
        assertEquals(emptyList<Point>(), h.points(t0))
        h.record(t0, 42, null)
        assertEquals(1, JSONArray(f.readText()).length())
        assertEquals(listOf(Point(t0, 42, null)), history().points(t0))
    }

    @Test fun savesThroughTheGivenExecutor() {
        val pending = mutableListOf<Runnable>()
        val h = BatteryHistory(tmp.root) { pending.add(it) }
        h.record(t0, 50, null)
        assertFalse(File(tmp.root, "battery-history.json").exists())
        pending.forEach { it.run() }
        assertTrue(File(tmp.root, "battery-history.json").exists())
    }

    private fun json(status: Int = BatteryManager.BATTERY_STATUS_DISCHARGING, plugged: Int = 0, temp: Int? = 315,
                     health: Int = BatteryManager.BATTERY_HEALTH_GOOD, level: Int = 57, scale: Int = 100): JSONObject =
        batteryJson(level, scale, status, plugged, temp, health, listOf(Point(t0, 57, "ac")))

    @Test fun statusWords() {
        assertEquals("charging", json(status = BatteryManager.BATTERY_STATUS_CHARGING).getString("status"))
        assertEquals("full", json(status = BatteryManager.BATTERY_STATUS_FULL).getString("status"))
        assertEquals("discharging", json(status = BatteryManager.BATTERY_STATUS_DISCHARGING).getString("status"))
        assertEquals("discharging", json(status = BatteryManager.BATTERY_STATUS_NOT_CHARGING).getString("status"))
        assertEquals("unknown", json(status = BatteryManager.BATTERY_STATUS_UNKNOWN).getString("status"))
        assertEquals("unknown", json(status = -1).getString("status"))
        assertTrue(json(status = BatteryManager.BATTERY_STATUS_CHARGING).getBoolean("charging"))
        assertFalse(json(status = BatteryManager.BATTERY_STATUS_FULL).getBoolean("charging"))
    }

    @Test fun pluggedWords() {
        assertEquals("ac", json(plugged = BatteryManager.BATTERY_PLUGGED_AC).getString("plugged"))
        assertEquals("usb", json(plugged = BatteryManager.BATTERY_PLUGGED_USB).getString("plugged"))
        assertEquals("wireless", json(plugged = BatteryManager.BATTERY_PLUGGED_WIRELESS).getString("plugged"))
        assertTrue(json(plugged = 0).isNull("plugged"))
        assertTrue(json(plugged = 0).has("plugged"))
    }

    @Test fun healthWords() {
        val cases = mapOf(
            BatteryManager.BATTERY_HEALTH_GOOD to "good",
            BatteryManager.BATTERY_HEALTH_OVERHEAT to "overheat",
            BatteryManager.BATTERY_HEALTH_DEAD to "dead",
            BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE to "overvoltage",
            BatteryManager.BATTERY_HEALTH_COLD to "cold",
            BatteryManager.BATTERY_HEALTH_UNSPECIFIED_FAILURE to "failure",
            BatteryManager.BATTERY_HEALTH_UNKNOWN to "unknown",
            -1 to "unknown",
        )
        cases.forEach { (code, word) -> assertEquals(word, json(health = code).getString("health")) }
    }

    @Test fun temperatureInDegrees() {
        assertEquals(31.5, json(temp = 315).getDouble("temperature"), 0.0)
        assertTrue(json(temp = null).isNull("temperature"))
        assertTrue(json(temp = null).has("temperature"))
    }

    @Test fun levelOnAnyScale() {
        assertEquals(50, json(level = 100, scale = 200).getInt("level"))
        assertEquals(57, json(level = 57, scale = 100).getInt("level"))
        assertEquals(0, json(level = -1).getInt("level"))
        assertEquals(0, json(scale = 0).getInt("level"))
    }

    @Test fun historyOldestFirst() {
        val h = batteryJson(57, 100, 2, 1, 300, 2, listOf(Point(t0, 56, "ac"), Point(t0 + min, 57, null))).getJSONArray("history")
        assertEquals(2, h.length())
        assertEquals(t0, h.getJSONObject(0).getLong("t"))
        assertEquals(56, h.getJSONObject(0).getInt("level"))
        assertEquals("ac", h.getJSONObject(0).getString("plugged"))
        assertTrue(h.getJSONObject(1).isNull("plugged"))
    }
}
