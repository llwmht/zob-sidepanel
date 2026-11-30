package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.util.concurrent.ConcurrentHashMap
import kotlin.io.encoding.Base64

/**
 * Forwards the panel's `pc.*` bridge calls to the selected paired PC (spec "Tablet: native side").
 * [httpFor] gives a client pinned to the PC's fingerprint, one per request; [resolve] finds a PC's current
 * address by agent id (mDNS), null when unknown; it must not block (it reads what discovery last saw).
 * The token and fingerprint never leave this class.
 */
class PcLink(
    private val store: PcStore,
    private val httpFor: (PairedPc) -> Http,
    private val resolve: (agentId: String) -> String?,
    private val now: () -> Long,
) {
    /** The last answer for one PC; its monitor makes `state()` callers wait for the request in flight. */
    private class Link {
        @Volatile var result: JSONObject? = null
        @Volatile var at = 0L
        @Volatile var online = false
    }

    /** A connect failure after which [resolve] gave a new address: not cached, the next poll goes there. */
    private class Moved(cause: IOException) : IOException(cause)

    private val links = ConcurrentHashMap<String, Link>()

    /** `[{id, name, online, selected}]`; `online` from the last answer, no network. */
    fun list(): JSONArray {
        val sel = store.selected()
        return JSONArray(store.list().map {
            JSONObject().put("id", it.id).put("name", it.name).put("online", links[it.id]?.online == true).put("selected", it.id == sel)
        })
    }

    fun select(id: String) = store.select(id)

    /** The selected PC's snapshot with `online: true` and its `name`, or `{online: false, error}`. Never throws. */
    fun state(): JSONObject {
        val pc = selectedPc() ?: return offline(NO_PC)
        val link = link(pc)
        synchronized(link) {
            link.result?.let { if (now() - link.at < if (link.online) CACHE_MS else RETRY_MS) return it }
            var moved = false
            val r = try {
                val res = call(pc, "GET", "/state", null)
                when (res.status) {
                    200 -> JSONObject(res.body).put("online", true).put("name", pc.name)
                    401 -> offline(PinnedHttp.PAIR_AGAIN)
                    else -> offline(PcPairing.UNEXPECTED)
                }
            } catch (e: Exception) {
                moved = e is Moved
                offline(errorOf(pc, e))
            }
            record(link, r, moved) // stamped after the reply, so callers that waited on it are served from it
            return r
        }
    }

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
            if (e !is JSONException) record(link, offline(error), e is Moved)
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
            record(link, offline(error), e is Moved)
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

    private fun record(link: Link, r: JSONObject, moved: Boolean) {
        link.at = now()
        link.online = r.optBoolean("online")
        link.result = if (moved) null else r
    }

    private fun errorOf(pc: PairedPc, e: Exception): String = when (e) {
        is PcException -> e.message ?: PcPairing.UNEXPECTED
        is IOException -> "${pc.name} is offline"
        is JSONException -> PcPairing.UNEXPECTED
        else -> throw e
    }

    /**
     * One request with the PC's token, never retried (a bridge call must end within 5 s). After a connect failure,
     * [resolve] (non-blocking) may give a new address: it is stored for the next call.
     */
    private fun call(pc: PairedPc, method: String, path: String, body: String?): HttpResult {
        val token = store.token(pc.id) ?: throw PcException(PinnedHttp.PAIR_AGAIN)
        val headers = mapOf("Authorization" to "Bearer $token") +
            (if (body != null) mapOf("Content-Type" to "application/json") else emptyMap())
        try {
            return httpFor(pc).request(method, url(pc, path), headers, body)
        } catch (e: IOException) {
            if (!isConnectFailure(e)) throw e
            val fresh = resolve(pc.id)?.takeIf { it != pc.address } ?: throw e
            store.updateAddress(pc.id, fresh)
            throw Moved(e)
        }
    }

    // shortcut: a connect timeout is told from a read timeout by its message ("connect timed out" on the JVM,
    // "failed to connect" on Android); upgrade if a platform words it otherwise.
    private fun isConnectFailure(e: IOException) =
        e is ConnectException || e is NoRouteToHostException || e is UnknownHostException ||
            (e is SocketTimeoutException && e.message?.contains("connect", ignoreCase = true) == true)

    private fun url(pc: PairedPc, path: String): String {
        val host = if (':' in pc.address) "[${pc.address}]" else pc.address
        return "https://$host:${pc.port}$path"
    }

    private fun offline(error: String?) = JSONObject().put("online", false).put("error", error)
    private fun failed(error: String?) = JSONObject().put("ok", false).put("error", error)

    private companion object {
        const val NO_PC = "Pair a computer in Settings"
        const val CACHE_MS = 1000L
        const val RETRY_MS = 5000L
        val VERSION = Regex("[0-9a-f]{1,64}")
        val IMAGE = Regex("image/[a-z0-9.+-]+")
    }
}
