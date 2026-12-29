package home.hub.app

import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveWordsTest {
    private val now = Instant.parse("2026-11-24T08:12:00Z")
    private val train = mapOf("state" to "ok", "way" to "out", "checked" to "08:12", "goes" to "2026-11-24T08:09:00Z", "onIt" to true, "platformWas" to null, "leaveBy" to null, "before" to emptyList<String>(), "after" to emptyList<Any>(), "leaves" to "08:02", "expected" to "08:09", "late" to 7, "delayed" to false, "cancelled" to false, "bus" to false, "platform" to "4")
    private val change = mapOf("at" to "Northgate", "leaves" to "08:35", "platform" to "2", "tight" to false, "missed" to false, "bus" to false)
    private val ride = mapOf("next" to mapOf("name" to "Ashby", "time" to "08:22"), "arrives" to "08:52", "late" to 9, "along" to 0.3, "change" to change)
    private val whole = mapOf("day" to "2026-11-24", "again" to 60, "hidden" to null, "talk" to true, "off" to null, "train" to train, "ride" to ride, "today" to null)
    private fun live(fields: Map<String, Any?> = whole, later: Long = 0, trouble: Trouble? = null) = liveOf(Known(answerFrom(fields), now, trouble), now.plusSeconds(later))

    @Test
    fun `on the train it's the next stop, how late, when he's there and the change`() {
        val words = live()!!
        assertEquals("Next stop Ashby, 08:22", words.title)
        assertEquals("9 min late. There at 08:52. Change at Northgate for the 08:35, platform 2", words.text)
        assertEquals(listOf("08:52", "Updated 08:12", 0.3), listOf(words.chip, words.foot, words.along))
        val unseen = live(whole + ("ride" to ride + mapOf("next" to null, "late" to null, "along" to null, "change" to null)))!!
        assertEquals("You\u2019re there at 08:52" to "Left 7 min late", unseen.title to unseen.text)
    }

    @Test
    fun `before it goes it's the platform and the time`() {
        fun words(vararg more: Pair<String, Any?>) = live(whole + mapOf("train" to train + ("onIt" to false) + more, "ride" to ride + ("next" to null)))!!
        assertEquals("08:09 from platform 4" to "Plat 4", words().let { it.title to it.chip })
        assertEquals("08:09, no platform yet" to "08:09", words("platform" to null).let { it.title to it.chip })
        assertEquals("The 08:02 is delayed", words("delayed" to true, "expected" to null, "late" to null, "platform" to null).title)
        assertNull(words().along)
        assertEquals("08:02 and 08:05 cancelled. 7 min late", words("leaves" to "08:17", "before" to listOf("08:02", "08:05")).text.substringBefore(". There"))
    }

    @Test
    fun `a change he may miss says so`() {
        val words = live(whole + ("ride" to ride + ("change" to change + mapOf("tight" to true, "missed" to true))))!!
        assertTrue(words.text.endsWith("You may miss the 08:35, platform 2, at Northgate"))
    }

    @Test
    fun `trains that don't answer leave the last words up till they run out, but not for guests or once logged out`() {
        val failed = whole + mapOf("train" to mapOf("state" to "failed", "checked" to "08:10"), "ride" to null)
        fun keeps(fields: Map<String, Any?>, trouble: Trouble? = null) = keepsShowing(Known(answerFrom(fields), now, trouble))
        assertTrue(keeps(failed))
        assertFalse(keeps(failed, Trouble.LOGIN))
        assertFalse(keeps(failed + ("hidden" to "guest")))
        assertFalse(keeps(whole))
    }

    @Test
    fun `old news says so, and then it goes`() {
        assertEquals("Not checked since 08:12", live(later = 300, trouble = Trouble.SIGNAL)!!.foot)
        assertNull(live(later = 600))
        assertNull(live(later = 600, trouble = Trouble.SIGNAL))
        assertNull(live(later = -60))
    }

    @Test
    fun `it's never there for guests, in a lockdown, once logged out, or off the way`() {
        assertNull(live(whole + ("hidden" to "guest")))
        assertNull(live(whole + ("hidden" to "lockdown")))
        assertNull(live(trouble = Trouble.LOGIN))
        assertNull(live(whole + ("ride" to null)))
        assertNull(live(whole + ("train" to null)))
    }

    @Test
    fun `swiped away stays away, but one that ran out can come back`() {
        val goesAt = live()!!.goesAt
        assertTrue(wasDismissed(now.plusSeconds(60), goesAt))
        assertFalse(wasDismissed(goesAt, goesAt))
        assertFalse(live()!!.train == live(whole + ("train" to train + ("leaves" to "08:17")))!!.train)
    }
}
