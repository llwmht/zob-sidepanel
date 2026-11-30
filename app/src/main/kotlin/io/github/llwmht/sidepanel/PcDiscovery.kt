package io.github.llwmht.sidepanel

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import java.net.Inet4Address
import java.util.concurrent.ConcurrentHashMap

/** One agent seen by mDNS; [id] is null when its TXT record was missing (then it is not resolvable by id). */
data class FoundPc(val id: String?, val name: String, val address: String, val port: Int)

/**
 * `host` or `host:port` (default 8771) typed by the owner, or null when malformed.
 * shortcut: IPv6 literals are refused; accept `[addr]:port` if a network ever needs them.
 */
fun parseHostPort(text: String): Pair<String, Int>? {
    val m = Regex("([A-Za-z0-9](?:[A-Za-z0-9.-]{0,252}[A-Za-z0-9])?)(?::([0-9]{1,5}))?").matchEntire(text.trim()) ?: return null
    val port = m.groupValues[2].ifEmpty { "8771" }.toInt()
    return if (port in 1..65535) m.groupValues[1] to port else null
}

/** A PcLink burst may start only [BURST_GAP_MS] after the last one: a PC that is off must not keep mDNS on. */
fun burstAllowed(lastBurst: Long?, now: Long) = lastBurst == null || now - lastBurst >= BURST_GAP_MS

const val BURST_GAP_MS = 5 * 60 * 1000L

/**
 * Finds PC agents on the LAN with NsdManager (`_zobsidepanel._tcp`). Runs while Settings is open ([start]/[stop])
 * or for a short [burst] asked by PcLink after a failed request. [resolve] only reads what was last seen.
 * All state lives on the main thread; NsdManager callbacks are posted there.
 */
class PcDiscovery(context: Context, private val now: () -> Long = SystemClock::elapsedRealtime) {
    private val nsd = context.applicationContext.getSystemService(Context.NSD_SERVICE) as NsdManager
    private val multicast = (context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager)
        .createMulticastLock("sidepanel-mdns").apply { setReferenceCounted(false) }
    private val main = Handler(Looper.getMainLooper())

    /** agentId → last (address, port); read from any thread. */
    private val addresses = ConcurrentHashMap<String, Pair<String, Int>>()

    private var listener: NsdManager.DiscoveryListener? = null
    private var onFound: ((FoundPc) -> Unit)? = null
    private var bursting = false
    private var lastBurst: Long? = null
    private val burstEnd = Runnable { bursting = false; if (onFound == null) end() }
    /** Bumped by each run, so a late resolve callback from an old run does not touch the new one. */
    private var run = 0
    private val found = LinkedHashMap<String, FoundPc>() // this run, replayed to a Settings screen opened mid-burst
    private val queue = ArrayDeque<NsdServiceInfo>() // Android 7 resolves one service at a time
    private var resolving = false

    fun resolve(agentId: String): String? = addresses[agentId]?.first

    /** Main thread. Reports each agent found while running, including those found before. */
    fun start(onFound: (FoundPc) -> Unit) {
        this.onFound = onFound
        found.values.forEach(onFound)
        begin()
    }

    /** Main thread. */
    fun stop() {
        onFound = null
        if (!bursting) end()
    }

    /**
     * Any thread, never blocks: about 10 s of discovery so the next poll finds a moved PC; ignored while running
     * and within [BURST_GAP_MS] of the last burst.
     */
    fun burst() {
        main.post {
            if (listener != null || !burstAllowed(lastBurst, now())) return@post
            lastBurst = now()
            begin()
            if (listener == null) return@post // refused at once
            bursting = true
            main.postDelayed(burstEnd, BURST_MS)
        }
    }

    private fun begin() {
        if (listener != null) return
        run++
        multicast.acquire() // many devices drop multicast without it
        val l = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(serviceType: String) {}
            override fun onDiscoveryStopped(serviceType: String) {}
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                Log.w(App.TAG, "mDNS discovery failed: $errorCode")
                main.post { if (listener === this) { listener = null; end() } }
            }
            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
            override fun onServiceFound(info: NsdServiceInfo) {
                main.post { if (listener === this) { queue.addLast(info); resolveNext() } }
            }
            override fun onServiceLost(info: NsdServiceInfo) {}
        }
        listener = l
        try {
            nsd.discoverServices(TYPE, NsdManager.PROTOCOL_DNS_SD, l)
        } catch (e: Exception) {
            Log.w(App.TAG, "mDNS discovery refused", e)
            listener = null
            end()
        }
    }

    private fun end() {
        listener?.let { try { nsd.stopServiceDiscovery(it) } catch (e: Exception) {} }
        listener = null
        queue.clear()
        found.clear()
        resolving = false // a resolve NsdManager never answers must not block later runs
        bursting = false
        main.removeCallbacks(burstEnd)
        if (multicast.isHeld) multicast.release()
    }

    @Suppress("DEPRECATION") // resolveService and host: the only way below API 34
    private fun resolveNext() {
        if (resolving) return
        val next = queue.removeFirstOrNull() ?: return
        resolving = true
        val mine = run
        val l = object : NsdManager.ResolveListener {
            override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) {
                main.post { if (mine == run) { resolving = false; resolveNext() } }
            }
            override fun onServiceResolved(info: NsdServiceInfo) {
                val address = (info.host as? Inet4Address)?.hostAddress
                val txt = info.attributes
                val id = txt["id"]?.let { String(it, Charsets.UTF_8) }?.takeIf { it.isNotBlank() }
                val name = txt["name"]?.let { String(it, Charsets.UTF_8) }?.takeIf { it.isNotBlank() } ?: info.serviceName
                main.post {
                    // A late answer from an old run still updates the address (it is real), nothing else.
                    if (address != null && id != null) addresses[id] = address to info.port
                    if (mine != run) return@post
                    resolving = false
                    if (address != null) {
                        val pc = FoundPc(id, name, address, info.port)
                        found[id ?: "name:${info.serviceName}"] = pc
                        onFound?.invoke(pc)
                    }
                    resolveNext()
                }
            }
        }
        try {
            nsd.resolveService(next, l)
        } catch (e: Exception) {
            resolving = false
            main.post { resolveNext() }
        }
    }

    private companion object {
        const val TYPE = "_zobsidepanel._tcp."
        const val BURST_MS = 10_000L
    }
}
