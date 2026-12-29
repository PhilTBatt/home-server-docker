package home.hub.app

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

data class LiveWords(val train: String, val title: String, val text: String, val chip: String, val foot: String, val along: Double?, val goesAt: Instant)

private val clock = DateTimeFormatter.ofPattern("HH:mm", Locale.UK).withZone(london)

private fun beforeTitle(train: Train): String = when {
    train.delayed -> "The ${train.leaves} is delayed"
    train.bus -> "${train.expected ?: train.leaves}, a replacement bus"
    train.platform == null -> "${train.expected ?: train.leaves}, no platform yet"
    else -> "${train.expected ?: train.leaves} from platform ${train.platform}"
}

private fun onTitle(train: Train, ride: Ride): String = when {
    ride.nextStop != null -> "Next stop ${ride.nextStop}${ride.nextTime?.let { ", $it" } ?: ""}"
    ride.arrives != null -> "You\u2019re there at ${ride.arrives}"
    else -> "You\u2019re on the ${train.leaves}"
}

private fun changeWords(change: Change): String {
    val onto = if (change.bus) "a bus at ${change.leaves}" else "the ${change.leaves}"
    val platform = change.platform?.let { ", platform $it" } ?: ""
    if (change.missed) return "You may miss $onto$platform, at ${change.at}"
    return "Change at ${change.at} for $onto$platform${if (change.tight) ", and it\u2019s tight" else ""}"
}

private fun lateBy(late: Int): String = if (late > 0) "$late min late" else if (late < 0) "${-late} min early" else "On time"

private fun lateWords(next: Trains.Next, ride: Ride): String? = when {
    next.onIt && ride.late != null -> lateBy(ride.late)
    next.train.delayed || next.train.late == null -> null
    next.onIt -> "Left ${lateBy(next.train.late).replaceFirstChar(Char::lowercase)}"
    else -> lateBy(next.train.late)
}

fun keepsShowing(known: Known): Boolean = known.trouble != Trouble.LOGIN && known.answer?.hidden == null && known.answer?.trains is Trains.Failed

fun liveOf(known: Known, now: Instant): LiveWords? {
    val answer = known.answer ?: return null
    val at = known.at ?: return null
    val ride = answer.ride ?: return null
    val next = answer.trains as? Trains.Next ?: return null
    val goesAt = at.plus(liveFor)
    if (known.trouble == Trouble.LOGIN || answer.hidden != null || now.isBefore(at) || !now.isBefore(goesAt)) return null
    if (LocalDate.ofInstant(now, london).toString() != answer.day) return null
    val train = next.train
    val there = ride.arrives?.let { "There at $it" }
    val text = listOfNotNull(if (next.onIt || next.before.isEmpty()) null else "${andWords(next.before)} cancelled", lateWords(next, ride), if (next.onIt && ride.nextStop == null) null else there, ride.change?.let(::changeWords)).joinToString(". ")
    val foot = if (known.trouble == null) "Updated ${clock.format(at)}" else "Not checked since ${clock.format(at)}"
    val chip = if (next.onIt) ride.arrives ?: train.leaves else train.platform?.let { "Plat $it" } ?: train.expected ?: train.leaves
    return LiveWords("${answer.day} ${train.leaves}", if (next.onIt) onTitle(train, ride) else beforeTitle(train), text, chip, foot, ride.along.takeIf { next.onIt }, goesAt)
}

fun wasDismissed(now: Instant, goesAt: Instant): Boolean = now.isBefore(goesAt.minus(Duration.ofSeconds(5)))
