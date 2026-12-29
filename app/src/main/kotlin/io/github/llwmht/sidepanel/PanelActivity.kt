package io.github.llwmht.sidepanel

import android.annotation.SuppressLint
import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.window.OnBackInvokedDispatcher
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/** The home screen: the panel WebView, or a native fallback view when the panel cannot run. */
class PanelActivity : Activity() {
    private val app get() = application as App
    private val handler = Handler(Looper.getMainLooper())
    private var webView: WebView? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    /** Starts over when the server is down: start() tries it again and says so if it still fails. */
    private val reload: () -> Unit = { handler.post { if (app.serverError == null) webView?.reload() else recreate() } }

    /** Chromium major version of the system WebView, 0 when unknown. Read by the `info` bridge method. */
    var webviewMajor = 0
        private set

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        showOverLockScreen()
        if (Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { openDrawer() }
        }
        // Asked for by Settings when no panel was there to receive it; a recreate comes back to the panel.
        start(selfTest = savedInstanceState == null && intent.getBooleanExtra(EXTRA_SELF_TEST, false))
    }

    /**
     * The panel shows over the swipe lock screen and dismisses it, so a reboot or a night "off" does not
     * leave the device waiting for a swipe. A PIN or pattern lock still asks for it.
     */
    // No "turn screen on" flag: with it, any window change while asleep (the night dimming sets the brightness)
    // wakes the screen right after a night "off" lock. The morning wake uses its own wake lock.
    @Suppress("DEPRECATION")
    private fun showOverLockScreen() {
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
        } else {
            window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD)
        }
    }

    private fun start(selfTest: Boolean) {
        if (app.startGuard.begin()) return showFallback("safe", null)
        app.startServer()?.let { return showFallback("server", it) }
        val server = app.server ?: return showFallback("server", "no server")

        val view = try { WebView(this) } catch (e: Exception) {
            Log.e(App.TAG, "WebView unavailable", e)
            return showFallback("webview", e.message)
        }
        val ua = view.settings.userAgentString
        webviewMajor = WebViewCheck.chromiumMajor(ua) ?: 0
        if (!WebViewCheck.isSupported(ua) || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            view.destroy()
            return showFallback("webview", "Chromium $webviewMajor")
        }
        setUpWebView(view, server)
        webView = view
        watchNetwork()
        setContentView(view)
        view.loadUrl(server.baseUrl + if (selfTest) SELF_TEST_PATH else "/panel/")
        maybeCrashForTest(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // From Settings, with the panel already running.
        if (intent.getBooleanExtra(EXTRA_SELF_TEST, false)) app.server?.let { webView?.loadUrl(it.baseUrl + SELF_TEST_PATH) }
        // As the home app the activity is usually already running, so the test hook must work here too.
        maybeCrashForTest(intent)
    }

    /** Test hook for the crash path (docs/device-checks.md, M1 check 9). Debug builds only. */
    private fun maybeCrashForTest(intent: Intent?) {
        if (BuildConfig.DEBUG && intent?.getBooleanExtra("crash", false) == true) {
            handler.postDelayed({ throw RuntimeException("debug crash requested") }, 2000)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUpWebView(view: WebView, server: PanelServer) {
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true)
        val port = server.listeningPort
        view.setBackgroundColor(Color.BLACK)
        view.settings.javaScriptEnabled = true
        view.settings.domStorageEnabled = true
        view.settings.allowFileAccess = false
        view.settings.allowContentAccess = false
        // Pages shown by the web-page widget live in frames of another origin; without third-party
        // cookies, sites that keep a session in a cookie would log out (they work top-level in a browser).
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, true)
        val dispatcher = BridgeDispatcher(deviceHandlers(this), app.backgroundHandlers(), app.background, app::executorFor)
        app.panelReloads.add(reload)
        WebViewCompat.addWebMessageListener(view, "sidepanelNative", setOf(server.baseUrl)) { _, message, _, isMainFrame, reply ->
            if (!isMainFrame) return@addWebMessageListener // the panel is the page itself, never a frame in it
            // A late reply after a destroy is dropped; after a reload, bridge.js ignores its unknown id.
            dispatcher.handle(message.data) { r -> handler.post { if (webView != null) reply.postMessage(r) } }
        }
        view.webViewClient = object : WebViewClient() {
            // The panel never navigates away: anything outside its origin is blocked, nothing is handed to other apps.
            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest) =
                !isPanelUrl(request.url.toString(), port)

            override fun onPageFinished(v: WebView, url: String) {
                if (isPanelUrl(url, port)) handler.postDelayed({ app.startGuard.confirmHealthy() }, HEALTHY_AFTER_MS)
            }
        }
    }

    /**
     * WebView does not follow connectivity by itself: without this, navigator.onLine never changes and
     * the `online` event never fires, so widgets cannot recover after the network comes back.
     */
    private fun watchNetwork() {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) { handler.post { webView?.setNetworkAvailable(true) } }
            override fun onLost(network: Network) { handler.post { webView?.setNetworkAvailable(false) } }
        }
        // Started offline: tell WebView now, otherwise it assumes online and `online` never fires later.
        if (cm.activeNetwork == null) webView?.setNetworkAvailable(false)
        try {
            cm.registerDefaultNetworkCallback(callback)
            networkCallback = callback
        } catch (e: RuntimeException) {
            // A home app must not crash at start over this; widgets then only recover on their own timers.
            Log.w(App.TAG, "network callback unavailable", e)
        }
    }

    private fun showFallback(reason: String, detail: String?) {
        // Server and WebView problems are handled states, not failed starts.
        if (reason != "safe") app.startGuard.confirmHealthy()
        val message = when (reason) {
            "safe" -> "The panel did not start properly the last two times, so it was skipped."
            "server" -> "The panel server could not start: $detail"
            else -> "This device's WebView cannot run the panel ($detail).\n" +
                "Update Chrome or Android System WebView (version ${WebViewCheck.MIN_CHROMIUM} or newer)."
        }
        val pad = (resources.displayMetrics.density * 24).toInt()
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.BLACK)
            setPadding(pad, pad, pad, pad)
            addView(TextView(context).apply {
                text = message
                setTextColor(Color.WHITE)
                textSize = 20f
                gravity = Gravity.CENTER
                setPadding(0, 0, 0, pad)
            })
            addView(Button(context).apply { text = "Open apps"; setOnClickListener { openDrawer() } })
            addView(Button(context).apply {
                text = "Try again"
                setOnClickListener { app.startGuard.reset(); recreate() }
            })
        })
    }

    /**
     * Touches inside a framed web page never reach the panel's own listeners, so the activity reports
     * every touch to the panel; it uses this to pause page rotation.
     */
    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (ev.actionMasked == MotionEvent.ACTION_DOWN) {
            webView?.evaluateJavascript("window.dispatchEvent(new Event('sidepanel:touch'))", null)
        }
        return super.dispatchTouchEvent(ev)
    }

    fun openDrawer() {
        startActivity(Intent(this, AppDrawerActivity::class.java))
    }

    @Deprecated("Still the Back path below API 33")
    override fun onBackPressed() = openDrawer()

    @Suppress("DEPRECATION")
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        }
    }

    // WebView.onPause/onResume set document.visibilityState, which widgets read through ctx.active() to stop
    // polling while the screen is off or another screen (drawer, settings) is in front. JavaScript keeps running.
    override fun onPause() {
        webView?.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView?.onResume()
        // Every time, not only at creation: the activity is singleTask, so after a night "off" or a trip to the
        // home-app settings it comes back through onResume. API 27+ needs the dismiss request each time
        // (below, the window flag set at creation keeps working).
        if (Build.VERSION.SDK_INT >= 27) getSystemService(KeyguardManager::class.java)?.requestDismissKeyguard(this, null)
        if (FirstRunActivity.needed(this)) startActivity(Intent(this, FirstRunActivity::class.java))
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        // An orderly destroy (recreate, config change) before the healthy mark is not a failed start.
        app.startGuard.stopOrderly()
        app.panelReloads.remove(reload)
        networkCallback?.let { getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(it) }
        networkCallback = null
        webView?.destroy()
        webView = null
        super.onDestroy()
    }

    companion object {
        private const val HEALTHY_AFTER_MS = 5000L

        /** Opens the page that draws every widget style with sample data (web/dev/selftest.html). */
        const val EXTRA_SELF_TEST = "selfTest"
        private const val SELF_TEST_PATH = "/dev/selftest.html"

        /**
         * Opens the panel. As the home app it asks for "home", like the Home button: Android 7 keeps the home panel
         * apart from one opened by name, and would leave a second panel running behind the first.
         */
        fun open(context: Context): Intent {
            val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            val isHome = context.packageManager.resolveActivity(home, PackageManager.MATCH_DEFAULT_ONLY)
                ?.activityInfo?.packageName == context.packageName
            // By package, not by class: Android 7 does not treat an intent that names a class as "home".
            val intent = if (isHome) home.setPackage(context.packageName) else Intent(context, PanelActivity::class.java)
            return intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }
}
