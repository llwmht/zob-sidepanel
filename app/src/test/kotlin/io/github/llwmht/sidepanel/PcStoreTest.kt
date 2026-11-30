package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class PcStoreTest {
    /** Reverses the text, so the plain token never appears in the raw store. */
    private class ReverseCipher : SecretCipher {
        override fun encrypt(plain: String) = "r:" + plain.reversed()
        override fun decrypt(stored: String) = stored.removePrefix("r:").reversed()
    }

    private val raw = MapStore()
    private val store = PcStore(raw, ReverseCipher())
    private fun pc(id: String) = PairedPc(id, "PC $id", "192.168.1.$id", 8771, "f".repeat(64))

    @Test
    fun storeKeepsTokenEncrypted() {
        store.add(pc("1"), "secret-token-1")
        assertFalse(raw.map.values.any { "secret-token-1" in it })
        assertEquals("secret-token-1", store.token("1"))
        assertEquals(listOf(pc("1")), store.list())
    }

    @Test
    fun firstPcIsSelected() {
        assertNull(store.selected())
        store.add(pc("1"), "a")
        store.add(pc("2"), "b")
        assertEquals("1", store.selected())
        store.select("2")
        assertEquals("2", store.selected())
    }

    @Test
    fun forgetSelectedSelectsNextOrNone() {
        store.add(pc("1"), "a")
        store.add(pc("2"), "b")
        store.forget("1")
        assertEquals("2", store.selected())
        assertNull(store.token("1"))
        store.forget("2")
        assertNull(store.selected())
        assertEquals(emptyList<PairedPc>(), store.list())
    }

    @Test
    fun pairingAgainReplacesTheEntry() {
        store.add(pc("1"), "old")
        store.add(pc("1").copy(name = "Renamed"), "new")
        assertEquals(listOf(pc("1").copy(name = "Renamed")), store.list())
        assertEquals("new", store.token("1"))
    }

    @Test
    fun updateAddressKeepsTheRest() {
        store.add(pc("1"), "a")
        store.updateAddress("1", "10.0.0.5")
        assertEquals(pc("1").copy(address = "10.0.0.5"), store.list().single())
        assertEquals("a", store.token("1"))
    }

    @Test
    fun damagedStoreReadsEmpty() {
        raw.map["pcs"] = "not json"
        assertEquals(emptyList<PairedPc>(), store.list())
        assertNull(store.selected())
    }
}
