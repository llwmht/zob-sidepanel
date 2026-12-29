package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StartGuardTest {
    private val store = object : CountStore { override var unfinished = 0 }
    private val guard = StartGuard(store)

    @Test fun firstStartIsNormal() = assertFalse(guard.begin())

    @Test fun oneUnfinishedStartIsTriedAgain() {
        guard.begin()
        assertFalse(guard.begin())
    }

    @Test fun twoUnfinishedStartsMakeTheNextSafe() {
        guard.begin(); guard.begin()
        assertTrue(guard.begin())
    }

    @Test fun healthyStartForgetsAnEarlierFailure() {
        guard.begin(); guard.begin(); guard.confirmHealthy()
        guard.begin()
        assertFalse(guard.begin())
    }

    @Test fun safeModeStaysUntilReset() {
        guard.begin(); guard.begin(); guard.begin()
        assertTrue(guard.begin())
    }

    @Test fun orderlyStopBeforeHealthyIsNotAFailure() {
        guard.begin()
        repeat(3) { assertFalse(guard.begin()); guard.stopOrderly() }
        assertEquals(1, store.unfinished) // the first one still counts
    }

    @Test fun orderlyStopKeepsSafeMode() {
        guard.begin(); guard.begin(); guard.begin(); guard.stopOrderly()
        assertTrue(guard.begin())
    }

    @Test fun orderlyStopAfterHealthyLeavesZero() {
        guard.begin(); guard.confirmHealthy(); guard.stopOrderly()
        assertEquals(0, store.unfinished)
    }

    @Test fun resetLeavesSafeMode() {
        guard.begin(); guard.begin(); guard.begin(); guard.reset()
        assertFalse(guard.begin())
    }
}
