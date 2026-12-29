package home.hub.app

import android.Manifest.permission.RECORD_AUDIO
import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.os.Bundle
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.widget.ProgressBar
import android.widget.TextView
import java.io.IOException
import kotlin.concurrent.thread

private const val VOICE_MOST = 16 * 1024 * 1024
private const val HOLD_MS = 400
private const val POLL_MS = 600L
private const val GIVE_UP_MS = 10 * 60_000L

class TalkActivity : Activity() {
    private var recorder: Recorder? = null
    private var speaker = Speaker()
    private var turn = 0
    private var pressedAt = 0L
    private var startedByPress = false

    @SuppressLint("ClickableViewAccessibility")
    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        setContentView(R.layout.talk)
        val sheet = findViewById<View>(R.id.talk_sheet)
        sheet.setOnApplyWindowInsetsListener { view, insets ->
            view.setPadding(view.paddingLeft, view.paddingTop, view.paddingRight, insets.getInsets(WindowInsets.Type.systemBars()).bottom + view.paddingTop)
            insets
        }
        findViewById<View>(R.id.talk_outside).setOnClickListener { finish() }
        findViewById<View>(R.id.talk_close).setOnClickListener { finish() }
        val button = findViewById<View>(R.id.talk_button)
        button.setOnTouchListener { view, touch -> touched(view, touch) }
        button.setOnClickListener { if (recorder == null) begin() else recorder?.stop() }
        if (saved == null) begin()
    }

    override fun onPause() {
        super.onPause()
        if (isFinishing) letGo()
    }

    override fun onStop() {
        super.onStop()
        letGo()
        if (!isChangingConfigurations) finish()
    }

    private fun letGo() {
        turn++
        recorder?.stop()
        speaker.stop()
    }

    private fun touched(button: View, touch: MotionEvent): Boolean {
        if (touch.action == MotionEvent.ACTION_DOWN) {
            pressedAt = SystemClock.elapsedRealtime()
            startedByPress = recorder == null
            if (startedByPress) begin() else recorder?.stop()
        }
        if (touch.action == MotionEvent.ACTION_UP || touch.action == MotionEvent.ACTION_CANCEL) {
            if (startedByPress && SystemClock.elapsedRealtime() - pressedAt >= HOLD_MS) recorder?.stop()
        }
        return true
    }

    private fun begin() {
        if (checkSelfPermission(RECORD_AUDIO) != PERMISSION_GRANTED) return requestPermissions(arrayOf(RECORD_AUDIO), 1)
        val session = try {
            Login(this).read()
        } catch (_: IOException) {
            return say("The phone couldn\u2019t open your login just now. Tap to try again")
        } ?: return say("Open Home Hub once and log in, then I can hear you")
        speaker.stop()
        speaker = Speaker()
        val mine = ++turn
        val now = Recorder { loud, seconds -> onScreen(mine) { listening(loud, seconds) } }
        recorder = now
        words(null, null)
        ask(null)
        say("Listening. Tap to send, or let go if you\u2019re holding")
        thread {
            val sound = try {
                now.record()
            } catch (_: IllegalStateException) {
                ByteArray(0)
            }
            runOnUiThread {
                if (recorder === now) recorder = null
                listening(0f, 0f)
            }
            if (mine == turn) if (sound.size < TALK_LEAST_BYTES) onScreen(mine) { say("That was too short to hear. Hold the button while you talk") } else follow(Hub(session), sound, mine)
        }
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (results.firstOrNull() == PERMISSION_GRANTED) say("Hold the button and talk") else say("The microphone isn\u2019t allowed. Allow it for Home Hub in Android\u2019s settings")
    }

    private fun follow(hub: Hub, sound: ByteArray, mine: Int) {
        try {
            onScreen(mine) { say("Sending") }
            val sent = hub.post("/talk", "application/octet-stream", sound)
            val id = sent.fields()["id"] as? String
            if (sent.status != 202 || id == null) return onScreen(mine) { say(if (sent.status == 401) "Your login has ended. Open Home Hub and log in" else sent.error()) }
            var played = 0
            val until = SystemClock.elapsedRealtime() + GIVE_UP_MS
            while (mine == turn && SystemClock.elapsedRealtime() < until) {
                val reply = hub.get("/talk/$id")
                val answer = if (reply.status == 200) talkAnswerFrom(reply.fields()) else null
                if (answer == null) return onScreen(mine) { say(reply.error()) }
                onScreen(mine) { show(hub, id, answer) }
                if (played < answer.voices) {
                    val voice = hub.get("/talk/$id/voice?part=$played", VOICE_MOST)
                    if (voice.status == 200 && mine == turn) wavFrom(voice.bytes)?.let(speaker::play)
                    played++
                } else {
                    if (isOver(answer, played)) return
                    Thread.sleep(POLL_MS)
                }
            }
        } catch (_: IOException) {
            onScreen(mine) { say("Lost the hub. Hold the button to try again") }
        }
    }

    private fun show(hub: Hub, id: String, answer: TalkAnswer) {
        say(statusOf(answer))
        words(answer.heard, answer.text ?: answer.question)
        ask(if (answer.state == "asking") { yes -> reply(hub, id, answer.asks, yes) } else null)
    }

    private fun reply(hub: Hub, id: String, asks: Int, yes: Boolean) {
        ask(null)
        val mine = turn
        thread {
            try {
                val reply = hub.post("/talk/$id/answer", "application/json", """{"yes":$yes,"asks":$asks}""".toByteArray())
                if (reply.status >= 400) onScreen(mine) { say(reply.error()) }
            } catch (_: IOException) {
                onScreen(mine) { say("Lost the hub, so that wasn\u2019t counted") }
            }
        }
    }

    private fun onScreen(mine: Int, work: () -> Unit) = runOnUiThread { if (mine == turn && !isDestroyed) work() }

    private fun say(words: String) {
        findViewById<TextView>(R.id.talk_status).text = words
    }

    private fun words(heard: String?, answer: String?) {
        findViewById<TextView>(R.id.talk_heard).apply {
            text = heard?.let { "\u201c$it\u201d" }
            visibility = if (heard == null) View.GONE else View.VISIBLE
        }
        findViewById<TextView>(R.id.talk_answer).apply {
            text = answer
            visibility = if (answer == null) View.GONE else View.VISIBLE
        }
    }

    private fun ask(answered: ((Boolean) -> Unit)?) {
        findViewById<View>(R.id.talk_asking).visibility = if (answered == null) View.GONE else View.VISIBLE
        findViewById<View>(R.id.talk_yes).setOnClickListener { answered?.invoke(true) }
        findViewById<View>(R.id.talk_no).setOnClickListener { answered?.invoke(false) }
    }

    private fun listening(loud: Float, seconds: Float) {
        findViewById<ProgressBar>(R.id.talk_time).progress = (seconds * 10).toInt()
        findViewById<View>(R.id.talk_glow).apply {
            scaleX = 1f + loud * 0.6f
            scaleY = 1f + loud * 0.6f
            visibility = if (seconds > 0) View.VISIBLE else View.INVISIBLE
        }
    }
}
