package my.kirapoket.app

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import my.kirapoket.core.Tokens

/**
 * The web client's design tokens, as a Compose theme.
 *
 * Nothing here chooses a colour. Every value comes from
 * `fixtures/tokens.json`, which the web client generates from `globals.css`,
 * so changing a brand colour is a one-file change in the web repo that both
 * clients pick up. See `android/README.md` for what is deliberately not
 * shared.
 */

// Named `composeColor`, not `color`: a member function always wins over an
// extension with the same signature, so `color` here would silently resolve to
// Tokens.color and hand back a ColorToken instead of a Compose Color.
private fun Tokens.composeColor(name: String, dark: Boolean) = Color(color(name, dark).argbInt)

private fun Tokens.radiusDp(role: String): Dp =
    (radius[role] ?: error("No radius role '$role'")).dp

/**
 * The tokens that Material 3's own [MaterialTheme] has nowhere to put:
 * KiraPoket's semantic palette and the category and account identity colours.
 * Reached as `KiraTheme.success`, alongside `MaterialTheme.colorScheme`.
 */
class KiraColors(private val tokens: Tokens, private val dark: Boolean) {
    private fun c(name: String) = tokens.composeColor(name, dark)

    val success = c("success")
    val successSoft = c("success-soft")
    val successStrong = c("success-strong")
    val danger = c("danger")
    val dangerSoft = c("danger-soft")
    val dangerStrong = c("danger-strong")
    val warning = c("warning")
    val warningSoft = c("warning-soft")
    val warningStrong = c("warning-strong")
    val info = c("info")
    val infoSoft = c("info-soft")
    val infoStrong = c("info-strong")

    /** Needs, Wants and Savings: the three level-1 roots, always these. */
    val catNeeds = c("cat-needs")
    val catWants = c("cat-wants")
    val catSavings = c("cat-savings")

    fun account(type: String) = c("acct-$type")

    /**
     * Elevation in dp for a web `shadow-e1`..`e5` level. A judged equivalent
     * rather than a conversion, because Compose draws one shadow where the
     * web composes two. Pick by z-position, never by looks.
     */
    fun elevation(level: String): Dp = tokens.elevationDp(level).dp
}

val LocalKiraColors: ProvidableCompositionLocal<KiraColors> =
    staticCompositionLocalOf { error("KiraTheme is missing from this tree") }

val LocalKiraSpacing: ProvidableCompositionLocal<KiraSpacing> =
    staticCompositionLocalOf { error("KiraTheme is missing from this tree") }

/**
 * The spacing ramp, named.
 *
 * The values come from the web's own ramp in `tokens.json`, in its order:
 * 2, 4, 8, 12, 16, 24, 32, 48, 64. Named rather than indexed, because
 * `space[5]` at a call site tells a reader nothing, and the whole point of a
 * ramp whose steps are 25% apart is that choosing between them is meaningful.
 */
class KiraSpacing(private val ramp: List<Int>) {
    private fun step(i: Int): Dp = ramp.getOrElse(i) { 0 }.dp

    val xxs = step(0) // 2
    val xs = step(1) // 4
    val sm = step(2) // 8
    val md = step(3) // 12
    val lg = step(4) // 16
    val xl = step(5) // 24
    val xxl = step(6) // 32
    val xxxl = step(7) // 48
}

object KiraTheme {
    val colors: KiraColors
        @Composable get() = LocalKiraColors.current

    val spacing: KiraSpacing
        @Composable get() = LocalKiraSpacing.current

    /** Android's 48dp floor, not the web's 44px. A deliberate divergence. */
    val touchTarget: Dp
        @Composable get() = Tokens.current.divergences.touchTarget.value.dp
}

@Composable
fun KiraPoketTheme(
    dark: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val tokens = Tokens.current

    val colorScheme = remember(dark) {
        // Material 3's slots, filled from the web's names. The mapping is
        // one-way on purpose: the web vocabulary is the one both clients and
        // the design docs already use.
        val base = if (dark) darkColorScheme() else lightColorScheme()
        base.copy(
            primary = tokens.composeColor("primary", dark),
            onPrimary = tokens.composeColor("primary-foreground", dark),
            secondary = tokens.composeColor("secondary", dark),
            onSecondary = tokens.composeColor("secondary-foreground", dark),
            background = tokens.composeColor("background", dark),
            onBackground = tokens.composeColor("foreground", dark),
            surface = tokens.composeColor("card", dark),
            onSurface = tokens.composeColor("card-foreground", dark),
            surfaceVariant = tokens.composeColor("muted", dark),
            onSurfaceVariant = tokens.composeColor("muted-foreground", dark),
            error = tokens.composeColor("destructive", dark),
            outline = tokens.composeColor("border", dark),
        )
    }

    val shapes = remember {
        // Radius roles, not a ramp: controls, cards, overlays. Material's
        // small/medium/large are the closest three slots it offers.
        Shapes(
            small = RoundedCornerShape(tokens.radiusDp("lg")),
            medium = RoundedCornerShape(tokens.radiusDp("xl")),
            large = RoundedCornerShape(tokens.radiusDp("2xl")),
        )
    }

    CompositionLocalProvider(
        LocalKiraColors provides remember(dark) { KiraColors(tokens, dark) },
        LocalKiraSpacing provides remember { KiraSpacing(tokens.spacing) },
    ) {
        MaterialTheme(colorScheme = colorScheme, shapes = shapes, content = content)
    }
}
