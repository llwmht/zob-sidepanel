package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChargeControllerTest {
    private val k1 = KNOWN_CHARGE_SWITCHES[0]

    /** Every listed file exists unless [exists] says otherwise; `id` answers root; `cat current_now` asks [current]. */
    private class FakeShell(
        var exists: (String) -> Boolean = { true },
        var current: () -> String? = { "-900" },
        var root: Boolean = true,
        /** After running this command, root goes away. */
        var dieAfter: String? = null,
    ) : Shell {
        val commands = ArrayList<String>()
        override fun run(cmd: String): String? {
            if (!root) return null
            commands += cmd
            if (cmd == dieAfter) root = false
            return when {
                cmd == "id" -> "uid=0(root) gid=0(root)"
                cmd.startsWith("test -e ") -> if (exists(cmd.substringAfter("'").substringBefore("'"))) "y" else ""
                cmd.startsWith("cat ") -> current()
                else -> ""
            }
        }
        val writes get() = commands.filter { it.startsWith("echo ") }
    }

    private fun write(sw: ChargeSwitch, on: Boolean) = "echo '${if (on) sw.on else sw.off}' > '${sw.path}'"

    private fun controller(shell: Shell, store: MapStore = MapStore(), api: Long? = null, su: Boolean = true) =
        ChargeController(shell, store, { api }, {}, { su })

    private fun limitedK1(last: String? = null) = MapStore().apply {
        map["enabled"] = "1"; map["switch"] = k1.path
        if (last != null) map["last"] = last
    }

    @Test fun holdsAtStop() {
        val shell = FakeShell()
        val c = controller(shell, limitedK1())
        c.onBattery(60, true)
        assertEquals(write(k1, false), shell.writes.last())
        assertEquals("Now: held (charger off)", c.state())
    }

    @Test fun replugWhileHeldWritesOffAgain() {
        val shell = FakeShell()
        val c = controller(shell, limitedK1())
        c.onBattery(60, true)
        c.onBattery(59, true)
        assertEquals(listOf(write(k1, false), write(k1, false)), shell.writes)
    }

    @Test fun resumesAtResume() {
        val shell = FakeShell()
        val c = controller(shell, limitedK1())
        c.onBattery(60, true)
        c.onBattery(55, true)
        assertEquals(write(k1, true), shell.writes.last())
        assertEquals("Now: charging", c.state())
    }

    @Test fun resumesSavedDecisionAfterRestart() {
        val shell = FakeShell()
        controller(shell, limitedK1(last = "off")).onBattery(57, true)
        assertEquals(listOf(write(k1, false)), shell.writes)
    }

    @Test fun tickRewritesOnlyWhilePlugged() {
        val shell = FakeShell()
        val c = controller(shell, limitedK1())
        c.tick() // no broadcast yet
        c.onBattery(60, true)
        c.tick()
        c.onBattery(60, false)
        c.tick()
        assertEquals(3, shell.writes.size)
    }

    @Test fun turningOffWritesOnOnce() {
        val shell = FakeShell()
        val c = controller(shell, limitedK1())
        c.onBattery(60, true)
        c.setEnabled(false)
        c.onBattery(70, true)
        assertEquals(listOf(write(k1, false), write(k1, true)), shell.writes)
        assertEquals("Limit off", c.state())
    }

    @Test fun turningOnAppliesAtOnce() {
        val shell = FakeShell()
        val c = controller(shell, MapStore().apply { map["switch"] = k1.path })
        c.onBattery(61, true)
        assertTrue(shell.writes.isEmpty())
        c.setEnabled(true)
        assertEquals(listOf(write(k1, false)), shell.writes)
    }

    @Test fun startWithLimitOffRestoresCharging() {
        val shell = FakeShell()
        controller(shell, MapStore().apply { map["switch"] = k1.path }).onStart()
        assertEquals(listOf(write(k1, true)), shell.writes)
    }

    @Test fun startWithoutSwitchTouchesNothing() {
        val shell = FakeShell()
        controller(shell).onStart()
        assertTrue(shell.commands.isEmpty())
    }

    @Test fun missingSwitchFileWritesNothing() {
        val shell = FakeShell(exists = { false })
        val c = controller(shell, limitedK1())
        c.onBattery(60, true)
        assertTrue(shell.writes.isEmpty())
        assertEquals("Switch not found, find it again", c.state())
    }

    @Test fun rootRefusedShowsState() {
        val c = controller(FakeShell(root = false), limitedK1(), su = true)
        c.onBattery(60, true)
        assertEquals("Root access was refused", c.state())
        assertEquals("Root access was refused", c.detect(50, true))
        assertEquals("Root not available", controller(FakeShell(root = false), su = false).detect(50, true))
    }

    @Test fun thresholdsAreCheckedAndKept() {
        val store = MapStore()
        val c = controller(FakeShell(), store)
        assertEquals(60, c.stop); assertEquals(55, c.resume)
        assertFalse(c.setThresholds(60, 58))
        assertEquals(60, c.stop); assertEquals(55, c.resume)
        assertTrue(c.setThresholds(80, 70))
        assertEquals(80, controller(FakeShell(), store).stop)
        assertEquals(70, controller(FakeShell(), store).resume)
    }

    @Test fun detectNeedsPluggedAndBelow95() {
        val shell = FakeShell()
        val c = controller(shell)
        assertEquals("Plug in the charger to test", c.detect(50, false))
        assertEquals("Charge the battery below 95 % to test", c.detect(96, true))
        assertTrue(shell.writes.isEmpty())
    }

    @Test fun detectFindsTheSwitchThatFlipsTheCurrent() {
        val third = KNOWN_CHARGE_SWITCHES[2]
        val shell = FakeShell(exists = { it == third.path })
        shell.current = { if (shell.writes.lastOrNull() == write(third, false)) "300" else "-900" }
        val store = MapStore()
        val c = controller(shell, store)
        assertEquals("Found: ${third.label}", c.detect(50, true))
        assertEquals(third.path, store.map["switch"])
        assertEquals(write(third, true), shell.writes.last())
        assertEquals(third, c.switch)
    }

    @Test fun detectionTurnsSavedSwitchOnFirst() {
        val shell = FakeShell()
        val c = controller(shell, limitedK1())
        c.onBattery(60, true)
        shell.commands.clear()
        c.detect(60, true)
        assertEquals(write(k1, true), shell.writes.first())
    }

    @Test fun noSwitchWorks() {
        val shell = FakeShell(current = { "-900" })
        val c = controller(shell)
        assertEquals("No known switch works on this device", c.detect(50, true))
        for (sw in KNOWN_CHARGE_SWITCHES) assertEquals(write(sw, true), shell.writes.last { it.endsWith("'${sw.path}'") })
    }

    @Test fun aShiftThatDoesNotRepeatFails() {
        val shell = FakeShell(exists = { it == k1.path })
        // Only the first cut moves the current: drift, not the switch.
        shell.current = { if (shell.writes.lastOrNull() == write(k1, false) && shell.writes.count { it == write(k1, false) } == 1) "300" else "-900" }
        assertEquals("No known switch works on this device", controller(shell).detect(50, true))
    }

    @Test fun turningOffWithRootGoneRetriesLater() {
        val shell = FakeShell(root = false)
        val c = controller(shell, limitedK1(last = "off"))
        c.setEnabled(false)
        assertEquals("Root access was refused", c.state())
        shell.root = true
        c.onBattery(70, true)
        c.onBattery(70, true)
        assertEquals(listOf(write(k1, true)), shell.writes)
        assertEquals("Limit off", c.state())
    }

    @Test fun startRestoreRetriesLater() {
        val shell = FakeShell(root = false)
        val c = controller(shell, MapStore().apply { map["switch"] = k1.path })
        c.onStart()
        shell.root = true
        c.onBattery(70, false)
        assertEquals(listOf(write(k1, true)), shell.writes)
    }

    @Test fun detectionRestoreRetriesLater() {
        val shell = FakeShell(exists = { it == k1.path }, dieAfter = write(k1, false))
        val c = controller(shell)
        c.detect(50, true)
        shell.root = true
        shell.commands.clear()
        c.onBattery(50, true)
        assertEquals(listOf(write(k1, true)), shell.writes)
    }

    @Test fun driftingCurrentFails() {
        var n = 0L
        val shell = FakeShell(exists = { it == k1.path }, current = { (n++ * 100).toString() })
        assertEquals("No known switch works on this device", controller(shell).detect(50, true))
    }

    @Test fun raisingStopWhileHeldResumes() {
        val shell = FakeShell()
        val c = controller(shell, limitedK1())
        c.onBattery(60, true)
        assertTrue(c.setThresholds(70, 55))
        assertEquals(write(k1, true), shell.writes.last())
        assertEquals("Now: charging", c.state())
        assertTrue(c.setThresholds(50, 45))
        assertEquals(write(k1, false), shell.writes.last())
    }

    @Test fun noCurrentReading() {
        val shell = FakeShell(current = { null })
        assertEquals("No current reading on this device: the test cannot run", controller(shell, api = null).detect(50, true))
        assertEquals(write(k1, true), shell.writes.last())
    }

    @Test fun apiCurrentIsTheFallback() {
        val shell = FakeShell(exists = { it == k1.path }, current = { null })
        // The fake API reading flips while the off value is written.
        val api = { if (shell.writes.lastOrNull() == write(k1, false)) 300L else -900L }
        val c = ChargeController(shell, MapStore(), api, {}, { true })
        assertEquals("Found: ${k1.label}", c.detect(50, true))
    }
}
