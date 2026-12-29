package io.github.llwmht.sidepanel

import org.json.JSONException
import org.json.JSONObject
import java.security.MessageDigest
import kotlin.io.encoding.Base64

private const val BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

fun sha256Hex(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

/**
 * The part of the code that names the certificate: RFC 4648 base32 of SHA-256(certDer || nonce), first 10
 * characters, XXXXX-XXXXX (same as the agent). The code ends with 5 random ones that only the PC's screen shows.
 */
fun pairingCode(certDer: ByteArray, nonce: ByteArray): String {
    val h = MessageDigest.getInstance("SHA-256").digest(certDer + nonce)
    val sb = StringBuilder(11)
    for (i in 0 until 10) {
        val bit = i * 5 // 5 bits per character, read MSB-first across byte boundaries
        val two = ((h[bit / 8].toInt() and 0xff) shl 8) or (h[bit / 8 + 1].toInt() and 0xff)
        sb.append(BASE32[(two shr (11 - bit % 8)) and 31])
        if (i == 4) sb.append('-')
    }
    return sb.toString()
}

private fun normalize(code: String) = code.replace("-", "").replace(" ", "").uppercase()

/** Case-insensitive, ignoring dashes and spaces, in constant time. */
fun codeMatches(expected: String, typed: String): Boolean =
    MessageDigest.isEqual(normalize(expected).toByteArray(), normalize(typed).toByteArray())

/** Pairs with a PC agent (spec "Pairing", steps 3-5). [httpFor] gives an HTTP client pinned to a fingerprint. */
class PcPairing(private val httpFor: (String?) -> PinnedHttp) {
    /** Returns the paired PC and its device token. Throws [PcException], or IOException when unreachable. */
    fun pair(address: String, port: Int, typedCode: String, deviceName: String): Pair<PairedPc, String> {
        val host = if (':' in address) "[$address]" else address
        val url = "https://$host:$port/pair"

        // Step 3: any certificate for this one request; the first 10 characters prove it is the PC showing them.
        val open = httpFor(null)
        val r = open.get(url)
        if (r.status == 404) throw PcException(CLOSED)
        val cert = open.lastCertDer
        val nonce = try { Base64.decode(JSONObject(r.body).getString("nonce")) } catch (e: Exception) { null }
        if (r.status != 200 || cert == null || nonce == null) throw PcException(UNEXPECTED)
        val code = normalize(typedCode)
        if (!codeMatches(pairingCode(cert, nonce), code.take(10))) throw PcException("This is not the computer showing the code")

        // Step 4: the whole code goes only to that same certificate.
        val fingerprint = sha256Hex(cert)
        val name = deviceName.trim().take(64).ifEmpty { "Tablet" }
        val body = JSONObject().put("code", code).put("deviceName", name).toString()
        val p = httpFor(fingerprint).request("POST", url, mapOf("Content-Type" to "application/json"), body)
        when (p.status) {
            200 -> {}
            403 -> throw PcException("Wrong code")
            404 -> throw PcException(CLOSED)
            else -> throw PcException(UNEXPECTED)
        }
        return try {
            val j = JSONObject(p.body)
            PairedPc(j.getString("agentId"), j.getString("name"), address, port, fingerprint) to j.getString("token")
        } catch (e: JSONException) {
            throw PcException(UNEXPECTED)
        }
    }

    companion object {
        const val CLOSED = "Pairing is closed: choose Pair a device on the computer"
        const val UNEXPECTED = "Unexpected answer from the computer"
    }
}
