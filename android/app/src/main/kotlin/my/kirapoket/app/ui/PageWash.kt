package my.kirapoket.app.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale
import my.kirapoket.app.KiraTheme

/**
 * The page wash, as the web's `--page-wash` (globals.css): MariSolat's glow
 * behind the top of the page, in KiraPoket's brand colour. A radial ellipse
 * 130% wide and 95% tall centred at 50%, -10%, the brand at 22% (26% dark)
 * fading out by 78%.
 */
@Composable
fun pageWash(): Color {
    val strength = if (KiraTheme.colors.dark) 0.26f else 0.22f
    return MaterialTheme.colorScheme.primary.copy(alpha = strength)
}

/** Draws the wash, moved up by [scrolled] px so it scrolls away with the page. */
fun DrawScope.drawPageWash(color: Color, scrolled: Float) {
    val h = size.height
    if (scrolled >= h) return
    val rx = size.width * 1.3f
    val ry = h * 0.95f
    val centre = Offset(size.width / 2f, -0.1f * h - scrolled)
    // A circle of radius rx, squashed to ry: a radial gradient is circular.
    scale(scaleX = 1f, scaleY = ry / rx, pivot = centre) {
        drawCircle(
            Brush.radialGradient(
                0f to color,
                0.78f to Color.Transparent,
                center = centre,
                radius = rx,
            ),
            radius = rx,
            center = centre,
        )
    }
}
