package home.hub.app

import android.annotation.SuppressLint
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.sqrt

const val TALK_RATE = 16_000
const val TALK_MOST_SECONDS = 30
const val TALK_MOST_BYTES = TALK_RATE * 2 * TALK_MOST_SECONDS
const val TALK_LEAST_BYTES = TALK_RATE * 2 * 4 / 10

class Wav(val rate: Int, val channels: Int, val sound: ByteArray)

fun wavFrom(bytes: ByteArray): Wav? {
    val read = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    fun word(at: Int) = String(bytes, at, 4, Charsets.US_ASCII)
    if (bytes.size < 12 || word(0) != "RIFF" || word(8) != "WAVE") return null
    var at = 12
    var rate = 0
    var channels = 0
    while (at + 8 <= bytes.size) {
        val size = read.getInt(at + 4)
        val start = at + 8
        if (size < 0) return null
        if (word(at) == "fmt " && start + 16 <= bytes.size) {
            if (read.getShort(start).toInt() != 1 || read.getShort(start + 14).toInt() != 16) return null
            channels = read.getShort(start + 2).toInt()
            rate = read.getInt(start + 4)
        }
        if (word(at) == "data") {
            if (rate !in 8_000..48_000 || channels !in 1..2) return null
            return Wav(rate, channels, bytes.copyOfRange(start, minOf(start.toLong() + size, bytes.size.toLong()).toInt()))
        }
        val next = start.toLong() + size + size % 2
        if (next > bytes.size) return null
        at = next.toInt()
    }
    return null
}

fun loudness(piece: ByteArray, count: Int): Float {
    val samples = ByteBuffer.wrap(piece, 0, count).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
    if (!samples.hasRemaining()) return 0f
    var sum = 0.0
    val many = samples.remaining()
    while (samples.hasRemaining()) samples.get().let { sum += it.toDouble() * it }
    return (sqrt(sum / many) / 4000).coerceIn(0.0, 1.0).toFloat()
}

class Recorder(private val heard: (loud: Float, seconds: Float) -> Unit) {
    @Volatile
    private var open = true

    fun stop() {
        open = false
    }

    @SuppressLint("MissingPermission")
    fun record(): ByteArray {
        val room = maxOf(AudioRecord.getMinBufferSize(TALK_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), 3200)
        val microphone = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, TALK_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, room * 2)
        val sound = ByteArrayOutputStream()
        val piece = ByteArray(3200)
        try {
            microphone.startRecording()
            while (open && sound.size() < TALK_MOST_BYTES) {
                val count = microphone.read(piece, 0, minOf(piece.size, TALK_MOST_BYTES - sound.size()))
                if (count <= 0) break
                sound.write(piece, 0, count)
                heard(loudness(piece, count), sound.size() / (TALK_RATE * 2f))
            }
        } finally {
            microphone.release()
        }
        return sound.toByteArray()
    }
}

class Speaker {
    @Volatile
    private var quiet = false

    fun stop() {
        quiet = true
    }

    fun play(wav: Wav) {
        if (quiet || wav.sound.isEmpty()) return
        val shape = if (wav.channels == 1) AudioFormat.CHANNEL_OUT_MONO else AudioFormat.CHANNEL_OUT_STEREO
        val track = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(wav.rate).setChannelMask(shape).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
            .build()
        try {
            track.play()
            var at = 0
            while (!quiet && at < wav.sound.size) {
                val count = track.write(wav.sound, at, minOf(4800, wav.sound.size - at))
                if (count <= 0) return
                at += count
            }
            if (quiet) return
            val left = wav.sound.size / (2 * wav.channels) - track.playbackHeadPosition
            track.stop()
            val over = System.nanoTime() + left.coerceAtLeast(0).toLong() * 1_000_000_000 / wav.rate
            while (!quiet && System.nanoTime() < over) Thread.sleep(10)
        } finally {
            track.release()
        }
    }
}
