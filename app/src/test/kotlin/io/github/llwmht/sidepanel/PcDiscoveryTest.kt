package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PcDiscoveryTest {
    @Test
    fun hostPortParsed() {
        assertEquals("192.168.1.10" to 8771, parseHostPort(" 192.168.1.10 "))
        assertEquals("desk.local" to 9000, parseHostPort("desk.local:9000"))
        assertEquals("a" to 1, parseHostPort("a:1"))
    }

    @Test
    fun badAddressesRefused() {
        for (s in listOf("", ":8771", "desk:0", "desk:65536", "desk:", "-desk", "desk/x", "desk?a", "user@desk", "fe80::1", "a b", "desk:80:80")) {
            assertNull(s, parseHostPort(s))
        }
    }

    @Test
    fun burstsAtMostEveryFiveMinutes() {
        assertTrue(burstAllowed(null, 0))
        assertFalse(burstAllowed(1000, 1000 + 5 * 60 * 1000 - 1))
        assertTrue(burstAllowed(1000, 1000 + 5 * 60 * 1000))
    }
}
