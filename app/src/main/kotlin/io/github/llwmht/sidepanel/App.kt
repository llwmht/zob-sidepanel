package io.github.llwmht.sidepanel

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.util.Log
import org.json.JSONObject
import java.security.SecureRandom
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class App : Application() {
    lateinit var startGuard: StartGuard
        private set
    lateinit var pairing: Pairing
        private set
    lateinit var editorApi: EditorApi
        private set
    lateinit var night: NightController
        private set
    lateinit var spotifyAuth: SpotifyAuth
        private set
    var server: PanelServer? = null
        private set

    /** LAN editing: other devices may reach the server (after pairing). Off by default. */
    @Volatile var lanEnabled = false
        private set
    @Volatile private var lastLanRequest = 0L

    /**
     * One per open panel: each reloads its own after a preview or a save. Android can hold two, one started as the
     * home screen and one by a plain start (the morning wake, the end of the Spotify sign-in).
     */
    val panelReloads = java.util.concurrent.CopyOnWriteArraySet<() -> Unit>()

    fun reloadPanels() = panelReloads.forEach { it() }

    private val main = Handler(Looper.getMainLooper())

    /** Runs the bridge methods that make network calls, off the UI thread. */
    val background: ExecutorService = Executors.newFixedThreadPool(3)

    /** The `pc.*` methods' own threads: a PC that stops answering must not hold up Spotify, markets or pairing. */
    val pcBackground: ExecutorService = Executors.newFixedThreadPool(3)

    /** The `web.*` methods' own threads: a few slow sites must not hold up Spotify and markets. */
    val webBackground: ExecutorService = Executors.newFixedThreadPool(2)

    /** The `news.*` methods' own threads: slow feeds must not hold up Spotify and markets. */
    val newsBackground: ExecutorService = Executors.newFixedThreadPool(2)

    /** `net.fetch`'s own threads: a slow site a widget reads must not hold up the others. */
    val netBackground: ExecutorService = Executors.newFixedThreadPool(2)

    /** Where a background bridge method runs. */
    fun executorFor(method: String): ExecutorService = when {
        method.startsWith("pc.") -> pcBackground
        method.startsWith("web.") -> webBackground
        method.startsWith("news.") -> newsBackground
        method.startsWith("net.") -> netBackground
        else -> background
    }

    /** Bridge methods answered from [background]. Table: docs/bridge.md. */
    fun backgroundHandlers(): Map<String, (JSONObject) -> Any?> = mapOf(
        "spotify.state" to { _ -> spotifyPlayer.state() },
        "spotify.devices" to { _ -> spotifyPlayer.devices() },
        "spotify.play" to { _ -> spotifyPlayer.play() },
        "spotify.pause" to { _ -> spotifyPlayer.pause() },
        "spotify.next" to { _ -> spotifyPlayer.next() },
        "spotify.previous" to { _ -> spotifyPlayer.previous() },
        "spotify.seek" to { p -> spotifyPlayer.seek(p.optLong("positionMs")) },
        "spotify.volume" to { p -> spotifyPlayer.volume(p.optInt("percent")) },
        "spotify.transfer" to { p ->
            val id = p.optString("deviceId")
            require(id.isNotEmpty()) { "deviceId missing" }
            spotifyPlayer.transfer(id, p.optBoolean("play"))
        },
        "spotify.shuffle" to { p -> spotifyPlayer.shuffle(p.optBoolean("on")) },
        "spotify.repeat" to { p -> spotifyPlayer.repeat(p.optString("mode")) },
        "spotify.queue" to { _ -> spotifyPlayer.queue() },
        "spotify.recent" to { _ -> spotifyPlayer.recent() },
        "spotify.addToQueue" to { p -> spotifyPlayer.addToQueue(p.optString("uri")) },
        "spotify.liked" to { p -> spotifyPlayer.liked(p.optString("id")) },
        "spotify.like" to { p -> spotifyPlayer.like(p.optString("id"), p.optBoolean("on")) },
        "markets.quotes" to { p -> quotes.quotes(p.optJSONArray("symbols")?.let { a -> List(a.length()) { a.optString(it) } } ?: emptyList(), QuoteRange.of(p.optString("range"))) },
        "pc.list" to { _ -> pcLink.list() },
        "pc.select" to { p -> pcLink.select(p.optString("id")) },
        "pc.state" to { p -> pcLink.state(p.optBoolean("claude")) },
        "pc.action" to { p -> pcLink.action(p) },
        "pc.cover" to { p -> pcLink.cover(p.optString("v")) },
        "calendar.events" to { p -> calendars.events(p.optJSONArray("feeds")?.let { a -> List(a.length()) { a.optString(it) } } ?: emptyList(), p.optLong("from"), p.optLong("to")) },
        "news.items" to { p -> news.items(p.optJSONArray("feeds")?.let { a -> List(a.length()) { a.optString(it) } } ?: emptyList()) },
        "news.article" to { p -> news.article(p.optString("feed"), p.optString("id"), p.optString("link")) },
        "net.fetch" to { p -> netFetch.fetch(p.optString("url")) },
        "web.framing" to { p ->
            val url = p.optString("url")
            require(url.startsWith("https://", true)) { "Only https pages can be shown" }
            JSONObject().put("framing", webFraming.framing(url, p.optBoolean("fresh")))
        },
    )

    /** The Spotify client id from the saved layout (`settings.spotify.clientId`), null when unset or malformed. */
    fun spotifyClientId(): String? {
        val id = try {
            JSONObject(editorApi.currentLayout() ?: return null).optJSONObject("settings")?.optJSONObject("spotify")?.optString("clientId")
        } catch (e: Exception) { null }
        return id?.takeIf { Regex("[A-Za-z0-9]{1,64}").matches(it) }
    }

    private val spotifyPlayer by lazy { SpotifyPlayer(UrlConnectionHttp(), spotifyAuth) }
    /** The one store of paired PCs, shared by [pcLink] and Settings so neither undoes the other's writes. */
    val pcStore by lazy { PcStore(PrefsKeyValue(getSharedPreferences("pcs", Context.MODE_PRIVATE)), KeystoreCipher("pc")) }
    val pcDiscovery by lazy { PcDiscovery(this) }
    val pcLink by lazy {
        PcLink(pcStore, httpFor = { pc -> PinnedHttp(pc.fingerprint) }, resolve = pcDiscovery::resolve,
            rediscover = pcDiscovery::burst, now = System::currentTimeMillis, background = pcBackground)
    }
    private val webFraming = WebFraming(::headFetch, System::currentTimeMillis)
    private val calendars = Calendars(::fetchIcs, System::currentTimeMillis, Executors.newFixedThreadPool(2), log = { Log.w(TAG, it) })
    private val news = News(::fetchFeed, System::currentTimeMillis, Executors.newFixedThreadPool(2), log = { Log.w(TAG, it) })
    private val netFetch = NetFetch(
        resolve = { java.net.InetAddress.getAllByName(it).toList() },
        open = { java.net.URL(it).openConnection() as java.net.HttpURLConnection },
        log = { Log.w(TAG, it) },
    )
    private val quotes = Quotes(UrlConnectionHttp(), System::currentTimeMillis, Executors.newFixedThreadPool(4))

    val batteryHistory by lazy { BatteryHistory(filesDir) { background.execute(it) } }

    /** The charge limit's own thread: root calls stay off the UI thread, and a switch test does not hold up the bridge. */
    val chargeThread: ExecutorService = Executors.newSingleThreadExecutor()

    val charge by lazy {
        ChargeController(RootShell(), PrefsKeyValue(getSharedPreferences("charge", Context.MODE_PRIVATE)), {
            getSystemService(BatteryManager::class.java)?.getLongProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW)
                ?.takeIf { it != Long.MIN_VALUE && it != 0L }
        }, Thread::sleep)
    }

    private val chargeTick = object : Runnable {
        override fun run() {
            chargeThread.execute { charge.tick() }
            main.postDelayed(this, 60_000)
        }
    }

    /** Adds an `ACTION_BATTERY_CHANGED` intent's level and plugged state to [batteryHistory]. */
    fun recordBattery(b: Intent?) {
        if (b == null) return
        batteryHistory.record(System.currentTimeMillis(),
            batteryPercent(b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), b.getIntExtra(BatteryManager.EXTRA_SCALE, 100)),
            pluggedWord(b.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)))
    }

    override fun onCreate() {
        super.onCreate()
        val prefs = getSharedPreferences("start", Context.MODE_PRIVATE)
        startGuard = StartGuard(object : CountStore {
            override var unfinished: Int
                get() = prefs.getInt("unfinished", 0)
                // commit(), not apply(): the count must be on disk before a crash can kill the process.
                set(value) { prefs.edit().putInt("unfinished", value).commit() }
        })
        val access = getSharedPreferences("access", Context.MODE_PRIVATE)
        val random = SecureRandom()
        pairing = Pairing({ n -> ByteArray(n).also { random.nextBytes(it) } }, object : TokenStore {
            override fun load(): Set<String> = HashSet(access.getStringSet("tokens", emptySet()) ?: emptySet())
            override fun save(tokens: Set<String>) { access.edit().putStringSet("tokens", HashSet(tokens)).commit() }
        })
        editorApi = EditorApi(
            LayoutStore(filesDir),
            pairing,
            catalog = { widgetCatalog({ assets.list(it) }, { p -> try { assets.open(p) } catch (e: Exception) { null } }) },
            device = {
                val m = resources.displayMetrics
                // Size in dp (the editor's stage works in CSS px); density lets an upload match the real pixels.
                JSONObject().put("width", (m.widthPixels / m.density).toInt()).put("height", (m.heightPixels / m.density).toInt())
                    .put("density", m.density.toDouble()).toString()
            },
            reloadPanel = ::reloadPanels,
            symbols = SymbolSearch(UrlConnectionHttp())::search,
        )
        // On Android 7 the system clears the default home app when a non-system home app is reported
        // as crashed, so we end the process ourselves instead of delegating to the default handler.
        Thread.setDefaultUncaughtExceptionHandler { _, e ->
            Log.e(TAG, "uncaught exception, ending process", e)
            Process.killProcess(Process.myPid())
        }
        spotifyAuth = SpotifyAuth(
            UrlConnectionHttp(readMs = 10_000),
            KeystoreCipher(),
            PrefsKeyValue(getSharedPreferences("spotify", Context.MODE_PRIVATE)),
            { n -> ByteArray(n).also { random.nextBytes(it) } },
            System::currentTimeMillis,
            // Back to the panel after the browser sign-in (Android 10+ may block this; the page says to go back).
            onConnected = { main.post { startActivity(Intent(this, PanelActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } },
        )
        night = NightController(this)
        night.reschedule()
        // For the whole process, so the history has no gap when the activity is recreated. The broadcast is
        // sticky: registering also delivers the current value.
        registerReceiver(object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                recordBattery(i)
                val level = batteryPercent(i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), i.getIntExtra(BatteryManager.EXTRA_SCALE, 100))
                val plugged = i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0
                if (i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) >= 0) chargeThread.execute { charge.onBattery(level, plugged) }
            }
        }, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        chargeThread.execute { charge.onStart() }
        main.postDelayed(chargeTick, 60_000)
        startServer()
    }

    /** Why the last [startServer] failed, null when the server runs. */
    var serverError: String? = null
        private set

    /** (Re)starts the panel server; null on success, otherwise a one-line reason. */
    fun startServer(): String? {
        server?.stop()
        val s = PanelServer(
            { path -> try { assets.open(path) } catch (e: Exception) { null } },
            host = if (lanEnabled) "0.0.0.0" else "127.0.0.1",
            api = editorApi,
            wallpaper = WallpaperStore(filesDir),
            onWallpaperChange = ::reloadPanels,
            spotifyCallback = spotifyAuth::complete,
            access = { r ->
                val decision = AccessPolicy.decide(r, lanEnabled, pairing::isValid)
                // Only a paired browser's activity keeps editing on; guesses and refused requests must not.
                if (decision == null && r.remoteIp != "127.0.0.1" && pairing.isValid(AccessPolicy.sessionToken(r.cookie))) {
                    lastLanRequest = SystemClock.elapsedRealtime()
                }
                decision
            },
        )
        server = s
        serverError = s.startOrError()
        return serverError
    }

    /**
     * Opens the server to the local network. Called each time the editing screen opens: a new pairing code
     * is made only when there is none (first time, or after pairing locked on wrong guesses), and the server
     * restarts only when it was not already open, so editors in progress are not cut off.
     */
    fun enableLan(): String? {
        if (pairing.currentCode() == null) pairing.newCode()
        lastLanRequest = SystemClock.elapsedRealtime()
        main.removeCallbacks(idleCheck)
        main.postDelayed(idleCheck, IDLE_CHECK_MS)
        if (lanEnabled) return null
        lanEnabled = true
        return startServer()?.also { reloadPanels() }
    }

    /** Back to loopback only; drops the code and any unsaved preview. */
    fun disableLan() {
        lanEnabled = false
        pairing.stop()
        main.removeCallbacks(idleCheck)
        val hadDraft = editorApi.draft != null
        editorApi.clearDraft()
        if (startServer() != null || hadDraft) reloadPanels()
    }

    private val idleCheck = object : Runnable {
        override fun run() {
            if (!lanEnabled) return
            if (SystemClock.elapsedRealtime() - lastLanRequest > LAN_IDLE_MS) disableLan()
            else main.postDelayed(this, IDLE_CHECK_MS)
        }
    }

    companion object {
        const val TAG = "sidepanel"
        const val LAN_IDLE_MS = 15 * 60 * 1000L
        private const val IDLE_CHECK_MS = 60 * 1000L
    }
}
