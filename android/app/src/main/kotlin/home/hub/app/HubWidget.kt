package home.hub.app

import android.annotation.TargetApi
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import java.time.Instant
import kotlin.concurrent.thread

private val usualSizes = listOf(150 to 95, 150 to 200, 270 to 95, 270 to 190, 270 to 300).map { (width, height) -> SizeF(width.toFloat(), height.toFloat()) }

class HubWidget : AppWidgetProvider() {
    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ASK) ask(context)
        if (intent.action == LiveTrain.STOPPED) LiveTrain.stopped(context, intent)
    }

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = ask(context)

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
        draw(context, pictureOf(Kept(context).read(), Instant.now()))

    override fun onDisabled(context: Context) {
        context.getSystemService(android.app.AlarmManager::class.java).cancel(Asking.askAgain(context))
        Kept(context).forget()
        LiveTrain.show(context, null)
    }

    private fun ask(context: Context) {
        val waiting = goAsync()
        thread {
            try {
                Asking.now(context)
            } finally {
                waiting.finish()
            }
        }
    }

    companion object {
        const val ASK = "home.hub.app.ASK"

        private fun component(context: Context) = ComponentName(context, HubWidget::class.java)

        fun isOut(context: Context): Boolean = AppWidgetManager.getInstance(context)?.getAppWidgetIds(component(context))?.isNotEmpty() == true

        fun draw(context: Context, picture: Picture) {
            val manager = AppWidgetManager.getInstance(context) ?: return
            for (id in manager.getAppWidgetIds(component(context))) manager.updateAppWidget(id, viewsFor(context, picture, manager, id))
        }

        private fun viewsFor(context: Context, picture: Picture, manager: AppWidgetManager, id: Int): RemoteViews {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) return viewsOf(context, picture, sizesOf(manager, id))
            val options = manager.getAppWidgetOptions(id)
            val (upright, sideways) = oldSizes(
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH),
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH),
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT),
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT),
            )
            return RemoteViews(views(context, picture, sideways.first, sideways.second), views(context, picture, upright.first, upright.second))
        }

        @TargetApi(Build.VERSION_CODES.TIRAMISU)
        private fun sizesOf(manager: AppWidgetManager, id: Int): List<SizeF> =
            manager.getAppWidgetOptions(id).getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, SizeF::class.java).orEmpty().ifEmpty { usualSizes }

        fun showInPicker(context: Context, picture: Picture) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) return
            AppWidgetManager.getInstance(context).setWidgetPreview(component(context), AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN, viewsOf(context, picture, usualSizes))
        }

        @TargetApi(Build.VERSION_CODES.S)
        private fun viewsOf(context: Context, picture: Picture, sizes: List<SizeF>): RemoteViews =
            RemoteViews(sizes.associateWith { views(context, picture, it.width.toInt(), it.height.toInt()) })
    }
}

private fun views(context: Context, picture: Picture, width: Int, height: Int): RemoteViews {
    val top = picture.top
    val scale = context.resources.configuration.fontScale
    val wide = width >= WIDE
    val beside = leaveGoesBeside(width, scale)
    val room = roomFor(width, height, scale, picture)
    val views = RemoteViews(context.packageName, R.layout.widget)
    fun words(id: Int, text: String?, shown: Boolean = true) {
        views.setTextViewText(id, text ?: "")
        views.setViewVisibility(id, if (shown && text != null) View.VISIBLE else View.GONE)
    }
    val foot = when {
        wide || picture.foot.isEmpty() -> picture.foot
        scale > 1.15f -> picture.foot.takeLast(5)
        picture.old -> "From ${picture.foot.takeLast(5)}"
        else -> picture.foot
    }
    val footColour = if (picture.old) R.color.late else R.color.muted
    words(R.id.kick, if (room.foot || foot.isEmpty()) top.kick else foot, room.kick)
    views.setTextColour(context, R.id.kick, if (room.foot) R.color.muted else footColour)
    words(R.id.big, top.big)
    views.setTextViewTextSize(R.id.big, TypedValue.COMPLEX_UNIT_SP, bigSize(top, wide, room.foot))
    views.setTextColour(context, R.id.big, if (picture.old && top.tone == Tone.QUIET) R.color.muted else R.color.text)
    val onlyWords = !room.foot && !room.kick && picture.old && foot.isNotEmpty()
    words(R.id.words, if (onlyWords) foot else if (wide) top.words else narrowWords(top))
    views.setInt(R.id.words, "setMaxLines", if (room.secondLine) 2 else 1)
    views.setTextColour(context, R.id.words, if (onlyWords) footColour else colourOf(top.tone))
    words(R.id.leave_beside, top.leave, room.leave && beside)
    words(R.id.leave, top.leave, room.leave && !beside)
    words(R.id.more, top.more, room.more)
    val badge = if (wide && (room.foot || beside)) R.id.badge else R.id.badge_small
    views.setViewVisibility(R.id.badge, View.GONE)
    views.setViewVisibility(R.id.badge_small, View.GONE)
    if (top.platform != null) views.setViewVisibility(badge, View.VISIBLE)
    views.setContentDescription(badge, "Platform ${top.platform}")
    views.setTextViewText(R.id.badge_big, top.platform ?: "")
    views.setTextViewText(R.id.badge_small, top.platform ?: "")
    views.setTextViewText(R.id.badge_was, top.moved?.let { "was $it" } ?: context.getString(R.string.platform))
    views.setTextColour(context, R.id.badge_was, if (top.moved == null) R.color.muted else R.color.late)
    views.setTextColour(context, R.id.badge_small, if (top.moved == null) R.color.text else R.color.late)
    words(R.id.head, picture.head, room.head)
    views.removeAllViews(R.id.rows)
    val hidden = picture.rows.size - room.rows + picture.more
    picture.rows.take(room.rows).forEachIndexed { at, row -> views.addView(R.id.rows, rowViews(context, row, if (wide && at == room.rows - 1) hidden else 0)) }
    words(R.id.tail, picture.tail, room.tail)
    views.setViewVisibility(R.id.foot, if (room.foot) View.VISIBLE else View.GONE)
    views.setTextViewText(R.id.updated, foot)
    views.setTextColour(context, R.id.updated, footColour)
    views.setContentDescription(R.id.updated, "${picture.foot}. Tap to ask again")
    views.setViewVisibility(R.id.talk, if (picture.talk) View.VISIBLE else View.GONE)
    views.setViewVisibility(R.id.talk_beside, if (picture.talk && wide && !room.foot) View.VISIBLE else View.GONE)
    val talk = PendingIntent.getActivity(context, 0, Intent(context, TalkActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
    views.setOnClickPendingIntent(android.R.id.background, opening(context, Page.HOME))
    views.setOnClickPendingIntent(R.id.top, opening(context, top.opens))
    views.setOnClickPendingIntent(R.id.kick, if (room.foot) opening(context, top.opens) else Asking.askAgain(context))
    views.setOnClickPendingIntent(R.id.today, opening(context, Page.TODAY))
    views.setOnClickPendingIntent(R.id.updated, Asking.askAgain(context))
    views.setOnClickPendingIntent(R.id.talk, talk)
    views.setOnClickPendingIntent(R.id.talk_beside, talk)
    return views
}

private fun RemoteViews.setTextColour(context: Context, id: Int, colour: Int) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setColor(id, "setTextColor", colour) else setTextColor(id, context.getColor(colour))
}

private fun rowViews(context: Context, row: Row, hidden: Int): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_row)
    views.setTextViewText(R.id.row_time, row.time)
    views.setTextColour(context, R.id.row_time, if (row.on) R.color.good else R.color.accent)
    views.setTextViewText(R.id.row_title, row.title)
    views.setViewVisibility(R.id.row_more, if (hidden > 0) View.VISIBLE else View.GONE)
    views.setTextViewText(R.id.row_more, "+$hidden more")
    return views
}

private fun bigSize(top: Top, wide: Boolean, tall: Boolean): Float = when {
    top.clock && top.big.length <= 5 -> if (wide && tall) 40f else if (wide) 34f else 30f
    wide -> if (tall) 30f else 28f
    top.big.length <= 10 -> 22f
    else -> if (top.big.length <= 12) 20f else 16f
}

private fun colourOf(tone: Tone): Int = when (tone) {
    Tone.GOOD -> R.color.good
    Tone.LATE -> R.color.late
    Tone.BAD -> R.color.bad
    Tone.PLAIN -> R.color.text
    Tone.QUIET -> R.color.muted
}

fun opening(context: Context, page: Page): PendingIntent {
    val intent = Intent(context, MainActivity::class.java).setAction("home.hub.app.OPEN").putExtra(MainActivity.PAGE, page.name)
    return PendingIntent.getActivity(context, 10 + page.ordinal, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
}
