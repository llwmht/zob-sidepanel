package io.github.llwmht.sidepanel

import org.json.JSONObject
import java.util.concurrent.Executor

/**
 * Turns one bridge request into one reply. Wire format: see docs/bridge.md.
 * [handlers] run on the caller's thread (the UI thread); [background] handlers (network calls) run on
 * [executorFor] of their method, [executor] by default.
 * A background call still queued when the page has given up on it is dropped: a macro must not run after its button failed.
 * Never throws: bad input and failing handlers become error replies.
 */
class BridgeDispatcher(
    private val handlers: Map<String, (JSONObject) -> Any?>,
    private val background: Map<String, (JSONObject) -> Any?> = emptyMap(),
    private val executor: Executor = Executor { it.run() },
    private val executorFor: (method: String) -> Executor = { executor },
    private val now: () -> Long = { System.nanoTime() / 1_000_000 },
) {

    fun handle(message: String?, reply: (String) -> Unit) {
        val req = try { JSONObject(message ?: "") } catch (e: Exception) { null }
        val id = req?.opt("id")
        val method = req?.optString("method", "")
        if (req == null || id == null || id == JSONObject.NULL || method.isNullOrEmpty()) {
            return reply(reply(JSONObject.NULL, "error", "invalid message"))
        }
        val params = req.optJSONObject("params") ?: JSONObject()
        handlers[method]?.let { return reply(run(id, it, params)) }
        val slow = background[method] ?: return reply(reply(id, "error", "unknown method: $method"))
        val queuedAt = now()
        executorFor(method).execute {
            reply(if (now() - queuedAt >= PAGE_TIMEOUT_MS) reply(id, "error", "Too busy") else run(id, slow, params))
        }
    }

    private fun run(id: Any, handler: (JSONObject) -> Any?, params: JSONObject): String =
        try {
            val result = handler(params)
            // Unit/null are mapped here: JSONObject.wrap differs between Android and the JVM test library.
            reply(id, "result", if (result == null || result == Unit) JSONObject.NULL else JSONObject.wrap(result))
        } catch (e: Exception) {
            reply(id, "error", e.message ?: e.javaClass.simpleName)
        } catch (e: OutOfMemoryError) {
            reply(id, "error", "Too large") // one answer too big for the heap must not end the app
        }

    private fun reply(id: Any, key: String, value: Any?): String =
        JSONObject().put("id", id).put(key, value ?: JSONObject.NULL).toString()
}

private const val PAGE_TIMEOUT_MS = 5000L // TIMEOUT_MS in web/shared/bridge.js

/** -1 keeps the system brightness; other values are clamped to 0..255 and scaled to 0..1. */
fun clampBrightness(level: Int): Float = if (level == -1) -1f else level.coerceIn(0, 255) / 255f
