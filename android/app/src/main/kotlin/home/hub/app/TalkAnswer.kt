package home.hub.app

data class TalkAnswer(
    val state: String,
    val heard: String?,
    val text: String?,
    val question: String?,
    val asks: Int,
    val voices: Int,
    val voiceComing: Boolean,
)

fun talkAnswerFrom(fields: Map<*, *>): TalkAnswer? {
    val state = fields["state"] as? String ?: return null
    return TalkAnswer(
        state = state,
        heard = fields["heard"] as? String,
        text = fields["text"] as? String,
        question = fields["question"] as? String,
        asks = (fields["asks"] as? Number)?.toInt() ?: 0,
        voices = (fields["voices"] as? Number)?.toInt() ?: 0,
        voiceComing = fields["voiceComing"] == true,
    )
}

fun statusOf(answer: TalkAnswer): String = when (answer.state) {
    "waiting" -> "Waiting for Jarvis to pick it up"
    "taken" -> "He\u2019s listening to it"
    "heard" -> "He\u2019s thinking"
    "asking" -> "He needs a yes or a no"
    "failed" -> "That didn\u2019t work"
    else -> "Jarvis"
}

fun isOver(answer: TalkAnswer, played: Int): Boolean = answer.state == "failed" || (answer.state == "answered" && !answer.voiceComing && played >= answer.voices)
