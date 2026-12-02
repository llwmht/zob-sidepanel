package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChargeLimitTest {
    @Test fun decisionAtBoundsAndMemory() {
        assertFalse(chargeDecision(60, 60, 55, true))
        assertTrue(chargeDecision(55, 60, 55, false))
        assertFalse(chargeDecision(57, 60, 55, false))
        assertTrue(chargeDecision(57, 60, 55, true))
        assertTrue(chargeDecision(57, 60, 55, null))
    }

    @Test fun thresholdChecks() {
        assertTrue(validThresholds(60, 55))
        assertTrue(validThresholds(100, 20))
        assertFalse(validThresholds(60, 56))
        assertFalse(validThresholds(100, 100))
        assertFalse(validThresholds(19, 10))
        assertFalse(validThresholds(101, 60))
    }

    @Test fun switchWorksEitherSign() {
        assertTrue(switchWorks(listOf(-900_000, -1_000_000), listOf(300_000, 280_000))) // K1: µA, negative while charging
        assertTrue(switchWorks(listOf(800, 900), listOf(-250, -300))) // mA, positive while charging
    }

    @Test fun switchThatDoesNothingFails() = assertFalse(switchWorks(listOf(-900, -950), listOf(-880, -900)))

    @Test fun nearZeroBaselineFails() = assertFalse(switchWorks(listOf(3, -2, 4), listOf(-300)))

    @Test fun emptyReadingsFail() {
        assertFalse(switchWorks(emptyList(), listOf(-300)))
        assertFalse(switchWorks(listOf(-900), emptyList()))
    }

    @Test fun knownListStartsWithTheShield() = assertEquals(
        "/sys/devices/platform/7000c400.i2c/i2c-1/1-006b/charging_state", KNOWN_CHARGE_SWITCHES.first().path,
    )
}
