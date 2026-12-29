package home.hub.app

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.os.SystemClock
import java.io.File
import java.io.IOException
import java.time.Instant
import org.json.JSONException
import org.json.JSONObject

private const val AGAIN_IN_TROUBLE = 120

class Kept(context: Context) {
    private val file = File(context.noBackupFilesDir, "widget.json")

    fun read(): Known = try {
        val saved = JSONObject(file.readText())
        val answer = saved.optJSONObject("answer")?.let { answerFrom(plain(it)) }
        Known(answer, Instant.ofEpochMilli(saved.getLong("at")).takeIf { answer != null }, saved.optString("trouble").ifEmpty { null }?.let(Trouble::valueOf))
    } catch (_: IOException) {
        Known(null, null, null)
    } catch (_: JSONException) {
        Known(null, null, null)
    } catch (_: BadAnswer) {
        Known(null, null, null)
    }

    fun answered(answer: JSONObject, at: Instant) = write(JSONObject().put("answer", answer).put("at", at.toEpochMilli()))

    fun trouble(what: Trouble) {
        val before = if (what == Trouble.LOGIN) JSONObject() else saved()
        write(before.put("at", before.optLong("at")).put("trouble", what.name))
    }

    private fun saved(): JSONObject = try {
        JSONObject(file.readText())
    } catch (_: IOException) {
        JSONObject()
    } catch (_: JSONException) {
        JSONObject()
    }

    private fun write(what: JSONObject) {
        val next = File(file.path + ".new")
        next.writeText(what.toString())
        next.renameTo(file)
    }

    fun forget() {
        file.delete()
    }
}

object Asking {
    @Synchronized
    fun now(context: Context) {
        val kept = Kept(context)
        show(context, kept.read())
        later(context, AGAIN_IN_TROUBLE)
        try {
            ask(context, kept, Login(context))
        } catch (_: IOException) {
            return
        }
        val known = kept.read()
        show(context, known)
        later(context, if (known.trouble == Trouble.LOGIN) null else if (known.trouble != null) AGAIN_IN_TROUBLE else known.answer?.again ?: AGAIN_IN_TROUBLE)
    }

    private fun show(context: Context, known: Known) {
        HubWidget.draw(context, pictureOf(known, Instant.now()))
        if (!keepsShowing(known)) LiveTrain.show(context, liveOf(known, Instant.now()))
    }

    private fun ask(context: Context, kept: Kept, login: Login) {
        val session = login.read() ?: return kept.trouble(Trouble.LOGIN)
        val reply = try {
            Hub(session).get("/widget")
        } catch (_: IOException) {
            val connected = context.getSystemService(ConnectivityManager::class.java).activeNetwork != null
            return kept.trouble(if (connected) Trouble.HUB else Trouble.SIGNAL)
        }
        if (reply.status == 401) {
            login.forget(session)
            return kept.trouble(Trouble.LOGIN)
        }
        try {
            if (reply.status != 200) return kept.trouble(Trouble.HUB)
            answerFrom(reply.fields())
            kept.answered(JSONObject(String(reply.bytes)), Instant.now())
        } catch (_: BadAnswer) {
            kept.trouble(Trouble.HUB)
        }
    }

    private fun later(context: Context, seconds: Int?) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val again = askAgain(context)
        if (seconds == null || !HubWidget.isOut(context)) return alarms.cancel(again)
        alarms.set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + seconds * 1000L, again)
    }

    fun askAgain(context: Context): PendingIntent =
        PendingIntent.getBroadcast(context, 0, Intent(context, HubWidget::class.java).setAction(HubWidget.ASK), PendingIntent.FLAG_IMMUTABLE)
}
