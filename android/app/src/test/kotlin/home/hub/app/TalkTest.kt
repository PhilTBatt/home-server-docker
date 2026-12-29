package home.hub.app

import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TalkTest {
    private fun wav(sound: ByteArray, rate: Int = 24_000, bits: Int = 16, extra: ByteArray = ByteArray(0)): ByteArray {
        val all = ByteBuffer.allocate(44 + (if (extra.isEmpty()) 0 else 8 + extra.size) + sound.size).order(ByteOrder.LITTLE_ENDIAN)
        all.put("RIFF".toByteArray()).putInt(all.capacity() - 8).put("WAVE".toByteArray())
        all.put("fmt ".toByteArray()).putInt(16).putShort(1).putShort(1).putInt(rate).putInt(rate * bits / 8).putShort((bits / 8).toShort()).putShort(bits.toShort())
        if (extra.isNotEmpty()) all.put("LIST".toByteArray()).putInt(extra.size).put(extra)
        return all.put("data".toByteArray()).putInt(sound.size).put(sound).array()
    }

    @Test
    fun `his voice is read from a WAV, past anything else in it`() {
        val sound = byteArrayOf(1, 2, 3, 4)
        listOf(wav(sound), wav(sound, extra = ByteArray(10))).forEach {
            val read = wavFrom(it)!!
            assertEquals(24_000 to 1, read.rate to read.channels)
            assertArrayEquals(sound, read.sound)
        }
    }

    @Test
    fun `a broken WAV is silence, never a crash`() {
        val good = wav(byteArrayOf(1, 2, 3, 4))
        for (cut in good.indices) wavFrom(good.copyOf(cut))
        listOf(ByteArray(0), "not a wav at all".toByteArray(), wav(ByteArray(4), rate = 1), wav(ByteArray(4), bits = 8)).forEach { assertNull(wavFrom(it)) }
        val lying = good.copyOf().also { ByteBuffer.wrap(it).order(ByteOrder.LITTLE_ENDIAN).putInt(16, Int.MAX_VALUE) }
        assertNull(wavFrom(lying))
    }

    @Test
    fun `it stops at the hub's own limit`() {
        assertEquals(16_000 * 2 * 30, TALK_MOST_BYTES)
    }

    @Test
    fun `quiet is quiet and loud is loud`() {
        assertEquals(0f, loudness(ByteArray(200), 200), 0f)
        assertEquals(0f, loudness(ByteArray(0), 0), 0f)
        assertEquals(1f, loudness(ByteArray(200) { 0x7f }, 200), 0f)
    }

    @Test
    fun `it follows an answer to the end, and only then stops`() {
        fun answer(state: String, voices: Int = 0, coming: Boolean = false) = talkAnswerFrom(mapOf("state" to state, "voices" to voices, "voiceComing" to coming, "asks" to 2))!!
        assertFalse(isOver(answer("waiting"), 0))
        assertFalse(isOver(answer("asking"), 0))
        assertFalse(isOver(answer("answered", coming = true), 0))
        assertFalse(isOver(answer("answered", voices = 2), 1))
        assertTrue(isOver(answer("answered", voices = 2), 2))
        assertTrue(isOver(answer("failed"), 0))
        assertEquals(2, answer("asking").asks)
        assertNull(talkAnswerFrom(emptyMap<String, Any>()))
    }
}
