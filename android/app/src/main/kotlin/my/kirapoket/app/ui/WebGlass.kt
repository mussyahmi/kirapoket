package my.kirapoket.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.BlurredEdgeTreatment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.draw.innerShadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import dev.chrisbanes.haze.HazeInput
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.blur.HazeBlurStyle
import dev.chrisbanes.haze.blur.HazeColorEffect
import dev.chrisbanes.haze.blur.hazeBlur

/**
 * The web's glass, value for value, so the phone looks like the website
 * rather than like its own idea of glass. Each recipe names the Tailwind
 * classes it copies (`AppShell.tsx` GLASS, the header, `ui/dropdown-menu`).
 *
 * The shadow is drawn, not a layer: under a `Modifier.shadow` layer Haze's
 * blur quietly switched off and the bar was a tint over sharp text. The clip
 * comes after the shadow, so the blur stays inside the shape and the shadow
 * outside it.
 */
data class GlassRecipe(
    val tint: Color,
    val blur: Dp,
    val saturation: Float,
    val border: Color,
    /** The `--shadow-lit` top edge. */
    val lit: Color,
    /** The top-down sheen across it, or none. */
    val gloss: Brush?,
    val elevation: Elevation?,
)

/** The web's `--shadow-e3` and `--shadow-e4`, in each theme. */
enum class Elevation { E3, E4 }

@Composable
private fun isDark() = MaterialTheme.colorScheme.background.luminance() < 0.5f

/**
 * The bottom bar's capsule, the web's GLASS: `bg-white/20 dark:bg-white/[0.04]`,
 * `backdrop-blur-sm backdrop-saturate-[2.2]`, a 6% hairline, e4 and lit, and
 * the gloss span (`from-white/30 via-transparent to-white/[0.06]`).
 */
@Composable
fun capsuleGlass(): GlassRecipe {
    val dark = isDark()
    return GlassRecipe(
        tint = Color.White.copy(alpha = if (dark) 0.04f else 0.20f),
        blur = 4.dp,
        saturation = 2.2f,
        border = if (dark) Color.White.copy(alpha = 0.06f) else Color.Black.copy(alpha = 0.06f),
        lit = Color.White.copy(alpha = if (dark) 0.10f else 0.55f),
        gloss = if (dark) {
            Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.12f), Color.Transparent, Color.White.copy(alpha = 0.02f)))
        } else {
            Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.30f), Color.Transparent, Color.White.copy(alpha = 0.06f)))
        },
        elevation = Elevation.E4,
    )
}

/**
 * A menu or a message, the web's dropdown and toast: `bg-popover/90
 * backdrop-blur-xl backdrop-saturate-[2.2]`, a 10% ring, e3 and lit.
 */
@Composable
fun popoverGlass(): GlassRecipe {
    val scheme = MaterialTheme.colorScheme
    val dark = isDark()
    return GlassRecipe(
        tint = scheme.surface.copy(alpha = 0.9f),
        blur = 24.dp,
        saturation = 2.2f,
        border = scheme.onSurface.copy(alpha = 0.10f),
        lit = Color.White.copy(alpha = if (dark) 0.10f else 0.55f),
        gloss = null,
        elevation = Elevation.E3,
    )
}

/** The header once scrolled: `bg-background/60 backdrop-blur-xl backdrop-saturate-[1.8]`. */
@Composable
fun headerGlassStyle(): HazeBlurStyle {
    val background = MaterialTheme.colorScheme.background
    return remember(background) { blurStyle(background.copy(alpha = 0.6f), 24.dp, 1.8f, null) }
}

private fun blurStyle(tint: Color, blur: Dp, saturation: Float, shape: Shape?) = HazeBlurStyle {
    blurRadius(blur)
    colorEffects(
        listOf(
            HazeColorEffect.colorFilter(ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(saturation) })),
            HazeColorEffect.tint(tint),
        ),
    )
    if (shape != null) blurredEdgeTreatment(BlurredEdgeTreatment(shape))
}

/** Draws [recipe] over whatever [state]'s source has under this element. */
@Composable
fun Modifier.webGlass(state: HazeState, shape: Shape, recipe: GlassRecipe): Modifier {
    val dark = isDark()
    val style = remember(recipe, shape) { blurStyle(recipe.tint, recipe.blur, recipe.saturation, shape) }
    var m = this
    recipe.elevation?.let { m = m.webShadow(shape, it, dark) }
    // Clipped after the shadow, so the shadow still spills outside.
    m = m.clip(shape).hazeBlur(HazeInput.Sources(state), style)
    recipe.gloss?.let { m = m.background(it, shape) }
    return m
        .border(1.dp, recipe.border, shape)
        .innerShadow(shape, Shadow(radius = 1.dp, color = recipe.lit, offset = DpOffset(0.dp, 1.dp)))
}

/** The web's two-part elevation shadow, drawn (no layer, so nothing is clipped). */
fun Modifier.webShadow(shape: Shape, elevation: Elevation, dark: Boolean): Modifier {
    val ink = if (dark) Color.Black else Color(0xFF1E1712)
    return when (elevation) {
        Elevation.E4 -> this
            .dropShadow(shape, Shadow(radius = 32.dp, spread = (-12).dp, offset = DpOffset(0.dp, 20.dp), color = ink.copy(alpha = if (dark) 0.62f else 0.18f)))
            .dropShadow(shape, Shadow(radius = 6.dp, spread = (-2).dp, offset = DpOffset(0.dp, 2.dp), color = ink.copy(alpha = if (dark) 0.20f else 0.04f)))
        Elevation.E3 -> this
            .dropShadow(shape, Shadow(radius = 20.dp, spread = (-8).dp, offset = DpOffset(0.dp, 12.dp), color = ink.copy(alpha = if (dark) 0.55f else 0.14f)))
            .dropShadow(shape, Shadow(radius = 4.dp, spread = (-2).dp, offset = DpOffset(0.dp, 2.dp), color = ink.copy(alpha = if (dark) 0.25f else 0.05f)))
    }
}
