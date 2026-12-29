package home.hub.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import java.io.File
import java.time.Instant
import kotlin.math.roundToInt

object LiveTrain {
    const val STOPPED = "home.hub.app.TRAIN_STOPPED"
    private const val TRAIN = "train"
    private const val GOES_AT = "goes-at"
    private const val CHANNEL = "train"
    private const val ONE = 1

    private fun stoppedIn(context: Context) = File(context.noBackupFilesDir, "train-stopped")

    fun show(context: Context, words: LiveWords?) {
        val manager = context.getSystemService(NotificationManager::class.java)
        if (words == null) return manager.cancel(ONE)
        val stopped = stoppedIn(context)
        if (stopped.exists() && stopped.readText() == words.train) return
        val channel = NotificationChannel(CHANNEL, context.getString(R.string.live_channel), NotificationManager.IMPORTANCE_DEFAULT)
        channel.setSound(null, null)
        channel.enableVibration(false)
        manager.createNotificationChannel(channel)
        manager.notify(ONE, notificationOf(context, words))
    }

    fun stopped(context: Context, intent: Intent) {
        val train = intent.getStringExtra(TRAIN) ?: return
        if (wasDismissed(Instant.now(), Instant.ofEpochMilli(intent.getLongExtra(GOES_AT, 0)))) stoppedIn(context).writeText(train)
    }

    private fun notificationOf(context: Context, words: LiveWords): Notification {
        val stop = Intent(context, HubWidget::class.java).setAction(STOPPED).putExtra(TRAIN, words.train).putExtra(GOES_AT, words.goesAt.toEpochMilli())
        val builder = Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.train)
            .setColor(context.getColor(R.color.accent))
            .setContentTitle(words.title)
            .setContentText(words.text)
            .setSubText(words.foot)
            .setShowWhen(false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_NAVIGATION)
            .setTimeoutAfter((words.goesAt.toEpochMilli() - System.currentTimeMillis()).coerceAtLeast(1000))
            .setContentIntent(opening(context, Page.TRAIN))
            .setDeleteIntent(PendingIntent.getBroadcast(context, 1, stop, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            .addExtras(Bundle().apply { putBoolean("android.requestPromotedOngoing", true) })
        val along = words.along?.let { (it * 100).roundToInt() }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.BAKLAVA) {
            if (along != null) builder.setProgress(100, along, false)
            return builder.setStyle(Notification.BigTextStyle().bigText(words.text)).build()
        }
        builder.setShortCriticalText(words.chip)
        return builder.setStyle(if (along == null) Notification.BigTextStyle().bigText(words.text) else lineOf(context, along)).build()
    }

    @android.annotation.TargetApi(Build.VERSION_CODES.BAKLAVA)
    private fun lineOf(context: Context, along: Int): Notification.Style = Notification.ProgressStyle()
        .addProgressSegment(Notification.ProgressStyle.Segment(100).setColor(context.getColor(R.color.accent)))
        .setProgress(along)
}
