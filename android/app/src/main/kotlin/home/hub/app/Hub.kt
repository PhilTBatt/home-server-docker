package home.hub.app

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

private const val ANSWER_MOST = 256 * 1024

class Reply(val status: Int, private val body: ByteArray) {
    val bytes: ByteArray get() = body

    fun fields(): Map<String, Any?> = try {
        plain(JSONObject(String(body)))
    } catch (_: JSONException) {
        emptyMap()
    }

    fun error(): String = fields()["error"] as? String ?: "the hub replied $status"
}

fun plain(from: JSONObject): Map<String, Any?> = from.keys().asSequence().associateWith { value(from.get(it)) }

private fun value(from: Any?): Any? = when (from) {
    JSONObject.NULL -> null
    is JSONObject -> plain(from)
    is JSONArray -> (0 until from.length()).map { value(from.get(it)) }
    else -> from
}

class Hub(private val login: String) {
    fun get(path: String, most: Int = ANSWER_MOST): Reply = ask("GET", path, null, null, most)

    fun post(path: String, type: String, body: ByteArray): Reply = ask("POST", path, type, body, ANSWER_MOST)

    private fun ask(method: String, path: String, type: String?, body: ByteArray?, most: Int): Reply {
        val line = URL("$HUB/api$path").openConnection() as HttpsURLConnection
        try {
            line.requestMethod = method
            line.connectTimeout = 5_000
            line.readTimeout = 10_000
            line.instanceFollowRedirects = false
            line.useCaches = false
            line.setRequestProperty("User-Agent", APP_NAME)
            line.setRequestProperty("Origin", HUB)
            line.setRequestProperty("Cookie", "hub_session=$login")
            if (body != null) {
                line.doOutput = true
                line.setRequestProperty("Content-Type", type)
                line.setFixedLengthStreamingMode(body.size)
                line.outputStream.use { it.write(body) }
            }
            val status = line.responseCode
            val from: InputStream? = if (status < 400) line.inputStream else line.errorStream
            return Reply(status, from?.use { read(it, most) } ?: ByteArray(0))
        } finally {
            line.disconnect()
        }
    }

    private fun read(from: InputStream, most: Int): ByteArray {
        val all = ByteArrayOutputStream()
        val piece = ByteArray(16 * 1024)
        while (true) {
            val count = from.read(piece)
            if (count < 0) return all.toByteArray()
            all.write(piece, 0, count)
            if (all.size() > most) throw IOException("The hub's answer was over $most bytes")
        }
    }
}
