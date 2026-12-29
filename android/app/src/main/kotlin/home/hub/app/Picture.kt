package home.hub.app

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

enum class Tone { GOOD, LATE, BAD, PLAIN, QUIET }

enum class Trouble { SIGNAL, HUB, LOGIN }

data class Known(val answer: Answer?, val at: Instant?, val trouble: Trouble?)

data class Top(
    val kick: String,
    val big: String,
    val words: String,
    val tone: Tone = Tone.QUIET,
    val clock: Boolean = false,
    val platform: String? = null,
    val moved: String? = null,
    val leave: String? = null,
    val more: String? = null,
    val short: String? = null,
    val opens: Page = Page.HOME,
)

data class Row(val time: String, val title: String, val on: Boolean)

data class Picture(
    val top: Top,
    val head: String? = null,
    val rows: List<Row> = emptyList(),
    val more: Int = 0,
    val tail: String? = null,
    val foot: String = "",
    val old: Boolean = false,
    val talk: Boolean = false,
)

val london: ZoneId = ZoneId.of("Europe/London")
val liveFor: Duration = Duration.ofMinutes(10)
private val clock = DateTimeFormatter.ofPattern("HH:mm", Locale.UK).withZone(london)
private val dayWords = DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.UK)

fun minutesFrom(now: Instant, time: String): Int {
    val (hour, minute) = time.split(":").map(String::toInt)
    val here = now.atZone(london)
    val gap = hour * 60 + minute - (here.hour * 60 + here.minute)
    return if (gap < -720) gap + 1440 else if (gap > 720) gap - 1440 else gap
}

private fun running(train: Train): String = when {
    train.cancelled -> "Cancelled"
    train.delayed -> "Delayed, no new time yet"
    train.late == null -> "No live time yet"
    train.late > 0 -> "${train.late} min late, was ${train.leaves}"
    train.late < 0 -> "${-train.late} min early, was ${train.leaves}"
    else -> "On time"
}

private fun toneOf(train: Train): Tone = when {
    train.cancelled -> Tone.BAD
    train.delayed || (train.late ?: 0) > 0 -> Tone.LATE
    train.late == null -> Tone.QUIET
    else -> Tone.GOOD
}

private fun oneOf(train: Train): String = when {
    train.cancelled -> "${train.leaves} cancelled"
    train.delayed -> "${train.leaves} delayed"
    (train.late ?: 0) > 0 && train.expected != null -> "${train.expected} (${train.late} late)"
    else -> train.leaves
}

fun andWords(words: List<String>): String = if (words.size < 2) words.joinToString() else "${words.dropLast(1).joinToString()} and ${words.last()}"

private fun othersOf(next: Trains.Next): String? {
    val before = if (next.before.isEmpty()) null else "${andWords(next.before)} cancelled"
    val after = if (next.after.isEmpty()) null else "Then ${next.after.joinToString(transform = ::oneOf)}"
    return listOfNotNull(before, after).ifEmpty { null }?.joinToString(". ")
}

private fun nextTop(next: Trains.Next, now: Instant, checked: String?): Top {
    val train = next.train
    val kick = when {
        next.onIt -> if (train.bus) "Your bus" else "Your train"
        next.home -> if (train.bus) "Bus home" else "Next train home"
        else -> if (train.bus) "Replacement bus" else "Next train"
    }
    val words = running(train)
    val top = Top(kick, train.expected ?: train.leaves, words, toneOf(train), clock = true, short = words.substringBefore(", "), opens = Page.TRAIN)
    if (checked != null) return top.copy(words = "At $checked: ${words.lowercase()}", tone = Tone.QUIET, more = "Not checked since then", short = null)
    val leave = next.leaveBy?.let { if (minutesFrom(now, it) <= 0) "Leave now" else "Leave by $it" }
    return top.copy(platform = train.platform, moved = next.platformWas?.takeIf { it != train.platform }, leave = leave, more = othersOf(next))
}

private fun noTrainTop(none: Trains.Nothing): Top {
    val kick = if (none.home) "Your way home" else "Trains"
    val last = none.last?.let { if (none.gone) "The last one went at $it" else "The last one is at $it" }
    if (none.cancelled.isNotEmpty()) return Top(kick, "Cancelled", "${andWords(none.cancelled)}, with nothing after yet", Tone.BAD, more = last, short = andWords(none.cancelled), opens = Page.TRAIN)
    return Top(kick, if (none.gone) "None left" else "None for now", last ?: "Nothing on the board just now", opens = Page.TRAIN)
}

private fun trainTop(trains: Trains, now: Instant, checked: String?): Top = when (trains) {
    is Trains.Failed -> Top("Next train", "No answer", if (trains.checked == null) "From the trains. Trying again" else "From the trains since ${trains.checked}", Tone.LATE, opens = Page.TRAIN)
    is Trains.Nothing -> if (checked == null) noTrainTop(trains) else Top("Trains", "Not sure", "Not checked since $checked", opens = Page.TRAIN)
    is Trains.Next -> if (trains.goes.isBefore(now.minusSeconds(60)) && !trains.onIt && !trains.train.delayed) goneTop(trains) else nextTop(trains, now, checked)
}

private fun goneTop(next: Trains.Next) = Top(if (next.home) "Next train home" else "Next train", "Not sure", "The ${next.train.leaves} has gone by now", opens = Page.TRAIN)

private fun dayTop(answer: Answer, today: Today?, next: Item?): Top {
    val day = answer.off ?: dayWords.format(LocalDate.parse(answer.day))
    if (next != null) return Top(if (next.on) "On now" else day, next.time, next.title, Tone.PLAIN, clock = next.till != null, opens = Page.TODAY)
    if (today?.answered == false) return Top(day, "Not sure", "Your calendar didn\u2019t answer", Tone.LATE, opens = Page.TODAY)
    return Top(day, "Nothing on", today?.tomorrow?.let { "Tomorrow: $it" } ?: "The rest of today is clear", opens = Page.TODAY)
}

private fun footOf(known: Known, now: Instant): String {
    val from = known.at?.let(clock::format) ?: return ""
    return when (known.trouble) {
        null -> if (fresh(known, now)) "Updated $from" else "From $from"
        Trouble.SIGNAL -> "No signal, from $from"
        else -> "No answer, from $from"
    }
}

private fun fresh(known: Known, now: Instant): Boolean {
    val age = Duration.between(known.at ?: return false, now)
    return !age.isNegative && age < liveFor.multipliedBy(2)
}

private fun live(known: Known, now: Instant): Boolean {
    val age = Duration.between(known.at ?: return false, now)
    return !age.isNegative && age < liveFor
}

fun pictureOf(known: Known, now: Instant): Picture {
    val answer = known.answer
    val at = known.at
    if (known.trouble == Trouble.LOGIN) return Picture(Top("Home Hub", "Log in", "Open the app once and log in"))
    if (answer == null || at == null) {
        val words = when (known.trouble) {
            Trouble.SIGNAL -> "No signal. It asks again by itself"
            Trouble.HUB -> "The hub didn\u2019t answer. It asks again by itself"
            else -> "Asking the hub"
        }
        return Picture(Top("Home Hub", if (known.trouble == null) "One moment" else "Nothing yet", words), old = known.trouble != null)
    }
    val foot = footOf(known, now)
    val old = known.trouble != null || !fresh(known, now)
    if (answer.hidden == "guest") return Picture(Top("Home Hub", "Guests are here", "Your train and day are hidden"), foot = foot, old = old)
    if (answer.hidden != null) return Picture(Top("Home Hub", "Locked down", "Only the hub\u2019s own page undoes it"), foot = foot, old = old)
    if (now.atZone(london).toLocalDate().toString() != answer.day) {
        return Picture(Top(dayWords.format(now.atZone(london).toLocalDate()), "Not sure", "Nothing from the hub yet today"), foot = foot, old = true, talk = answer.talk)
    }
    val items = answer.today?.items.orEmpty().filter { it.till == null || it.till.isAfter(now) }
    val rowsOf = { some: List<Item> -> some.map { Row(it.time, it.title, it.on) } }
    val tail = when {
        answer.today?.answered == false -> "Your calendar didn\u2019t answer"
        else -> answer.today?.tomorrow?.let { "Tomorrow: $it" }
    }
    val more = answer.today?.more ?: 0
    if (answer.trains != null) {
        val top = trainTop(answer.trains, now, if (live(known, now)) null else clock.format(at))
        val head = if (answer.today == null) null else if (items.isEmpty() && answer.today.answered) "Nothing else today" else "Today"
        return Picture(top, head, rowsOf(items), more, tail, foot, old, answer.talk)
    }
    val next = items.firstOrNull { it.till != null } ?: items.firstOrNull()
    val top = dayTop(answer, answer.today, next)
    return Picture(top, null, rowsOf(items.filter { it !== next }), more, tail.takeIf { it != top.words }, foot, old, answer.talk)
}

data class Room(
    val foot: Boolean,
    val kick: Boolean,
    val leave: Boolean,
    val secondLine: Boolean,
    val more: Boolean,
    val head: Boolean,
    val rows: Int,
    val tail: Boolean,
)

private val usualSize = 270 to 190

fun oldSizes(leastWide: Int, mostWide: Int, leastTall: Int, mostTall: Int): Pair<Pair<Int, Int>, Pair<Int, Int>> {
    fun known(size: Pair<Int, Int>) = size.takeIf { it.first > 0 && it.second > 0 } ?: usualSize
    return known(leastWide to mostTall) to known(mostWide to leastTall)
}

const val WIDE = 220
const val ROWS_FIRST = 2
private const val ROW_TALL = 24

fun leaveGoesBeside(width: Int, textScale: Float) = width >= WIDE && textScale <= 1.15f

fun narrowWords(top: Top): String = top.short ?: top.words

fun roomFor(width: Int, height: Int, textScale: Float, picture: Picture): Room {
    val wide = width >= WIDE
    val top = picture.top
    val foot = height >= 18 + 36 + textScale * (if (wide) 66 else 55)
    var left = height - 18 - textScale * (if (wide && foot) 66 else if (wide) 59 else 55) - if (foot) 36 else 0
    fun take(wanted: Boolean, tall: Int): Boolean {
        if (!wanted || left < tall * textScale) return false
        left -= tall * textScale
        return true
    }
    var rows = 0
    fun fill(most: Int) {
        while (rows < minOf(most, picture.rows.size) && take(true, ROW_TALL)) rows++
    }
    val whenAsked = !foot && take(true, 17)
    val leave = leaveGoesBeside(width, textScale) || take(top.leave != null, 21)
    val kick = whenAsked || foot && take(true, 17)
    val secondLine = take(!wide && narrowWords(top).length > 16, 18)
    fill(ROWS_FIRST)
    val more = take(top.more != null, 20)
    val head = rows > 0 && take(picture.head != null, 24)
    fill(picture.rows.size)
    val tail = take(picture.tail != null && rows == picture.rows.size, 22)
    return Room(foot, kick, leave && top.leave != null, secondLine, more, head, rows, tail)
}
