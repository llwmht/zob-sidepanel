package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executor
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.io.encoding.Base64

/**
 * Forwards the panel's `pc.*` bridge calls to the selected paired PC (spec "Tablet: native side").
 * [httpFor] gives a client pinned to the PC's fingerprint, one per request; [resolve] finds a PC's current
 * address by agent id (mDNS), null when unknown; it must not block (it reads what discovery last saw). [rediscover]
 * asks for a short mDNS run when it gave nothing new, so a later poll may find the PC; it must not block either.
 * [background] runs the probes [list] starts (the `pc.*` pool, not the UI thread).
 * The token and fingerprint never leave this class.
 */
class PcLink(
    private val store: PcStore,
    private val httpFor: (PairedPc) -> Http,
    private val resolve: (agentId: String) -> String?,
    private val rediscover: () -> Unit,
    private val now: () -> Long,
    private val background: Executor,
) {
    /** The last answer for one PC; [busy] while its `/state` request is in flight (callers meanwhile get [result]). */
    private class Link {
        @Volatile var result: JSONObject? = null
        @Volatile var at = -PROBE_MS // never answered: due for a probe at once
        @Volatile var online = false
        @Volatile var probedAt = -PROBE_MS
        @Volatile var seenAt: Long? = null // epoch ms of the last answer with online true
        @Volatile var netFailure = false // the last failure was an IOException: plain "offline", no error words
        val busy = AtomicBoolean(false)
    }

    private data class Snap(val online: Boolean, val result: JSONObject?, val netFailure: Boolean, val seenAt: Long?)

    /** A failure after which [resolve] gave a new address: not cached, the next poll goes there. */
    private class Moved(cause: Exception) : IOException(cause)

    private val links = ConcurrentHashMap<String, Link>()

    /** When the Claude Code widget last asked; `/state` carries `?claude=1` for [CLAUDE_MS] after, so the agent reads usage. */
    @Volatile private var claudeAt = -CLAUDE_MS

    /**
     * `[{id, name, online, selected, version?, cpu?, ram?, playing?, seenAt?, error?}]`; from the latest answer, no
     * network on this thread: `version`, `cpu`, `ram`, `playing` while online (see [summaryOf]), `seenAt` once it answered,
     * `error` when offline for a reason other than the network. PCs not asked for 30 s are probed on [background], one after another,
     * so later calls see them.
     */
    fun list(): JSONArray {
        val sel = store.selected()
        val pcs = store.list()
        val due = pcs.filter { pc ->
            val link = link(pc)
            synchronized(link) {
                (now() - maxOf(link.at, link.probedAt) >= PROBE_MS).also { if (it) link.probedAt = now() }
            }
        }
        // Caught here: no bridge call wraps a probe, and an uncaught exception ends the app (App.onCreate).
        if (due.isNotEmpty()) background.execute { due.forEach { try { state(it) } catch (e: Exception) {} catch (e: OutOfMemoryError) {} } }
        return JSONArray(pcs.map { pc ->
            val l = links[pc.id]
            // One snapshot under the lock record() writes with, so online, result and the rest agree.
            val (online, r, net, seen) = if (l == null) Snap(false, null, false, null) else synchronized(l) { Snap(l.online, l.result, l.netFailure, l.seenAt) }
            val o = JSONObject().put("id", pc.id).put("name", pc.name).put("online", online).put("selected", pc.id == sel)
            if (online && r != null) summaryOf(r).let { sum -> sum.keys().forEach { k -> o.put(k, sum.get(k)) } }
            seen?.let { o.put("seenAt", it) }
            if (l != null && !online && !net) r?.optString("error")?.takeIf { it.isNotEmpty() }?.let { o.put("error", it) }
            o
        })
    }

    fun select(id: String) = store.select(id)

    /** The selected PC's snapshot with `online: true` and its `name`, or `{online: false, error}`. Never throws. */
    fun state(claude: Boolean = false): JSONObject {
        if (claude) claudeAt = now()
        return selectedPc()?.let { state(it) } ?: offline(NO_PC)
    }

    /** One request in flight per PC; a caller that finds one in flight gets the last answer at once, never waits. */
    private fun state(pc: PairedPc): JSONObject {
        val link = link(pc)
        cached(link)?.let { return it }
        if (!link.busy.compareAndSet(false, true)) return link.result ?: offline("Connecting to ${pc.name}")
        try {
            cached(link)?.let { return it } // the request that just ended answered it
            var moved = false
            var network = false
            val r = try {
                val res = call(pc, "GET", if (now() - claudeAt < CLAUDE_MS) "/state?claude=1" else "/state", null)
                when (res.status) {
                    200 -> JSONObject(res.body).put("online", true).put("name", pc.name)
                    401 -> offline(PinnedHttp.PAIR_AGAIN)
                    else -> offline(PcPairing.UNEXPECTED)
                }
            } catch (e: Exception) {
                moved = e is Moved
                network = e is IOException
                offline(errorOf(pc, e))
            }
            record(link, r, moved, network)
            return r
        } finally {
            link.busy.set(false)
        }
    }

    private fun cached(link: Link): JSONObject? =
        link.result?.takeIf { now() - link.at < if (link.online) CACHE_MS else RETRY_MS }

    /** Forwards `type`, `id`, `action` (strings) and `percent` (number) only. Answers `{ok, error?}`. */
    fun action(params: JSONObject): JSONObject {
        val pc = selectedPc() ?: return failed(NO_PC)
        val link = link(pc)
        failure(link)?.let { return failed(it) }
        val body = JSONObject()
        for (k in listOf("type", "id", "action")) (params.opt(k) as? String)?.let { body.put(k, it) }
        (params.opt("percent") as? Number)?.let { body.put("percent", it) }
        return try {
            val r = call(pc, "POST", "/action", body.toString())
            when (r.status) {
                200 -> JSONObject(r.body)
                401 -> failed(PinnedHttp.PAIR_AGAIN)
                else -> failed(PcPairing.UNEXPECTED)
            }
        } catch (e: Exception) {
            val error = errorOf(pc, e)
            if (e !is JSONException) record(link, offline(error), e is Moved, e is IOException)
            failed(error)
        }
    }

    /** The cover of version [v] as a `data:` URL; null when the PC has no such cover. */
    fun cover(v: String): String? {
        require(VERSION.matches(v)) { "Bad cover version" }
        val pc = selectedPc() ?: return null
        val link = link(pc)
        failure(link)?.let { throw PcException(it) }
        val r = try {
            call(pc, "GET", "/media/cover?v=$v", null)
        } catch (e: Exception) {
            val error = errorOf(pc, e)
            record(link, offline(error), e is Moved, e is IOException)
            throw PcException(error)
        }
        if (r.status == 401) throw PcException(PinnedHttp.PAIR_AGAIN)
        val type = r.contentType?.substringBefore(';')?.trim()?.lowercase()
        if (r.status != 200 || type == null || !IMAGE.matches(type)) return null
        return "data:$type;base64," + Base64.encode(r.bytes)
    }

    private fun selectedPc(): PairedPc? = store.selected()?.let { id -> store.list().find { it.id == id } }

    private fun link(pc: PairedPc) = links.computeIfAbsent(pc.id) { Link() }

    /** The error of the PC's last failure while it is in its 5 s back-off window, else null. */
    private fun failure(link: Link): String? {
        val r = link.result ?: return null
        return if (!link.online && now() - link.at < RETRY_MS) r.optString("error") else null
    }

    private fun record(link: Link, r: JSONObject, moved: Boolean, network: Boolean) {
        synchronized(link) {
            link.at = now()
            val online = r.optBoolean("online")
            link.online = online
            link.netFailure = network
            if (online) link.seenAt = link.at
            link.result = if (moved) null else r
        }
    }

    private fun errorOf(pc: PairedPc, e: Exception): String = when (e) {
        is PcException -> e.message ?: PcPairing.UNEXPECTED
        is IOException -> "${pc.name} is offline"
        is JSONException -> PcPairing.UNEXPECTED
        else -> throw e
    }

    /**
     * One request with the PC's token, never retried (a bridge call must end within 5 s). After a network failure,
     * or a refused certificate (another PC now has this address), [resolve] (non-blocking) may give a new address: it is
     * stored for the next call; otherwise [rediscover].
     */
    private fun call(pc: PairedPc, method: String, path: String, body: String?): HttpResult {
        val token = store.token(pc.id) ?: throw PcException(PinnedHttp.PAIR_AGAIN)
        val headers = mapOf("Authorization" to "Bearer $token") +
            (if (body != null) mapOf("Content-Type" to "application/json") else emptyMap())
        try {
            return httpFor(pc).request(method, url(pc, path), headers, body)
        } catch (e: Exception) {
            if (e !is IOException && e !is PcException) throw e
            val fresh = resolve(pc.id)?.takeIf { it != pc.address } ?: run { rediscover(); throw e }
            store.updateAddress(pc.id, fresh)
            throw Moved(e)
        }
    }

    private fun url(pc: PairedPc, path: String): String {
        val host = if (':' in pc.address) "[${pc.address}]" else pc.address
        return "https://$host:${pc.port}$path"
    }

    private fun offline(error: String?) = JSONObject().put("online", false).put("error", error)
    private fun failed(error: String?) = JSONObject().put("ok", false).put("error", error)

    internal companion object {
        /**
         * `{version?, cpu?, ram?, playing?}` from a `/state` body: the agent's version, CPU load and RAM use as rounded %,
         * `playing: {title, artist}` while media plays with a title. A missing or unknown part is absent.
         */
        fun summaryOf(state: JSONObject): JSONObject {
            val o = JSONObject()
            state.optJSONObject("agent")?.optString("version")?.takeIf { it.isNotEmpty() }?.let { o.put("version", it) }
            val stats = state.optJSONObject("stats")
            stats?.optJSONObject("cpu")?.takeIf { !it.isNull("load") }?.let { o.put("cpu", Math.round(it.optDouble("load")).toInt()) }
            stats?.optJSONObject("ram")?.let {
                val total = it.optDouble("totalGB", 0.0)
                if (total > 0) o.put("ram", Math.round(it.optDouble("usedGB", 0.0) / total * 100).toInt())
            }
            state.optJSONObject("media")?.takeIf { it.optBoolean("playing") && it.optString("title").isNotEmpty() }
                ?.let { o.put("playing", JSONObject().put("title", it.optString("title")).put("artist", it.optString("artist"))) }
            return o
        }

        const val NO_PC = "Pair a computer in Settings"
        const val CACHE_MS = 1000L
        const val RETRY_MS = 5000L
        const val PROBE_MS = 30_000L
        const val CLAUDE_MS = 10_000L
        val VERSION = Regex("[0-9a-f]{1,64}")
        val IMAGE = Regex("image/[a-z0-9.+-]+")
    }
}
