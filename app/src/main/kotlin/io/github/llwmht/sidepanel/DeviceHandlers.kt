package io.github.llwmht.sidepanel

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.net.Uri
import android.os.Build
import android.view.WindowManager
import org.json.JSONArray
import org.json.JSONObject

/** Bridge methods backed by the device. Table: docs/bridge.md. Called on the UI thread. */
fun deviceHandlers(a: PanelActivity): Map<String, (JSONObject) -> Any?> = mapOf(
    "info" to { _ ->
        JSONObject()
            .put("appVersion", BuildConfig.VERSION_NAME)
            .put("webviewMajor", a.webviewMajor)
            .put("sdk", Build.VERSION.SDK_INT)
    },
    "battery" to { _ ->
        val b = a.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val app = a.application as App
        app.recordBattery(b)
        batteryJson(
            level = b?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1,
            scale = b?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100,
            status = b?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1,
            plugged = b?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0,
            temperatureTenths = b?.takeIf { it.hasExtra(BatteryManager.EXTRA_TEMPERATURE) }?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0),
            health = b?.getIntExtra(BatteryManager.EXTRA_HEALTH, -1) ?: -1,
            history = app.batteryHistory.points(System.currentTimeMillis()),
        )
    },
    "setBrightness" to { p ->
        val lp = a.window.attributes
        lp.screenBrightness = clampBrightness(p.optInt("level", -1))
        a.window.attributes = lp
        null
    },
    "setKeepAwake" to { p ->
        if (p.optBoolean("on")) a.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else a.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        null
    },
    "listApps" to { _ ->
        JSONArray().apply {
            launchableApps(a).forEach { put(JSONObject().put("label", it.label).put("package", it.pkg)) }
        }
    },
    "launchApp" to { p ->
        val intent = a.packageManager.getLaunchIntentForPackage(p.optString("package"))
        if (intent == null) false else { a.startActivity(intent); true }
    },
    "openUrl" to { p ->
        val url = p.optString("url")
        if (!url.startsWith("https://", true) && !url.startsWith("http://", true)) false
        else try {
            a.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true
        } catch (e: ActivityNotFoundException) { false }
    },
    "openDrawer" to { _ -> a.openDrawer(); null },
    "getLayout" to { _ -> (a.application as App).editorApi.currentLayout() },
    "setNight" to { p ->
        (a.application as App).night.set(p.optBoolean("enabled"), p.optString("from"), p.optString("to"), p.optString("mode"))
        null
    },
    "nightScreenOff" to { _ -> (a.application as App).night.screenOffIfNight(); null },
)
