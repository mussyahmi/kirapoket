package my.kirapoket.app

import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.material3.Typography
import my.kirapoket.R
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

/** A size from the web's type scale, which is in px; one px is one sp. */
private fun Tokens.typeSp(name: String): TextUnit =
    (typeScale[name] ?: error("No \"$name\" in the type scale")).sp

private fun Tokens.radiusDp(role: String): Dp =
    (radius[role] ?: error("No radius role '$role'")).dp

/** Buttons, chips, tabs and segmented controls: fully round. */
val PillShape = CircleShape

/**
 * The tokens that Material 3's own [MaterialTheme] has nowhere to put:
 * KiraPoket's semantic palette and the category and account identity colours.
 * Reached as `KiraTheme.success`, alongside `MaterialTheme.colorScheme`.
 */
class KiraColors(
    private val tokens: Tokens,
    /** The app's own light or dark ([ThemeChoice]), which may differ from the phone's. */
    val dark: Boolean,
) {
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
        //
        // Every slot is filled, not only the obvious ones. An unfilled slot
        // keeps Material's default violet, and components reach for slots
        // nobody thinks of: the floating button is primaryContainer, the
        // selected tab is secondaryContainer and its label secondary, the
        // bottom bar and sheets are surfaceContainer. All of those showed up
        // violet, or vanished, on the first screen that used them.
        val c = { name: String -> tokens.composeColor(name, dark) }
        val base = if (dark) darkColorScheme() else lightColorScheme()
        base.copy(
            primary = c("primary"),
            onPrimary = c("primary-foreground"),
            // The solid brand action, as the web's primary button is.
            primaryContainer = c("primary"),
            onPrimaryContainer = c("primary-foreground"),
            inversePrimary = c("primary"),
            // Material's "secondary" is an accent for text and icons; the
            // web's is a neutral button fill. So the text role takes the
            // foreground, and the container takes the web's quiet accent,
            // which is what the web's own selected states use.
            secondary = c("foreground"),
            onSecondary = c("background"),
            secondaryContainer = c("accent"),
            onSecondaryContainer = c("accent-foreground"),
            tertiary = c("primary"),
            onTertiary = c("primary-foreground"),
            tertiaryContainer = c("accent"),
            onTertiaryContainer = c("accent-foreground"),
            background = c("background"),
            onBackground = c("foreground"),
            surface = c("card"),
            onSurface = c("card-foreground"),
            surfaceVariant = c("muted"),
            onSurfaceVariant = c("muted-foreground"),
            // Bars, sheets, dialogs and menus: the web's popover surface.
            surfaceContainerLowest = c("popover"),
            surfaceContainerLow = c("popover"),
            surfaceContainer = c("popover"),
            surfaceContainerHigh = c("popover"),
            surfaceContainerHighest = c("popover"),
            surfaceBright = c("popover"),
            surfaceDim = c("background"),
            // No brand tint washed over raised surfaces.
            surfaceTint = c("card"),
            inverseSurface = c("foreground"),
            inverseOnSurface = c("background"),
            error = c("destructive"),
            errorContainer = c("danger-soft"),
            onErrorContainer = c("danger-strong"),
            outline = c("border"),
            outlineVariant = c("border"),
        )
    }

    val shapes = remember {
        // Radius roles, not a ramp. Material's own components pick a slot:
        // text fields and menus take extraSmall, chips small, cards medium,
        // dialogs extraLarge. Buttons are already pills.
        val field = RoundedCornerShape(tokens.radiusDp("field"))
        val panel = RoundedCornerShape(tokens.radiusDp("panel"))
        Shapes(
            extraSmall = field,
            small = field,
            medium = RoundedCornerShape(tokens.radiusDp("card")),
            large = panel,
            extraLarge = panel,
        )
    }

    CompositionLocalProvider(
        LocalKiraColors provides remember(dark) { KiraColors(tokens, dark) },
        LocalKiraSpacing provides remember { KiraSpacing(tokens.spacing) },
    ) {
        MaterialTheme(
            colorScheme = colorScheme,
            shapes = shapes,
            typography = remember { kiraTypography(tokens) },
            content = content,
        )
    }
}

// ── Type ──────────────────────────────────────────────────────────────────

/**
 * Nunito, the web's typeface (`next/font/google` in `src/app/layout.tsx`).
 * One static file per weight, cut from Google Fonts' variable Nunito with
 * fonttools' instancer. Not the variable file itself: Compose loaded it once
 * and drew every weight at that one instance, so bold headings came out
 * regular.
 */
private val Nunito = FontFamily(
    Font(R.font.nunito_400, FontWeight.Normal),
    Font(R.font.nunito_500, FontWeight.Medium),
    Font(R.font.nunito_600, FontWeight.SemiBold),
    Font(R.font.nunito_700, FontWeight.Bold),
    Font(R.font.nunito_800, FontWeight.ExtraBold),
)

/**
 * Material's roles filled from the web's type scale (`typeScale` in the
 * tokens fixture), with Tailwind's line height for each size and no extra
 * letter spacing, which Tailwind does not add either. Material's own
 * defaults put an 11sp label and a 28sp headline on screen, neither of which
 * the web's scale has.
 */
private fun kiraTypography(tokens: Tokens): Typography {
    fun style(size: String, weight: Int = 400) = TextStyle(
        fontFamily = Nunito,
        fontWeight = FontWeight(weight),
        fontSize = tokens.typeSp(size),
        lineHeight = TAILWIND_LEADING.getValue(size).sp,
        letterSpacing = 0.sp,
    )
    return Typography(
        displayLarge = style("4xl", 700),
        displayMedium = style("4xl", 700),
        displaySmall = style("3xl", 700),
        headlineLarge = style("3xl", 700),
        // The confirm step's amount: the web's text-3xl bold.
        headlineMedium = style("3xl", 700),
        headlineSmall = style("2xl", 600),
        titleLarge = style("xl", 600),
        // Sheet and dialog titles: the web's DialogTitle is text-lg semibold.
        titleMedium = style("lg", 600),
        titleSmall = style("sm", 600),
        bodyLarge = style("base"),
        bodyMedium = style("sm"),
        bodySmall = style("xs"),
        // Buttons and field labels: text-sm font-medium, as the web's are.
        labelLarge = style("sm", 500),
        labelMedium = style("xs", 500),
        labelSmall = style("xs", 500),
    )
}

/** Tailwind's default line height for each text size, in the same units. */
private val TAILWIND_LEADING = mapOf(
    "xs" to 16, "sm" to 20, "base" to 24, "lg" to 28,
    "xl" to 28, "2xl" to 32, "3xl" to 36, "4xl" to 40,
)
