package io.github.llwmht.sidepanel

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

data class PairedPc(val id: String, val name: String, val address: String, val port: Int, val fingerprint: String)

/**
 * Paired PCs as one JSON array under `pcs`, each with its own encrypted device token; the selected PC's id
 * under `pcSelected`. The first paired PC becomes selected.
 */
class PcStore(private val store: KeyValue, private val cipher: SecretCipher) {
    @Synchronized
    fun list(): List<PairedPc> = entries().map {
        PairedPc(it.optString("id"), it.optString("name"), it.optString("address"), it.optInt("port"), it.optString("fingerprint"))
    }

    /** Adds [pc], or replaces it when paired again. */
    @Synchronized
    fun add(pc: PairedPc, token: String) {
        val entry = JSONObject().put("id", pc.id).put("name", pc.name).put("address", pc.address).put("port", pc.port)
            .put("fingerprint", pc.fingerprint).put("token", cipher.encrypt(token))
        save(entries().filter { it.optString("id") != pc.id } + entry)
        if (selected() == null) store.put(SELECTED, pc.id)
    }

    @Synchronized
    fun token(id: String): String? = entry(id)?.optString("token")?.let(cipher::decrypt)

    @Synchronized
    fun updateAddress(id: String, address: String) {
        val all = entries()
        all.find { it.optString("id") == id }?.put("address", address) ?: return
        save(all)
    }

    @Synchronized
    fun forget(id: String) {
        val rest = entries().filter { it.optString("id") != id }
        save(rest)
        if (store.get(SELECTED) == id) store.put(SELECTED, rest.firstOrNull()?.optString("id"))
    }

    /** The selected PC's id; null when none is paired. */
    @Synchronized
    fun selected(): String? = store.get(SELECTED)?.takeIf { entry(it) != null }

    @Synchronized
    fun select(id: String) {
        if (entry(id) != null) store.put(SELECTED, id)
    }

    private fun entry(id: String) = entries().find { it.optString("id") == id }

    private fun entries(): List<JSONObject> = try {
        val a = JSONArray(store.get(PCS) ?: "[]")
        (0 until a.length()).map { a.getJSONObject(it) }
    } catch (e: JSONException) {
        emptyList() // damaged: read as nothing paired
    }

    private fun save(all: List<JSONObject>) = store.put(PCS, JSONArray(all).toString())

    private companion object {
        const val PCS = "pcs"
        const val SELECTED = "pcSelected"
    }
}
