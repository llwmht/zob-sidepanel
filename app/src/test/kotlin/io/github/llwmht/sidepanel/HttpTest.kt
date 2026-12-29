package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URL
import kotlin.concurrent.thread

class HttpTest {
    /** One GET to a local server that reads the request, then runs [answer] on the connection until it is closed. */
    private fun exchange(deadlineMs: Long, answer: (OutputStream) -> Unit): HttpResult =
        ServerSocket(0, 5, InetAddress.getByName("127.0.0.1")).use { server ->
            thread(isDaemon = true) {
                try {
                    while (true) server.accept().use { s ->
                        val lines = s.getInputStream().bufferedReader()
                        while (!lines.readLine().isNullOrEmpty()) Unit
                        answer(s.getOutputStream())
                    }
                } catch (e: IOException) { /* closed: the test is over */ }
            }
            (URL("http://127.0.0.1:${server.localPort}/").openConnection() as HttpURLConnection)
                .exchange("GET", emptyMap(), null, connectMs = 1000, readMs = 1000, deadlineMs = deadlineMs)
        }

    private fun drip(out: OutputStream) {
        try { repeat(100) { out.write('a'.code); out.flush(); Thread.sleep(100) } } catch (e: IOException) { /* cut */ }
    }

    private fun endsInTime(answer: (OutputStream) -> Unit) {
        val start = System.nanoTime()
        assertThrows(IOException::class.java) { exchange(300, answer) }
        val ms = (System.nanoTime() - start) / 1_000_000
        assertTrue("took $ms ms", ms < 5000)
    }

    @Test fun readsAnOrdinaryReply() =
        assertEquals("ok", exchange(5000) { it.write("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok".toByteArray()) }.body)

    @Test fun slowHeadersEndAtTheDeadline() = endsInTime { it.write("HTTP/1.1 200 OK\r\nX: ".toByteArray()); drip(it) }

    @Test fun slowBodyEndsAtTheDeadline() = endsInTime { it.write("HTTP/1.1 200 OK\r\n\r\n".toByteArray()); drip(it) }

    @Test fun replyOverTheLimitIsRefused() {
        val e = assertThrows(IOException::class.java) {
            exchange(10_000) { out ->
                out.write("HTTP/1.1 200 OK\r\n\r\n".toByteArray())
                try { repeat(6) { out.write(ByteArray(1024 * 1024)) } } catch (e: IOException) { /* cut */ }
            }
        }
        assertEquals("Reply too large", e.message)
    }
}
