package io.github.llwmht.sidepanel

import com.sun.net.httpserver.HttpsConfigurator
import com.sun.net.httpserver.HttpsServer
import org.junit.AfterClass
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.fail
import org.junit.Test
import java.io.File
import java.net.InetSocketAddress
import java.security.KeyStore
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.TimeUnit
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext

class PinnedHttpTest {
    companion object {
        private val dir = File(System.getProperty("java.io.tmpdir"), "pinned-http-test-" + System.nanoTime()).apply { mkdirs() }
        private val pass = "testpass".toCharArray()

        /** A throwaway self-signed key pair made by the JDK's keytool, so no key is committed. */
        private fun keyStore(name: String): KeyStore {
            val file = File(dir, "$name.p12")
            val keytool = File(System.getProperty("java.home"), "bin/keytool").path
            val p = ProcessBuilder(
                keytool, "-genkeypair", "-alias", "pc", "-keyalg", "EC", "-groupname", "secp256r1",
                "-dname", "CN=$name", "-validity", "2", "-storetype", "PKCS12",
                "-keystore", file.path, "-storepass", String(pass), "-keypass", String(pass),
            ).redirectErrorStream(true).start()
            p.inputStream.readBytes()
            check(p.waitFor(60, TimeUnit.SECONDS) && p.exitValue() == 0) { "keytool failed" }
            return KeyStore.getInstance("PKCS12").apply { file.inputStream().use { load(it, pass) } }
        }

        private val storeA by lazy { keyStore("pc-a") }
        private val certA by lazy { storeA.getCertificate("pc") as X509Certificate }
        private val certB by lazy { keyStore("pc-b").getCertificate("pc") as X509Certificate }

        /** HTTPS on 127.0.0.1 with certificate A (CN=pc-a, so the hostname never matches). */
        private val serverLazy = lazy {
            val kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply { init(storeA, pass) }
            val ctx = SSLContext.getInstance("TLS").apply { init(kmf.keyManagers, null, null) }
            HttpsServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
                httpsConfigurator = HttpsConfigurator(ctx)
                createContext("/pair") { ex ->
                    val b = """{"nonce":"bm9uY2U="}""".toByteArray()
                    ex.sendResponseHeaders(200, b.size.toLong())
                    ex.responseBody.use { it.write(b) }
                }
                start()
            }
        }
        private val server by serverLazy
        private val url get() = "https://127.0.0.1:${server.address.port}/pair"

        @AfterClass @JvmStatic
        fun cleanUp() {
            if (serverLazy.isInitialized()) server.stop(0)
            dir.deleteRecursively()
        }
    }

    @Test
    fun trustManagerAcceptsPinnedLeaf() {
        val tm = PinTrustManager(sha256Hex(certA.encoded))
        tm.checkServerTrusted(arrayOf(certA, certB), "ECDHE_ECDSA")
        assertArrayEquals(certA.encoded, tm.lastCertDer)
    }

    @Test
    fun changedCertificateRefused() {
        val tm = PinTrustManager(sha256Hex(certA.encoded))
        try { tm.checkServerTrusted(arrayOf(certB), "ECDHE_ECDSA"); fail("expected CertificateException") } catch (_: CertificateException) {}
        assertNull(tm.lastCertDer)
        // Over a real handshake the refusal becomes the message the panel shows.
        try { PinnedHttp(sha256Hex(certB.encoded)).get(url); fail("expected PcException") } catch (e: PcException) {
            assertEquals("Pair again (Settings)", e.message)
        }
    }

    @Test
    fun nullPinAcceptsAnyAndRecordsTheCertificate() {
        val http = PinnedHttp(null)
        assertEquals(HttpResult(200, """{"nonce":"bm9uY2U="}"""), http.get(url))
        assertArrayEquals(certA.encoded, http.lastCertDer)
    }

    @Test
    fun pinnedRequestSkipsTheHostnameCheck() {
        assertEquals(200, PinnedHttp(sha256Hex(certA.encoded)).get(url).status)
    }
}
