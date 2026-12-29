package home.hub.app

import java.time.Instant
import java.time.format.DateTimeParseException

data class Train(
    val leaves: String,
    val expected: String?,
    val late: Int?,
    val delayed: Boolean,
    val cancelled: Boolean,
    val bus: Boolean,
    val platform: String?,
)

sealed interface Trains {
    data class Failed(val checked: String?) : Trains
    data class Nothing(val home: Boolean, val cancelled: List<String>, val last: String?, val gone: Boolean) : Trains
    data class Next(
        val train: Train,
        val home: Boolean,
        val goes: Instant,
        val onIt: Boolean,
        val platformWas: String?,
        val leaveBy: String?,
        val before: List<String>,
        val after: List<Train>,
    ) : Trains
}

data class Change(val at: String, val leaves: String, val platform: String?, val tight: Boolean, val missed: Boolean, val bus: Boolean)

data class Ride(val nextStop: String?, val nextTime: String?, val arrives: String?, val late: Int?, val along: Double?, val change: Change?)

data class Item(val title: String, val time: String, val on: Boolean, val till: Instant?)

data class Today(val answered: Boolean, val items: List<Item>, val more: Int, val tomorrow: String?)

data class Answer(
    val day: String,
    val again: Int,
    val hidden: String?,
    val talk: Boolean,
    val off: String?,
    val trains: Trains?,
    val ride: Ride?,
    val today: Today?,
)

class BadAnswer(field: String) : Exception("The hub's answer has no good $field")

private typealias Fields = Map<*, *>

private fun Fields.words(name: String): String? = this[name] as? String
private fun Fields.need(name: String): String = words(name) ?: throw BadAnswer(name)
private fun Fields.whole(name: String): Int? = (this[name] as? Number)?.toInt()
private fun Fields.yes(name: String): Boolean = this[name] == true
private fun Fields.group(name: String): Fields? = this[name] as? Fields
private fun Fields.list(name: String): List<*> = this[name] as? List<*> ?: throw BadAnswer(name)
private fun Fields.moment(name: String): Instant? = try {
    words(name)?.let(Instant::parse)
} catch (_: DateTimeParseException) {
    throw BadAnswer(name)
}

private fun trainFrom(row: Fields) = Train(
    leaves = row.need("leaves"),
    expected = row.words("expected"),
    late = row.whole("late"),
    delayed = row.yes("delayed"),
    cancelled = row.yes("cancelled"),
    bus = row.yes("bus"),
    platform = row.words("platform"),
)

private fun trainsFrom(train: Fields): Trains = when (train["state"]) {
    "failed" -> Trains.Failed(train.words("checked"))
    "none" -> Trains.Nothing(train["way"] == "home", train.list("cancelled").filterIsInstance<String>(), train.words("last"), train.yes("gone"))
    "ok" -> Trains.Next(
        train = trainFrom(train),
        home = train["way"] == "home",
        goes = train.moment("goes") ?: throw BadAnswer("goes"),
        onIt = train.yes("onIt"),
        platformWas = train.words("platformWas"),
        leaveBy = train.words("leaveBy"),
        before = train.list("before").filterIsInstance<String>(),
        after = train.list("after").filterIsInstance<Map<*, *>>().map(::trainFrom),
    )
    else -> throw BadAnswer("train")
}

private fun rideFrom(ride: Fields) = Ride(
    nextStop = ride.group("next")?.words("name"),
    nextTime = ride.group("next")?.words("time"),
    arrives = ride.words("arrives"),
    late = ride.whole("late"),
    along = (ride["along"] as? Number)?.toDouble()?.coerceIn(0.0, 1.0),
    change = ride.group("change")?.let { Change(it.need("at"), it.need("leaves"), it.words("platform"), it.yes("tight"), it.yes("missed"), it.yes("bus")) },
)

private fun todayFrom(today: Fields) = Today(
    answered = today["state"] != "failed",
    items = today.list("items").filterIsInstance<Map<*, *>>().map { Item(it.need("title"), it.need("when"), it.yes("on"), it.moment("till")) },
    more = today.whole("more") ?: 0,
    tomorrow = today.words("tomorrow"),
)

fun answerFrom(fields: Map<*, *>): Answer = Answer(
    day = fields.need("day"),
    again = (fields.whole("again") ?: throw BadAnswer("again")).coerceIn(60, 1800),
    hidden = fields.words("hidden"),
    talk = fields.yes("talk"),
    off = fields.words("off"),
    trains = fields.group("train")?.let(::trainsFrom),
    ride = fields.group("ride")?.let(::rideFrom),
    today = fields.group("today")?.let(::todayFrom),
)
