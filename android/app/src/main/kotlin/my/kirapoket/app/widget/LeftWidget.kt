package my.kirapoket.app.widget

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Build
import android.widget.RemoteViews
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.unit.ColorProvider
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import java.time.LocalDate
import my.kirapoket.R
import my.kirapoket.app.MainActivity
import my.kirapoket.core.Tokens

/**
 * The home-screen widget: Home's question, "how much is left until payday?",
 * without opening the app.
 *
 * Everything it says comes from [widgetLines], over the snapshot Home wrote
 * ([WidgetStore]); this file only lays it out. Glance, so it is Compose-like,
 * but drawn as RemoteViews by the launcher: no custom fonts (Glance takes
 * system family names only, so Nunito is out and the system font stands in)
 * and no letter spacing, which is why the caption alone is a plain
 * RemoteViews layout.
 */
class LeftWidget : GlanceAppWidget() {

    // Two layouts: the 2x2 it is placed at, and a wider one once stretched,
    // where the hero can be the size Home gives it.
    override val sizeMode = SizeMode.Responsive(setOf(SMALL, WIDE))

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            val changes = remember { WidgetStore.changes(context) }
            val snapshot by changes.collectAsState(initial = WidgetStore.read(context))
            LeftWidgetContent(widgetLines(snapshot, LocalDate.now()))
        }
    }

    internal companion object {
        val SMALL = DpSize(110.dp, 110.dp)
        val WIDE = DpSize(180.dp, 110.dp)
    }
}

class LeftWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = LeftWidget()
}

/** One token, light and dark, as the app's theme reads it. */
private class DayNight(val day: Color, val night: Color) {
    /** For Glance, which switches between the two itself. */
    val provider: ColorProvider get() = ColorProvider(day = day, night = night)
}

private fun token(name: String): DayNight {
    val tokens = Tokens.current
    return DayNight(
        day = Color(tokens.color(name, dark = false).argbInt),
        night = Color(tokens.color(name, dark = true).argbInt),
    )
}

private fun typeSp(name: String) = (Tokens.current.typeScale[name] ?: error("No \"$name\" in the type scale")).sp

private fun spaceDp(index: Int) = Tokens.current.spacing[index].dp

@Composable
private fun LeftWidgetContent(lines: WidgetLines) {
    val context = LocalContext.current
    val card = token("card")
    val ink = token("card-foreground")
    val muted = token("muted-foreground")
    val wide = LocalSize.current.width >= LeftWidget.WIDE.width

    // Tap anywhere: the app, as its launcher icon opens it.
    val open = Intent(context, MainActivity::class.java)
        .setAction(Intent.ACTION_MAIN)
        .addCategory(Intent.CATEGORY_LAUNCHER)

    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .appWidgetBackground()
            .background(card.provider)
            // Cards are `xl` (DESIGN.md, Surfaces); drawn on Android 12 and later.
            .cornerRadius((Tokens.current.radius["xl"] ?: 16.0).toFloat().dp)
            .padding(spaceDp(4)) // lg
            .clickable(actionStartActivity(open)),
    ) {
        // The caption has the full width: beside the + it was cut to
        // "LEFT THIS C…" on a 2x2.
        // In a Row, weighted, as before: a remote view given fillMaxWidth in
        // the Column took the whole height and pushed the figures out.
        lines.caption?.let {
            Row(GlanceModifier.fillMaxWidth()) { Caption(it, muted, GlanceModifier.defaultWeight()) }
        }
        Spacer(GlanceModifier.defaultWeight())
        lines.amount?.let {
            Text(
                text = it,
                maxLines = 1,
                style = TextStyle(
                    // The one number, the largest thing (DESIGN.md, Numbers):
                    // text-4xl on Home, stepped down to fit a 2x2.
                    fontSize = typeSp(if (wide) "3xl" else "2xl"),
                    // Bold at most.
                    fontWeight = FontWeight.Bold,
                    color = (if (lines.over) token("danger") else ink).provider,
                ),
            )
            Spacer(GlanceModifier.height(spaceDp(1))) // xs
        }
        // The day line, and the + at the foot on the right, under the thumb.
        Row(
            modifier = GlanceModifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = lines.line,
                maxLines = if (lines.amount == null) 3 else 1,
                modifier = GlanceModifier.defaultWeight(),
                style = if (lines.amount == null) {
                    // No figures: the message is all there is, so it reads as text.
                    TextStyle(fontSize = typeSp("sm"), fontWeight = FontWeight.Medium, color = ink.provider)
                } else {
                    TextStyle(fontSize = typeSp("xs"), color = muted.provider)
                },
            )
            if (lines.amount != null) AddButton(context)
        }
    }
}

/**
 * "LEFT THIS CYCLE": tiny capitals with tracking, as Home's card label. A
 * RemoteViews TextView, because Glance's text has no letter spacing.
 */
@Composable
private fun Caption(text: String, color: DayNight, modifier: GlanceModifier) {
    val context = LocalContext.current
    val views = RemoteViews(context.packageName, R.layout.widget_caption).apply {
        setTextViewText(R.id.widget_caption, text)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Follows the system's light and dark without a redraw.
            setColorInt(R.id.widget_caption, "setTextColor", color.day.toArgb(), color.night.toArgb())
        } else {
            val night = context.resources.configuration.uiMode and
                Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
            setTextColor(R.id.widget_caption, (if (night) color.night else color.day).toArgb())
        }
    }
    AndroidRemoteViews(views, modifier)
}

/**
 * The add button: the bottom bar's +, a solid orange circle the size of the
 * touch floor (48dp), its glyph in the primary's own foreground.
 */
@Composable
private fun AddButton(context: Context) {
    // Its own action, so the PendingIntent is not conflated with the card's.
    val add = Intent(context, MainActivity::class.java)
        .setAction(MainActivity.ACTION_ADD)
        .putExtra(MainActivity.EXTRA_ADD, true)
    Box(
        modifier = GlanceModifier
            .size(Tokens.current.divergences.touchTarget.value.dp)
            .clickable(actionStartActivity(add)),
        contentAlignment = Alignment.Center,
    ) {
        // A tinted oval, not a rounded background: Glance rounds corners
        // only from Android 12, and minSdk is 26.
        Image(
            provider = ImageProvider(R.drawable.widget_circle),
            contentDescription = null,
            modifier = GlanceModifier.fillMaxSize(),
            colorFilter = ColorFilter.tint(token("primary").provider),
        )
        Image(
            provider = ImageProvider(R.drawable.ic_plus),
            contentDescription = "Add transaction",
            modifier = GlanceModifier.size(24.dp),
            colorFilter = ColorFilter.tint(token("primary-foreground").provider),
        )
    }
}
