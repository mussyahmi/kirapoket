package my.kirapoket.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * The design tokens, read from the web client's own `fixtures/tokens.json`.
 *
 * Unlike the money modules, nothing here is ported. The web generator writes
 * the palette and the ramps, that file is packaged into this module, and it is
 * parsed at runtime. There is no second copy of a colour to go stale, which is
 * the whole reason to do it this way rather than hand-writing a Kotlin palette
 * and pinning it with a test: a test tells you the two disagree, one source
 * means they cannot.
 *
 * Colours arrive as `#AARRGGBB`. Compose wants a packed int, which is what
 * [ColorToken.argbInt] gives, so this module still needs no Android types.
 */

@Serializable
data class ColorToken(
    /** `#AARRGGBB`, exactly as the generator wrote it. */
    val argb: String,
    /** The authored OKLCH, kept so a diff shows what a change meant. */
    val source: String,
    /** True when the authored colour is outside sRGB and was gamut-mapped. */
    @SerialName("gamutMapped") val gamutMapped: Boolean = false,
) {
    /**
     * The colour as `Compose`'s `Color(Int)` wants it.
     *
     * `toLong` then `toInt`, not `toInt` directly: an opaque colour has the
     * high bit set, so `"FFD93400".toInt(16)` overflows and throws.
     */
    val argbInt: Int
        get() = argb.removePrefix("#").toLong(16).toInt()
}

@Serializable
data class Palettes(
    val light: Map<String, ColorToken>,
    val dark: Map<String, ColorToken>,
)

@Serializable
data class ElevationDivergence(val why: String, val dp: Map<String, Int>)

@Serializable
data class TouchTargetDivergence(val why: String, val value: Int)

/**
 * The places Android deliberately does not match the web, written down so a
 * difference is a decision someone made rather than a bug someone missed.
 */
@Serializable
data class Divergences(
    val elevation: ElevationDivergence,
    @SerialName("touchTargetDp") val touchTarget: TouchTargetDivergence,
)

@Serializable
data class Tokens(
    val note: String,
    val colors: Palettes,
    /** The spacing ramp in dp, smallest first. */
    val spacing: List<Int>,
    /** `xs` to `4xl`, in sp. */
    @SerialName("typeScale") val typeScale: Map<String, Int>,
    /** Percentages, not fractions. */
    val opacity: List<Int>,
    /** Role to dp. Roles, not a ramp: see the Systems block. */
    val radius: Map<String, Double>,
    @SerialName("containerWidths") val containerWidths: Map<String, Int>,
    val divergences: Divergences,
) {
    /** A colour by its CSS custom-property name, without the leading `--`. */
    fun color(name: String, dark: Boolean): ColorToken {
        val palette = if (dark) colors.dark else colors.light
        return palette[name]
            ?: error(
                "No design token named '$name'. It must exist in both :root and " +
                    ".dark in globals.css, then `npm run fixtures` in the web repo.",
            )
    }

    /** Elevation in dp for a web `shadow-e1`..`e5` level. */
    fun elevationDp(level: String): Int =
        divergences.elevation.dp[level]
            ?: error("No elevation level '$level'. Expected one of e1 to e5.")

    companion object {
        private val json = Json { ignoreUnknownKeys = true }

        /**
         * Loads the tokens packaged with this module.
         *
         * Cached, because parsing 15 KB of JSON on every recomposition would
         * be an odd way to save a few kilobytes of generated Kotlin.
         */
        val current: Tokens by lazy { load() }

        fun load(): Tokens {
            val text = Tokens::class.java.getResourceAsStream("/fixtures/tokens.json")
                ?.bufferedReader()
                ?.readText()
                ?: error(
                    "fixtures/tokens.json is not on the classpath. It is copied " +
                        "from the web client's fixtures/ directory by this module's " +
                        "build; run `npm run fixtures` in the repo root.",
                )
            return json.decodeFromString<Tokens>(text)
        }
    }
}
