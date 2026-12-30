package my.kirapoket.app.widget

import android.content.Context
import android.content.Intent
import android.util.TypedValue
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import androidx.core.content.res.ResourcesCompat
import kotlin.math.ceil
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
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
 * but drawn as RemoteViews by the launcher. Glance's text takes no custom
 * font and no letter spacing, so every line is a plain RemoteViews TextView
 * ([RemoteText]) carrying Nunito, as the app and the iPhone's widget do.
 */
class LeftWidget : GlanceAppWidget() {

    // Its real size, not a bucket: the text is drawn to fit it (PaintedText),
    // and a bucket's 110dp shrank the figures on a 150dp 2x2. Past WIDE the
    // hero can be the size Home gives it.
    override val sizeMode = SizeMode.Exact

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
    val size = LocalSize.current
    val wide = size.width >= LeftWidget.WIDE.width
    // What the lines may fill: the widget less its padding on both sides.
    val inner = size.width - spaceDp(4) * 2
    val touch = Tokens.current.divergences.touchTarget.value.dp

    // Tap anywhere: the app, as its launcher icon opens it.
    val open = Intent(context, MainActivity::class.java)
        .setAction(Intent.ACTION_MAIN)
        .addCategory(Intent.CATEGORY_LAUNCHER)

    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .appWidgetBackground()
            .background(card.provider)
            // The card role (DESIGN.md, Surfaces); drawn on Android 12 and later.
            .cornerRadius((Tokens.current.radius["card"] ?: error("No radius role 'card'")).toFloat().dp)
            .padding(spaceDp(4)) // lg
            .clickable(actionStartActivity(open)),
    ) {
        // The caption has the full width: beside the + it was cut to
        // "LEFT THIS C…" on a 2x2.
        // In a Row, weighted, as before: a remote view given fillMaxWidth in
        // the Column took the whole height and pushed the figures out.
        lines.caption?.let {
            PaintedText(it, R.font.nunito_500, typeSp("xs").value, muted, inner, letterSpacing = 0.05f)
        }
        Spacer(GlanceModifier.defaultWeight())
        lines.amount?.let {
            // The one number, the largest thing (DESIGN.md, Numbers): text-4xl
            // on Home, stepped down to fit a 2x2. Bold at most.
            PaintedText(it, R.font.nunito_700, typeSp(if (wide) "3xl" else "2xl").value, if (lines.over) token("danger") else ink, inner)
            Spacer(GlanceModifier.height(spaceDp(1))) // xs
        }
        // The day line, and the + at the foot on the right, under the thumb.
        Row(
            modifier = GlanceModifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (lines.amount == null) {
                // No figures: the message is all there is, so it reads as text.
                PaintedText(lines.line, R.font.nunito_500, typeSp("sm").value, ink, inner, maxLines = 3)
            } else {
                PaintedText(lines.line, R.font.nunito_400, typeSp("xs").value, muted, inner - touch)
                Spacer(GlanceModifier.defaultWeight())
            }
            if (lines.amount != null) AddButton(context)
        }
    }
}

/**
 * The widget's text, drawn into an image in Nunito. Glance's own text takes
 * no custom font, and a launcher ignores an app font set on a RemoteViews
 * TextView, so this is how the widget reads in Nunito as the app and the
 * iPhone's widget do. The image is drawn white and tinted with the token,
 * which keeps light and dark switching without a redraw, as the + does.
 *
 * Too long for [maxWidth], one line shrinks to fit (to 0.6, as the iPhone's
 * minimumScaleFactor), then ends in an ellipsis; [maxLines] above one wraps.
 */
@Composable
private fun PaintedText(
    text: String,
    font: Int,
    sizeSp: Float,
    color: DayNight,
    maxWidth: Dp,
    modifier: GlanceModifier = GlanceModifier,
    letterSpacing: Float = 0f,
    maxLines: Int = 1,
) {
    val context = LocalContext.current
    val bitmap = remember(text, font, sizeSp, maxWidth, letterSpacing, maxLines) {
        paintText(context, text, font, sizeSp, maxWidth, letterSpacing, maxLines)
    }
    // Its own size, exactly: left to wrap, a launcher scaled it down.
    val density = context.resources.displayMetrics.density
    Image(
        provider = ImageProvider(bitmap),
        contentDescription = text,
        modifier = modifier.size((bitmap.width / density).dp, (bitmap.height / density).dp),
        colorFilter = ColorFilter.tint(color.provider),
    )
}

private fun paintText(
    context: Context,
    text: String,
    font: Int,
    sizeSp: Float,
    maxWidth: Dp,
    letterSpacing: Float,
    maxLines: Int,
): Bitmap {
    val metrics = context.resources.displayMetrics
    val width = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, maxWidth.value, metrics).toInt().coerceAtLeast(1)
    val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = ResourcesCompat.getFont(context, font)
        textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sizeSp, metrics)
        this.letterSpacing = letterSpacing
        color = android.graphics.Color.WHITE
    }
    if (maxLines == 1) {
        val natural = paint.measureText(text)
        if (natural > width) paint.textSize *= maxOf(0.6f, width / natural)
    }
    val layout = StaticLayout.Builder
        .obtain(text, 0, text.length, paint, if (maxLines == 1) ceil(paint.measureText(text)).toInt().coerceIn(1, width) else width)
        .setMaxLines(maxLines)
        .setEllipsize(TextUtils.TruncateAt.END)
        .setIncludePad(false)
        .build()
    val w = (0 until layout.lineCount).maxOf { ceil(layout.getLineWidth(it)).toInt() }.coerceAtLeast(1)
    val bitmap = Bitmap.createBitmap(w, layout.height.coerceAtLeast(1), Bitmap.Config.ARGB_8888)
    bitmap.density = metrics.densityDpi
    layout.draw(Canvas(bitmap))
    return bitmap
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
