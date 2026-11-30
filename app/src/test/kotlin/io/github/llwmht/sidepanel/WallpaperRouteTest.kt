package io.github.llwmht.sidepanel

import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.net.HttpURLConnection
import java.net.Socket
import java.net.URL

class WallpaperRouteTest {
    @get:Rule val tmp = TemporaryFolder()
    private val jpeg = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte(), 1, 2, 3)
    private lateinit var store: WallpaperStore
    private lateinit var server: PanelServer
    private var changes = 0

    @Before fun start() {
        store = WallpaperStore(tmp.root)
        server = PanelServer({ null }, 0, wallpaper = store, onWallpaperChange = { changes++ })
        assertNull(server.startOrError())
    }

    @After fun stop() = server.stop()

    private fun call(method: String, body: ByteArray? = null): HttpURLConnection =
        (URL(server.baseUrl + "/wallpaper").openConnection() as HttpURLConnection).apply {
            requestMethod = method
            if (body != null) { doOutput = true; outputStream.use { it.write(body) } }
        }

    @Test fun loopbackGetsImage() {
        store.write(jpeg)
        val c = call("GET")
        assertEquals(200, c.responseCode)
        assertEquals("image/jpeg", c.contentType)
        assertEquals("no-store", c.getHeaderField("Cache-Control"))
        assertArrayEquals(jpeg, c.inputStream.readBytes())
    }

    @Test fun loopbackCannotPut() {
        val r = AccessPolicy.Request("127.0.0.1", "127.0.0.1:8770", "PUT", "/wallpaper", null, "1")
        assertEquals(403, AccessPolicy.decide(r, true) { true })
        assertEquals(403, AccessPolicy.decide(r.copy(method = "DELETE"), true) { true })
        assertNull(AccessPolicy.decide(r.copy(method = "GET"), true) { true })
    }

    // The route only; who may PUT is AccessPolicyTest's job.
    @Test fun putStoresJpegAndReloadsPanel() {
        assertEquals(204, call("PUT", jpeg).responseCode)
        assertArrayEquals(jpeg, store.read())
        assertEquals(1, changes)
    }

    @Test fun nonJpegRefused() {
        assertEquals(415, call("PUT", "not a jpeg".toByteArray()).responseCode)
        assertNull(store.read())
    }

    @Test fun tooLargeRefused() {
        // Only the headers are sent: the server must answer from Content-Length without reading a body.
        val len = PanelServer.MAX_WALLPAPER + 1
        val status = Socket("127.0.0.1", server.listeningPort).use { s ->
            s.getOutputStream().write("PUT /wallpaper HTTP/1.1\r\nHost: x\r\nContent-Length: $len\r\nConnection: close\r\n\r\n".toByteArray())
            s.getInputStream().bufferedReader().readLine().split(" ")[1].toInt()
        }
        assertEquals(413, status)
        assertNull(store.read())
    }

    @Test fun negativeLengthRefused() {
        val status = Socket("127.0.0.1", server.listeningPort).use { s ->
            s.getOutputStream().write("PUT /wallpaper HTTP/1.1\r\nHost: x\r\nContent-Length: -5\r\nConnection: close\r\n\r\n".toByteArray())
            s.getInputStream().bufferedReader().readLine().split(" ")[1].toInt()
        }
        assertEquals(400, status)
        assertNull(store.read())
    }

    @Test fun deleteRemoves() {
        store.write(jpeg)
        assertEquals(204, call("DELETE").responseCode)
        assertEquals(404, call("GET").responseCode)
    }

    @Test fun panelReloadsOnlyAfterAStoredChange() {
        assertEquals(415, call("PUT", "not a jpeg".toByteArray()).responseCode)
        assertEquals(0, changes)
        assertEquals(204, call("PUT", jpeg).responseCode)
        assertEquals(1, changes)
        assertEquals(204, call("DELETE").responseCode)
        assertEquals(2, changes)
        assertEquals(405, call("POST", jpeg).responseCode)
        call("GET").responseCode
        assertEquals(2, changes)
    }

    @Test fun missingIs404() = assertEquals(404, call("GET").responseCode)

    @Test fun otherMethodIs405() = assertEquals(405, call("POST", jpeg).responseCode)
}
