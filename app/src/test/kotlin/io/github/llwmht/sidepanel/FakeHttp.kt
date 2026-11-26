package io.github.llwmht.sidepanel

import java.io.IOException

/** Records requests; answers from [respond] (default: the queued results, in order). */
class FakeHttp(var respond: ((FakeHttp.Req) -> HttpResult)? = null) : Http {
    data class Req(val method: String, val url: String, val headers: Map<String, String>, val body: String?)

    val requests = java.util.Collections.synchronizedList(mutableListOf<Req>())
    val queue = ArrayDeque<Any>()

    /** Queues a result, or an IOException to throw. */
    fun then(status: Int, body: String = "") = apply { queue.addLast(HttpResult(status, body)) }
    fun thenOffline() = apply { queue.addLast(IOException("offline")) }

    override fun request(method: String, url: String, headers: Map<String, String>, body: String?): HttpResult {
        val r = Req(method, url, headers, body)
        requests += r
        respond?.let { return it(r) }
        val next = synchronized(queue) { queue.removeFirstOrNull() } ?: error("unexpected request: $method $url")
        if (next is IOException) throw next
        return next as HttpResult
    }
}

fun resource(name: String): String = FakeHttp::class.java.classLoader!!.getResource(name)!!.readText()
