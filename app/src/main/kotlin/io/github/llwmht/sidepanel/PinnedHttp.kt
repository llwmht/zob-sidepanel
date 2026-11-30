package io.github.llwmht.sidepanel

import java.io.IOException
import java.net.URL
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

/** A computer-side failure the panel shows as is (not an [IOException], which means offline). */
class PcException(message: String) : Exception(message)

/**
 * Trusts exactly the leaf certificate whose SHA-256 is [pin]; a null pin trusts any (pairing only).
 * Records the leaf it accepted, and whether it refused one.
 */
internal class PinTrustManager(private val pin: String?) : X509TrustManager {
    @Volatile var lastCertDer: ByteArray? = null
    @Volatile var refused = false

    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
        val der = chain?.firstOrNull()?.encoded ?: throw CertificateException("No certificate")
        if (pin != null && sha256Hex(der) != pin) {
            refused = true
            throw CertificateException("Certificate changed")
        }
        lastCertDer = der
    }

    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) =
        throw CertificateException("Client certificates are not accepted")

    override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
}

/**
 * HTTPS to a PC agent, whose certificate is self-signed: the SHA-256 pin replaces CA and hostname checks.
 * Each instance has its own TLS context, so a pinned request never reuses the accept-any pairing session.
 */
open class PinnedHttp(fingerprint: String?) : Http {
    private val trust = PinTrustManager(fingerprint)
    private val factory = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }.socketFactory

    /** DER of the certificate the last handshake accepted. */
    open val lastCertDer: ByteArray? get() = trust.lastCertDer

    override fun request(method: String, url: String, headers: Map<String, String>, body: String?): HttpResult {
        val c = URL(url).openConnection() as? HttpsURLConnection ?: throw IOException("Not an HTTPS URL")
        c.sslSocketFactory = factory
        c.hostnameVerifier = HostnameVerifier { _, _ -> true }
        try {
            return c.exchange(method, headers, body, connectMs = 2000, readMs = 2500)
        } catch (e: IOException) {
            if (trust.refused) throw PcException(PAIR_AGAIN)
            throw e
        }
    }

    companion object {
        const val PAIR_AGAIN = "Pair again (Settings)"
    }
}
