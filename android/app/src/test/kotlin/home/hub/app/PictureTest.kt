package home.hub.app

import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class PictureTest {
    private val now = Instant.parse("2026-11-24T07:30:00Z")
    private val train = mapOf("leaves" to "08:02", "expected" to "08:02", "late" to 0, "delayed" to false, "cancelled" to false, "bus" to false, "platform" to "3")
    private val next = train + mapOf("state" to "ok", "way" to "out", "checked" to "07:30", "goes" to "2026-11-24T08:02:00Z", "onIt" to false, "platformWas" to null, "leaveBy" to "07:48", "before" to emptyList<String>(), "after" to listOf(train + mapOf("leaves" to "08:17", "expected" to "08:21", "late" to 4), train + mapOf("leaves" to "08:32", "expected" to "08:32")))
    private fun item(whenIs: String, title: String, till: String?, on: Boolean = false) = mapOf("kind" to "event", "title" to title, "when" to whenIs, "on" to on, "till" to till)
    private val today = mapOf("state" to "ok", "items" to listOf(item("09:30", "Stand-up", "2026-11-24T09:45:00Z"), item("11:00", "Planning", "2026-11-24T12:00:00Z")), "more" to 0, "tomorrow" to "08:15 Dentist")
    private val whole = mapOf("at" to "2026-11-24T07:30:00.000Z", "day" to "2026-11-24", "again" to 120, "hidden" to null, "talk" to true, "off" to null, "train" to next, "today" to today)
    private fun known(fields: Map<String, Any?> = whole, at: Instant = now, trouble: Trouble? = null) = Known(answerFrom(fields), at, trouble)
    private fun after(minutes: Long) = now.plusSeconds(minutes * 60)

    @Test
    fun `an ordinary morning`() {
        val picture = pictureOf(known(), now)
        assertEquals(Top("Next train", "08:02", "On time", Tone.GOOD, true, "3", null, "Leave by 07:48", "Then 08:21 (4 late), 08:32", "On time", Page.TRAIN), picture.top)
        assertEquals(listOf(Row("09:30", "Stand-up", false), Row("11:00", "Planning", false)), picture.rows)
        assertEquals(listOf("Today", "Tomorrow: 08:15 Dentist", "Updated 07:30", false, true), listOf(picture.head, picture.tail, picture.foot, picture.old, picture.talk))
    }

    @Test
    fun `late, delayed, cancelled and a moved platform all say so`() {
        fun top(vararg more: Pair<String, Any?>) = pictureOf(known(whole + ("train" to next + more)), now).top
        val late = top("expected" to "08:09", "late" to 7, "platform" to "4", "platformWas" to "3")
        assertEquals(listOf("08:09", "7 min late, was 08:02", Tone.LATE, "4", "3"), listOf(late.big, late.words, late.tone, late.platform, late.moved))
        assertEquals("Delayed, no new time yet" to Tone.LATE, top("delayed" to true, "expected" to null, "late" to null).let { it.words to it.tone })
        assertEquals("Cancelled" to Tone.BAD, top("cancelled" to true, "expected" to null, "late" to null).let { it.words to it.tone })
        assertEquals("No live time yet" to Tone.QUIET, top("expected" to null, "late" to null).let { it.words to it.tone })
        assertEquals("08:02 cancelled. Then 08:21 (4 late), 08:32", top("before" to listOf("08:02")).more)
        assertNull(top("platformWas" to "3").moved)
        val waiting = pictureOf(known(whole + ("train" to next + mapOf("delayed" to true, "expected" to null, "late" to null)), at = after(50)), after(50)).top
        assertEquals("08:02" to "Delayed, no new time yet", waiting.big to waiting.words)
    }

    @Test
    fun `leave by turns into leave now, and midnight doesn't confuse it`() {
        assertEquals("Leave now", pictureOf(known(at = after(18)), after(18)).top.leave)
        assertEquals("Leave by 07:48", pictureOf(known(at = after(17)), after(17)).top.leave)
        assertEquals(20, minutesFrom(Instant.parse("2026-11-24T23:50:00Z"), "00:10"))
        assertEquals(-20, minutesFrom(Instant.parse("2026-11-24T00:10:00Z"), "23:50"))
        assertEquals(30, minutesFrom(Instant.parse("2026-07-24T07:30:00Z"), "09:00"))
    }

    @Test
    fun `old news never looks new`() {
        val soon = pictureOf(known(trouble = Trouble.SIGNAL), after(5))
        assertEquals("No signal, from 07:30" to true, soon.foot to soon.old)
        assertEquals("On time", soon.top.words)
        val later = pictureOf(known(trouble = Trouble.HUB), after(12))
        assertEquals("No answer, from 07:30", later.foot)
        assertEquals(Top("Next train", "08:02", "At 07:30: on time", Tone.QUIET, true, more = "Not checked since then", opens = Page.TRAIN), later.top)
        val asleep = pictureOf(known(), after(25))
        assertEquals(Triple("From 07:30", true, "At 07:30: on time"), Triple(asleep.foot, asleep.old, asleep.top.words))
        val gone = pictureOf(known(trouble = Trouble.SIGNAL), after(40))
        assertEquals("Not sure" to "The 08:02 has gone by now", gone.top.big to gone.top.words)
        assertNull(gone.top.platform)
    }

    @Test
    fun `yesterday's day is never shown as today's, and what's over goes`() {
        val nextDay = pictureOf(known(trouble = Trouble.SIGNAL), Instant.parse("2026-11-25T07:30:00Z"))
        assertEquals(Triple("Wednesday 25 November", "Not sure", emptyList<Row>()), Triple(nextDay.top.kick, nextDay.top.big, nextDay.rows))
        val ten = Instant.parse("2026-11-24T10:00:00Z")
        assertEquals(listOf("Planning"), pictureOf(known(at = ten), ten).rows.map(Row::title))
        val backwards = pictureOf(known(at = after(60)), now)
        assertTrue("a phone whose clock went back doesn't trust it", backwards.old)
    }

    @Test
    fun `on a day with no train today gets the space`() {
        val picture = pictureOf(known(whole + ("train" to null)), now)
        assertEquals(Top("Tuesday 24 November", "09:30", "Stand-up", Tone.PLAIN, clock = true, opens = Page.TODAY), picture.top)
        assertEquals(listOf("Planning"), picture.rows.map(Row::title))
        val holiday = pictureOf(known(whole + mapOf("train" to null, "off" to "Christmas Day", "today" to today + mapOf("items" to emptyList<Any>()))), now)
        assertEquals(listOf("Christmas Day", "Nothing on", "Tomorrow: 08:15 Dentist", null), listOf(holiday.top.kick, holiday.top.big, holiday.top.words, holiday.tail))
        val conference = pictureOf(known(whole + mapOf("train" to null, "today" to today + mapOf("items" to listOf(item("All day", "Conference", null))))), now)
        assertEquals(listOf("All day", "Conference", emptyList<Row>()), listOf(conference.top.big, conference.top.words, conference.rows))
        assertEquals("Nothing else today", pictureOf(known(whole + ("today" to today + mapOf("items" to emptyList<Any>()))), now).head)
    }

    @Test
    fun `guests, a lockdown and an ended login show nothing private`() {
        val hiding = whole + mapOf("hidden" to "guest", "train" to null, "today" to null)
        val pictures = listOf(pictureOf(known(hiding), now), pictureOf(known(hiding + ("hidden" to "lockdown")), now), pictureOf(known(hiding + ("hidden" to "something new")), now), pictureOf(known(trouble = Trouble.LOGIN), now))
        assertEquals(listOf("Guests are here", "Locked down", "Locked down", "Log in"), pictures.map { it.top.big })
        pictures.forEach { assertFalse(it.toString(), listOf("08:02", "Stand-up", "Dentist").any(it.toString()::contains)) }
        assertTrue(pictures.none(Picture::talk))
        val sneaky = pictureOf(known(whole + ("hidden" to "guest")), now)
        assertFalse(sneaky.toString().contains("Stand-up"))
    }

    @Test
    fun `boards with nothing on them and ones that fail`() {
        fun top(train: Map<String, Any?>) = pictureOf(known(whole + ("train" to train)), now).top
        val none = mapOf("state" to "none", "way" to "home", "cancelled" to emptyList<String>(), "last" to "23:10", "gone" to false)
        assertEquals("None for now" to "The last one is at 23:10", top(none).let { it.big to it.words })
        assertEquals("None left" to "The last one went at 23:10", top(none + ("gone" to true)).let { it.big to it.words })
        assertEquals(Triple("Cancelled", "17:34, 17:49 and 18:04, with nothing after yet", Tone.BAD), top(none + ("cancelled" to listOf("17:34", "17:49", "18:04"))).let { Triple(it.big, it.words, it.tone) })
        assertEquals("No answer" to "From the trains since 07:12", top(mapOf("state" to "failed", "checked" to "07:12")).let { it.big to it.words })
        assertEquals("Your calendar didn\u2019t answer", pictureOf(known(whole + ("today" to today + ("state" to "failed"))), now).tail)
    }

    @Test
    fun `an answer in a shape it doesn't know is refused whole`() {
        listOf(whole - "day", whole - "again", whole + ("train" to next - "leaves"), whole + ("train" to next + ("goes" to "soon")), whole + ("train" to mapOf("state" to "new")), whole + ("today" to today - "items")).forEach {
            assertThrows(BadAnswer::class.java) { answerFrom(it) }
        }
        assertEquals(listOf(60, 1800), listOf(1, 999_999).map { answerFrom(whole + ("again" to it)).again })
    }

    @Test
    fun `before the first answer it says what it's doing`() {
        assertEquals("One moment", pictureOf(Known(null, null, null), now).top.big)
        assertEquals("No signal. It asks again by itself", pictureOf(Known(null, null, Trouble.SIGNAL), now).top.words)
    }

    @Test
    fun `before Android 13 a widget is drawn for upright and for sideways, and one that says no size gets the usual one`() {
        assertEquals((150 to 200) to (310 to 95), oldSizes(leastWide = 150, mostWide = 310, leastTall = 95, mostTall = 200))
        assertEquals((270 to 190) to (270 to 190), oldSizes(0, 0, 0, 0))
        assertEquals((150 to 200) to (270 to 190), oldSizes(leastWide = 150, mostWide = 0, leastTall = 95, mostTall = 200))
    }

    @Test
    fun `there's room for the train first, then the day, and nothing is squeezed in`() {
        val picture = samplePicture
        assertEquals(Room(foot = false, kick = true, leave = true, secondLine = false, more = false, head = false, rows = 0, tail = false), roomFor(310, 95, 1f, picture))
        assertEquals(Room(foot = true, kick = true, leave = true, secondLine = false, more = false, head = false, rows = 2, tail = false), roomFor(310, 200, 1f, picture))
        assertEquals(Room(foot = true, kick = true, leave = true, secondLine = false, more = true, head = true, rows = 3, tail = true), roomFor(310, 310, 1f, picture))
        assertEquals(Room(foot = false, kick = true, leave = false, secondLine = false, more = false, head = false, rows = 0, tail = false), roomFor(150, 95, 1f, picture))
        assertFalse("one row that short says when it's from in place of the words", roomFor(310, 85, 1f, picture).kick)
        assertEquals(Room(foot = true, kick = true, leave = true, secondLine = false, more = false, head = false, rows = 2, tail = false), roomFor(150, 200, 1f, picture))
        assertEquals(Room(foot = true, kick = false, leave = true, secondLine = false, more = false, head = false, rows = 0, tail = false), roomFor(310, 200, 1.5f, picture))
    }
}
