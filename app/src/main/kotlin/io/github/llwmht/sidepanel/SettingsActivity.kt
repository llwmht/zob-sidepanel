package io.github.llwmht.sidepanel

import android.app.Activity
import android.app.AlertDialog
import android.app.admin.DevicePolicyManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.io.IOException

/** Opens the system screen where the owner picks the home app. */
fun openHomeSettings(context: Context) {
    val intent = Intent(Settings.ACTION_HOME_SETTINGS)
    context.startActivity(if (intent.resolveActivity(context.packageManager) != null) intent else Intent(Settings.ACTION_SETTINGS))
}

/**
 * On-device settings: things only the device can do. Layout, pages, night hours and the burn-in guard are
 * edited from a browser ("Edit from another device").
 */
class SettingsActivity : Activity() {
    private val app get() = application as App
    private lateinit var adminState: TextView
    private lateinit var spotifyState: TextView
    private lateinit var spotifyConnect: Button
    private lateinit var pcList: LinearLayout
    private lateinit var foundList: LinearLayout
    private lateinit var chargeState: TextView
    private lateinit var chargeSwitch: TextView
    private lateinit var chargeLimit: CheckBox
    private lateinit var chargeFind: Button
    private lateinit var stopField: EditText
    private lateinit var resumeField: EditText
    /** Agents discovery reported while this screen is open, by agent id (or name), with their button. */
    private val found = HashMap<String, Button>()
    private val seen = HashSet<String>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val pad = (resources.displayMetrics.density * 24).toInt()
        fun label(text: String, size: Float = 16f, color: Int = Color.WHITE) = TextView(this).apply {
            this.text = text
            textSize = size
            setTextColor(color)
            setPadding(0, pad / 2, 0, pad / 4)
        }
        adminState = label("", 14f, Color.GRAY)
        spotifyState = label("", 14f, Color.GRAY)
        spotifyConnect = Button(this).apply {
            text = "Connect Spotify"
            setOnClickListener {
                val id = app.spotifyClientId() ?: return@setOnClickListener showSpotifyState()
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(app.spotifyAuth.authorizeUrl(id))))
                } catch (e: ActivityNotFoundException) {
                    spotifyState.text = "No browser found. Install one to sign in to Spotify."
                }
            }
        }
        pcList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        foundList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val addError = label("", 14f, Color.GRAY)
        val address = EditText(this).apply {
            hint = "192.168.1.10 or 192.168.1.10:8771"
            setSingleLine()
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
        }
        val addPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            addView(label("Found on this network (the computer must run zob-agent):", 14f, Color.GRAY))
            addView(foundList)
            addView(label("Not listed? Type its address:", 14f, Color.GRAY))
            addView(address)
            addView(Button(context).apply {
                text = "Pair by address"
                setOnClickListener {
                    val hp = parseHostPort(address.text.toString())
                    addError.text = if (hp == null) "Type an address like 192.168.1.10 or 192.168.1.10:8771." else ""
                    if (hp != null) pairDialog(hp.first, hp.second, hp.first)
                }
            })
            addView(addError)
        }
        chargeState = label("", 14f, Color.GRAY)
        chargeSwitch = label("", 14f, Color.GRAY)
        chargeFind = Button(this).apply {
            text = "Find the charger switch"
            setOnClickListener { findChargeSwitch() }
        }
        chargeLimit = CheckBox(this).apply {
            text = "Limit charging"
            setTextColor(Color.WHITE)
            setOnClickListener { val on = isChecked; app.chargeThread.execute { app.charge.setEnabled(on); runOnUiThread(::showCharge) } }
        }
        fun levelField() = EditText(this).apply {
            setSingleLine()
            inputType = InputType.TYPE_CLASS_NUMBER
            setEms(3)
            setOnFocusChangeListener { _, focused -> if (!focused) saveThresholds() }
            setOnEditorActionListener { _, _, _ -> saveThresholds(); false }
        }
        stopField = levelField()
        resumeField = levelField()
        val levels = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(label("Stop at", 14f)); addView(stopField); addView(label("%   Resume at", 14f)); addView(resumeField); addView(label("%", 14f))
        }
        // Scrolls: in landscape the Spotify section is below the fold.
        setContentView(ScrollView(this).apply { setBackgroundColor(Color.BLACK); addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
            setPadding(pad, pad, pad, pad)
            addView(label("Settings", 22f))
            addView(label("Pages, widgets, night hours and screen care are edited from a browser.", 14f, Color.GRAY))
            addView(Button(context).apply {
                text = "Edit from another device"
                setOnClickListener { startActivity(Intent(context, EditorAccessActivity::class.java)) }
            })
            addView(label("Home screen"))
            addView(Button(context).apply {
                text = "Choose the home app"
                setOnClickListener { openHomeSettings(context) }
            })
            addView(label("Night: turn the screen off"))
            addView(label("Needed only for the \"off\" night mode. Without it, the night is a dimmed clock.", 14f, Color.GRAY))
            addView(Button(context).apply {
                text = "Allow turning the screen off"
                setOnClickListener {
                    startActivity(Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
                        .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, app.night.adminComponent())
                        .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, "zob-sidepanel turns the screen off at night and back on in the morning. It uses no other device-administrator power."))
                }
            })
            addView(adminState)
            addView(Button(context).apply {
                text = "Stop allowing (needed before uninstalling)"
                setOnClickListener {
                    getSystemService(DevicePolicyManager::class.java)?.removeActiveAdmin(app.night.adminComponent())
                    adminState.postDelayed({ showAdminState() }, 500)
                }
            })
            addView(label("Charge limit"))
            addView(label("Keeps the battery between two levels while plugged in. Needs root.", 14f, Color.GRAY))
            addView(chargeFind)
            addView(chargeSwitch)
            addView(chargeLimit)
            addView(levels)
            addView(chargeState)
            addView(label("If the tablet stops charging, untick Limit charging. If that does not help, restart it.", 14f, Color.GRAY))
            addView(label("Spotify"))
            addView(label("Shows and controls what Spotify plays on your other devices. Sign in once in the browser.", 14f, Color.GRAY))
            addView(spotifyConnect)
            addView(spotifyState)
            addView(Button(context).apply {
                text = "Disconnect Spotify"
                setOnClickListener { app.spotifyAuth.disconnect(); showSpotifyState() }
            })
            addView(label("Computers"))
            addView(label("Shows stats, media, Claude Code and macros of a PC running zob-agent. Pair it once with the code it shows.", 14f, Color.GRAY))
            addView(pcList)
            addView(Button(context).apply {
                text = "Add a computer"
                setOnClickListener { addPanel.visibility = if (addPanel.visibility == View.VISIBLE) View.GONE else View.VISIBLE }
            })
            addView(addPanel)
            addView(label("Widgets"))
            addView(label("Draws every widget style with sample data and lists what does not work on this device. Takes a few minutes.", 14f, Color.GRAY))
            addView(Button(context).apply {
                text = "Check every widget style"
                setOnClickListener { startActivity(Intent(context, PanelActivity::class.java).putExtra(PanelActivity.EXTRA_SELF_TEST, true)) }
            })
        }) })
    }

    override fun onResume() {
        super.onResume()
        showAdminState()
        showSpotifyState()
        showCharge()
        found.clear()
        seen.clear()
        foundList.removeAllViews()
        showPcs()
        pcList.postDelayed({ showPcs() }, 3000) // the first call asked the computers; their answers are in by then
        app.pcDiscovery.start(::onFound)
    }

    override fun onPause() {
        super.onPause()
        app.pcDiscovery.stop()
    }

    private fun onFound(pc: FoundPc) {
        pc.id?.let { seen += it }
        val b = found.getOrPut(pc.id ?: "name:${pc.name}") { Button(this).also { foundList.addView(it) } }
        b.text = "${pc.name} (${pc.address})"
        b.setOnClickListener { pairDialog(pc.address, pc.port, pc.name) }
        showPcs()
    }

    /** Paired PCs and their agent's version; online from the last poll, or seen by discovery while this screen is open. */
    private fun showPcs() {
        val polled = app.pcLink.list().let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
            .filter { it.optBoolean("online") }.associate { it.optString("id") to it.optString("version") }
        pcList.removeAllViews()
        val pcs = app.pcStore.list()
        if (pcs.isEmpty()) pcList.addView(TextView(this).apply { text = "No computer paired."; setTextColor(Color.GRAY) })
        for (pc in pcs) pcList.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(TextView(context).apply {
                text = "${pc.name}: " + (if (pc.id in polled || pc.id in seen) "online" else "offline") +
                    (polled[pc.id]?.takeIf { it.isNotEmpty() }?.let { " · agent $it" } ?: "")
                textSize = 16f
                setTextColor(Color.WHITE)
            }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
            addView(Button(context).apply {
                text = "Forget"
                setOnClickListener { app.pcStore.forget(pc.id); showPcs() }
            })
        })
    }

    /** Asks for the code shown on the PC and pairs; the dialog stays open with the reason when it fails. */
    private fun pairDialog(address: String, port: Int, title: String) {
        val code = EditText(this).apply {
            hint = "Code shown on the computer, e.g. K7QF3-MZP2T-4XWBN"
            setSingleLine()
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        }
        val result = TextView(this)
        val pad = (resources.displayMetrics.density * 24).toInt()
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad / 2, pad, 0)
            addView(code)
            addView(result)
        }
        val d = AlertDialog.Builder(this).setTitle("Pair with $title").setView(box)
            .setPositiveButton("Pair", null).setNegativeButton("Close", null).show()
        val pair = d.getButton(AlertDialog.BUTTON_POSITIVE)
        pair.setOnClickListener {
            val typed = code.text.toString()
            if (!Regex("[A-Za-z2-7]{15}").matches(typed.replace("-", "").replace(" ", ""))) {
                result.text = "Type the 15-character code shown on the computer. If it shows 10, update its agent."
                return@setOnClickListener
            }
            pair.isEnabled = false
            result.text = "Pairing..."
            app.background.execute {
                val error = try {
                    val (pc, token) = PcPairing(::PinnedHttp).pair(address, port, typed, Build.MODEL)
                    app.pcStore.add(pc, token)
                    null
                } catch (e: PcException) {
                    e.message ?: PcPairing.UNEXPECTED
                } catch (e: IOException) {
                    "$address unreachable"
                } catch (e: Exception) {
                    PcPairing.UNEXPECTED
                }
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    showPcs()
                    if (!d.isShowing) return@runOnUiThread
                    if (error == null) d.dismiss() else { result.text = error; pair.isEnabled = true }
                }
            }
        }
    }

    private fun showSpotifyState() {
        val hasId = app.spotifyClientId() != null
        spotifyConnect.isEnabled = hasId
        val auth = app.spotifyAuth
        spotifyState.text = when {
            !hasId -> "Add your Spotify client id in the editor first."
            auth.connected && !SpotifyAuth.SCOPES.split(" ").all(auth::hasScope) -> "Reconnect Spotify to enable Recent and Like"
            auth.connected -> "Connected."
            else -> auth.lastError ?: "Not connected."
        }
    }

    private fun showCharge() {
        val c = app.charge
        val sw = c.switch
        chargeSwitch.text = if (sw == null) "Switch: none yet" else "Switch: ${sw.label} — ${sw.path}"
        chargeLimit.isChecked = c.enabled
        chargeLimit.isEnabled = sw != null
        if (!stopField.hasFocus()) stopField.setText(c.stop.toString())
        if (!resumeField.hasFocus()) resumeField.setText(c.resume.toString())
        chargeState.text = c.state()
    }

    private fun saveThresholds() {
        val stop = stopField.text.toString().toIntOrNull()
        val resume = resumeField.text.toString().toIntOrNull()
        app.chargeThread.execute {
            val ok = stop != null && resume != null && app.charge.setThresholds(stop, resume)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (!ok) { stopField.setText(app.charge.stop.toString()); resumeField.setText(app.charge.resume.toString()) }
                showCharge()
            }
        }
    }

    private fun findChargeSwitch() {
        val b = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = batteryPercent(b?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1, b?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100)
        val plugged = (b?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0
        chargeFind.isEnabled = false
        chargeState.text = "Testing…"
        app.chargeThread.execute {
            val result = app.charge.detect(level, plugged)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                chargeFind.isEnabled = true
                showCharge()
                chargeState.text = result
            }
        }
    }

    private fun showAdminState() {
        adminState.text = if (app.night.canTurnScreenOff()) "Allowed." else "Not allowed."
    }
}
