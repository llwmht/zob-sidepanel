package io.github.llwmht.sidepanel

import com.sun.net.httpserver.HttpServer
import org.junit.AfterClass
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Test
import java.net.InetSocketAddress

/** fetchIcs against plain HTTP on 127.0.0.1 (only the first hop may be http; production links are https by then). */
class FetchIcsTest {
    companion object {
        private val server: HttpServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            fun ctx(path: String, status: Int, body: ByteArray = ByteArray(0), location: String? = null) =
                createContext(path) { ex ->
                    location?.let { ex.responseHeaders.add("Location", it) }
                    ex.sendResponseHeaders(status, if (body.isEmpty()) -1 else body.size.toLong())
                    if (body.isNotEmpty()) ex.responseBody.use { it.write(body) } else ex.close()
                }
            ctx("/ok/private-SECRET", 200, "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n".toByteArray())
            ctx("/big/private-SECRET", 200, ByteArray(9 * 1024 * 1024) { 'A'.code.toByte() })
            ctx("/gone/private-SECRET", 404)
            ctx("/no/private-SECRET", 403)
            ctx("/hop/private-SECRET", 302, location = "/ok/private-SECRET?token=SECRET")
            start()
        }

        @AfterClass @JvmStatic fun stop() = server.stop(0)
    }

    private fun url(path: String) = "http://127.0.0.1:${server.address.port}/$path/private-SECRET?token=SECRET"

    private fun failure(path: String): String {
        val msg = assertThrows(IcsException::class.java) { fetchIcs(url(path)) }.message!!
        assertFalse(msg, msg.contains("SECRET") || msg.contains("private") || msg.contains("token"))
        return msg
    }

    @Test fun fetchesTheBody() = assertEquals("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n", fetchIcs(url("ok")))

    @Test fun overCapIsTooLarge() = assertEquals("Too large", failure("big"))

    @Test fun notFound() = assertEquals("Link not found (404)", failure("gone"))

    @Test fun refused() = assertEquals("Link refused (403)", failure("no"))

    @Test fun redirectToHttpRefused() = assertEquals("HTTP 302", failure("hop"))

    @Test fun offline() {
        val port = java.net.ServerSocket(0).use { it.localPort } // nothing listens there any more
        val msg = assertThrows(IcsException::class.java) { fetchIcs("http://127.0.0.1:$port/private-SECRET?token=SECRET") }.message
        assertEquals("Offline", msg)
    }
}
