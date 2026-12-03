package io.github.llwmht.sidepanel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream

class RootShellTest {
    /** A `su` that prints [stdout] and then ends: an empty one is a refused grant. */
    private class FakeSu(stdout: String) : Process() {
        private val input = ByteArrayInputStream(stdout.toByteArray())
        override fun getOutputStream(): OutputStream = ByteArrayOutputStream()
        override fun getInputStream(): InputStream = input
        override fun getErrorStream(): InputStream = ByteArrayInputStream(ByteArray(0))
        override fun waitFor() = 0
        override fun exitValue() = 0
        override fun destroy() {}
    }

    private var now = 0L
    private var starts = 0

    private fun shell(vararg outputs: String) = RootShell({ now }, { FakeSu(outputs[minOf(starts++, outputs.size - 1)]) })

    @Test fun answersUpToTheMarker() =
        assertEquals("uid=0(root)", shell("uid=0(root)\n__sidepanel_done__\n").run("id"))

    @Test fun aRefusalStartsSuOnceAndBacksOffLonger() {
        val sh = shell("")
        assertNull(sh.run("id"))
        assertEquals(1, starts)
        now = 59_000
        assertNull(sh.run("id"))
        assertEquals(1, starts)
        now = 61_000
        assertNull(sh.run("id"))
        assertEquals(2, starts)
        now = 61_000 + 119_000
        assertNull(sh.run("id"))
        assertEquals(2, starts)
        now = 61_000 + 121_000
        sh.run("id")
        assertEquals(3, starts)
    }

    @Test fun aShellThatDiesAfterAnsweringIsOpenedAgainAtOnce() {
        val sh = shell("a\n__sidepanel_done__\n", "b\n__sidepanel_done__\n")
        assertEquals("a", sh.run("x"))
        assertEquals("b", sh.run("y"))
        assertEquals(2, starts)
    }
}
