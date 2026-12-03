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

    @Test fun cutShiftEitherSign() {
        assertEquals(1, cutShift(listOf(-900_000, -1_000_000), listOf(300_000, 280_000))) // K1: µA, negative while charging
        assertEquals(-1, cutShift(listOf(800, 900), listOf(-250, -300))) // mA, positive while charging
    }

    // Measured on the owner's K1 on a weak USB charger: the battery barely charges, so no sign change.
    @Test fun cutShiftOnAWeakCharger() =
        assertEquals(1, cutShift(listOf(40_000, 80_000, -40_000, -40_000, -40_000), listOf(120_000, 120_000, 120_000, 120_000, 120_000)))

    // Measured in the app on the K1: one reading right after the button press, while the screen redrew.
    @Test fun oneOutlierPerSideIsIgnored() {
        assertEquals(1, cutShift(listOf(200_000, 40_000, 40_000, 40_000, 40_000), listOf(120_000, 120_000, 120_000, 120_000, 120_000)))
        assertEquals(1, cutShift(listOf(0, -40_000, 0, -40_000, 0), listOf(120_000, -50_000, 120_000, 120_000, 120_000)))
    }

    @Test fun twoOutliersAreNoShift() =
        assertEquals(0, cutShift(listOf(200_000, 150_000, 40_000, 40_000, 40_000), listOf(120_000, 120_000, 120_000, 120_000, 120_000)))

    @Test fun overlappingReadingsAreNoShift() = assertEquals(0, cutShift(listOf(-900, -950), listOf(-880, -960)))

    @Test fun tinyShiftIsNoShift() = assertEquals(0, cutShift(listOf(0, 1), listOf(5, 6)))

    @Test fun emptyReadingsAreNoShift() {
        assertEquals(0, cutShift(emptyList(), listOf(-300)))
        assertEquals(0, cutShift(listOf(-900), emptyList()))
    }

    @Test fun knownListStartsWithTheShield() = assertEquals(
        "/sys/devices/platform/7000c400.i2c/i2c-1/1-006b/charging_state", KNOWN_CHARGE_SWITCHES.first().path,
    )
}
