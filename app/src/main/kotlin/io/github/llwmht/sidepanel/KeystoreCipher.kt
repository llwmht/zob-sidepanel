package io.github.llwmht.sidepanel

import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Log
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlin.io.encoding.Base64

/**
 * AES-GCM with a key that never leaves the Android Keystore. Stored form: `base64(iv):base64(ciphertext)`.
 * A value that cannot be decrypted (key lost after a restore, data damaged) reads as null: Spotify then
 * asks to sign in again.
 */
class KeystoreCipher(private val alias: String = "spotify") : SecretCipher {
    private val b64 = Base64.UrlSafe.withPadding(Base64.PaddingOption.ABSENT)

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(alias, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build(),
        )
        return gen.generateKey()
    }

    override fun encrypt(plain: String): String {
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
        return b64.encode(c.iv) + ":" + b64.encode(c.doFinal(plain.toByteArray(Charsets.UTF_8)))
    }

    override fun decrypt(stored: String): String? = try {
        val (iv, data) = stored.split(":", limit = 2)
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, b64.decode(iv))) }
        String(c.doFinal(b64.decode(data)), Charsets.UTF_8)
    } catch (e: Exception) {
        Log.w(App.TAG, "stored Spotify token unreadable", e)
        null
    }
}

/** [KeyValue] over SharedPreferences; commit() so a token is on disk before anything else happens. */
class PrefsKeyValue(private val prefs: SharedPreferences) : KeyValue {
    override fun get(key: String): String? = prefs.getString(key, null)
    override fun put(key: String, value: String?) {
        prefs.edit().apply { if (value == null) remove(key) else putString(key, value) }.commit()
    }
}
