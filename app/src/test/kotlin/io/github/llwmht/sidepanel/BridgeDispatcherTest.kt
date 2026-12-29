package io.github.llwmht.sidepanel

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.Executor

class BridgeDispatcherTest {
    private val d = BridgeDispatcher(
        mapOf(
            "echo" to { p -> p.optString("v") },
            "unit" to { _ -> Unit },
            "boom" to { _ -> error("nope") },
        ),
    )

    private fun reply(msg: String?): JSONObject {
        var out: String? = null
        d.handle(msg) { out = it }
        return JSONObject(out!!)
    }

    private val queued = mutableListOf<Runnable>()
    private val bg = BridgeDispatcher(
        emptyMap(),
        mapOf("slow" to { p -> p.optString("v") }, "fail" to { _ -> throw IllegalStateException("offline") }),
        Executor { queued += it },
    )

    @Test fun outOfMemoryIsAnErrorReply() {
        var out: String? = null
        BridgeDispatcher(mapOf("big" to { _ -> throw OutOfMemoryError() })).handle("""{"id":7,"method":"big"}""") { out = it }
        assertEquals("Too large", JSONObject(out!!).getString("error"))
    }

    @Test fun backgroundRunsOnExecutor() {
        var out: String? = null
        bg.handle("""{"id":6,"method":"slow","params":{"v":"x"}}""") { out = it }
        assertNull(out)
        queued.single().run()
        val r = JSONObject(out!!)
        assertEquals(6, r.getInt("id")); assertEquals("x", r.getString("result"))
    }

    @Test fun backgroundErrorBecomesErrorReply() {
        var out: String? = null
        bg.handle("""{"id":7,"method":"fail"}""") { out = it }
        queued.single().run()
        val r = JSONObject(out!!)
        assertEquals(7, r.getInt("id")); assertEquals("offline", r.getString("error"))
    }

    @Test fun aCallThePageGaveUpOnNeverRuns() {
        var clock = 0L
        var runs = 0
        val d = BridgeDispatcher(emptyMap(), mapOf("act" to { _ -> runs++; 1 }), Executor { queued += it }, now = { clock })
        var out: String? = null
        d.handle("""{"id":1,"method":"act"}""") { out = it }
        d.handle("""{"id":2,"method":"act"}""") { out = it }
        clock = 4999
        queued[0].run()
        assertEquals(1, JSONObject(out!!).getInt("result"))
        clock = 5000
        queued[1].run()
        assertEquals("Too busy", JSONObject(out!!).getString("error"))
        assertEquals(1, runs)
    }

    @Test fun methodRunsOnItsOwnExecutor() {
        val other = mutableListOf<Runnable>()
        val d = BridgeDispatcher(emptyMap(), mapOf("pc.state" to { _ -> 1 }, "slow" to { _ -> 2 }), Executor { queued += it },
            executorFor = { m -> if (m == "pc.state") Executor { other += it } else Executor { queued += it } })
        d.handle("""{"id":8,"method":"pc.state"}""") {}
        d.handle("""{"id":9,"method":"slow"}""") {}
        assertEquals(1, other.size)
        assertEquals(1, queued.size)
    }

    @Test fun invalidMessageNeverReachesExecutor() {
        var out: String? = null
        bg.handle("{{") { out = it }
        assertTrue(queued.isEmpty())
        assertEquals("invalid message", JSONObject(out!!).getString("error"))
    }

    @Test fun returnsResult() {
        val r = reply("""{"id":1,"method":"echo","params":{"v":"x"}}""")
        assertEquals(1, r.getInt("id")); assertEquals("x", r.getString("result"))
    }

    @Test fun unitBecomesNull() {
        val r = reply("""{"id":2,"method":"unit"}""")
        assertTrue(r.has("result")); assertTrue(r.isNull("result"))
    }

    @Test fun unknownMethod() {
        val r = reply("""{"id":3,"method":"zzz"}""")
        assertEquals(3, r.getInt("id")); assertEquals("unknown method: zzz", r.getString("error"))
    }

    @Test fun handlerThrows() {
        val r = reply("""{"id":4,"method":"boom"}""")
        assertEquals(4, r.getInt("id")); assertEquals("nope", r.getString("error"))
    }

    @Test fun notJson() {
        val r = reply("{{")
        assertTrue(r.isNull("id")); assertEquals("invalid message", r.getString("error"))
    }

    @Test fun nullMessage() {
        val r = reply(null)
        assertTrue(r.isNull("id")); assertEquals("invalid message", r.getString("error"))
    }

    @Test fun missingId() {
        val r = reply("""{"method":"echo"}""")
        assertTrue(r.isNull("id")); assertEquals("invalid message", r.getString("error"))
    }

    @Test fun missingParamsIsEmptyObject() {
        val r = reply("""{"id":5,"method":"echo"}""")
        assertEquals(5, r.getInt("id")); assertEquals("", r.getString("result"))
    }

    @Test fun brightness() {
        assertEquals(-1f, clampBrightness(-1))
        assertEquals(0f, clampBrightness(-5))
        assertEquals(1f, clampBrightness(999))
        assertEquals(128 / 255f, clampBrightness(128))
    }
}
