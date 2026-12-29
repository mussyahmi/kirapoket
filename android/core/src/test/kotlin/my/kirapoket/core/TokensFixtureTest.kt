package my.kirapoket.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

/**
 * The design tokens, held to `fixtures/tokens.json`.
 *
 * The money fixtures guard a port: two implementations of the same arithmetic
 * that must agree. These guard a pipeline instead. There is only one palette,
 * so the question is not "do the clients agree" but "does the file still
 * arrive, still parse, and still contain a usable theme". A build that
 * packaged nothing would otherwise fail at launch on a device.
 */
class TokensFixtureTest {

    private val tokens = Tokens.load()

    @Test
    fun `the generated tokens are packaged and parse`() {
        assertTrue(
            tokens.note.contains("globals.css"),
            "the note should say where these came from, got: ${tokens.note}",
        )
        assertTrue(tokens.colors.light.isNotEmpty(), "the light palette is empty")
        assertTrue(tokens.colors.dark.isNotEmpty(), "the dark palette is empty")
    }

    @Test
    fun `both themes define the same colours`() {
        assertEquals(
            tokens.colors.light.keys.sorted(),
            tokens.colors.dark.keys.sorted(),
            "a colour exists in one theme only, so one mode would render a hole",
        )
    }

    @Test
    fun `every colour packs into an ARGB int`() {
        for ((theme, palette) in listOf("light" to tokens.colors.light, "dark" to tokens.colors.dark)) {
            for ((name, token) in palette) {
                val packed = token.argbInt
                val alpha = (packed ushr 24) and 0xFF
                assertTrue(
                    alpha in 0..255,
                    "$theme.$name produced a nonsense alpha from ${token.argb}",
                )
            }
        }
    }

    @Test
    fun `an opaque colour survives the sign bit`() {
        // The trap this guards: "FFD93400".toInt(16) overflows and throws,
        // because an opaque colour has the top bit set.
        //
        // Deliberately not pinned to a literal colour. tokens.json is the one
        // source both clients read, so there is no drift here to catch, and a
        // hardcoded brand colour would only mean the Android build goes red
        // every time someone legitimately retunes the palette.
        val primary = tokens.color("primary", dark = false)
        assertEquals(0xFF, (primary.argbInt ushr 24) and 0xFF, "alpha was lost")
        assertEquals(
            primary.argb.removePrefix("#").lowercase(),
            primary.argbInt.toUInt().toString(16).padStart(8, '0'),
            "packing and unpacking disagree",
        )
    }

    @Test
    fun `a translucent colour keeps its alpha`() {
        // --border in dark mode is oklch(1 0 0 / 10%).
        val border = tokens.color("border", dark = true)
        val alpha = (border.argbInt ushr 24) and 0xFF
        assertTrue(alpha < 0xFF, "the dark border should be translucent, got $alpha")
    }

    @Test
    fun `the colours the app is about to use all exist`() {
        for (name in listOf(
            "background", "foreground", "card", "card-foreground",
            "primary", "primary-foreground", "secondary", "muted",
            "muted-foreground", "destructive", "border", "success",
            "danger", "warning", "info",
            "cat-needs", "cat-wants", "cat-savings",
        )) {
            tokens.color(name, dark = false)
            tokens.color(name, dark = true)
        }
    }

    @Test
    fun `asking for a colour that does not exist says what to do`() {
        val error = assertFailsWith<IllegalStateException> {
            tokens.color("there-is-no-such-colour", dark = false)
        }
        assertTrue(
            error.message!!.contains("globals.css"),
            "the error should point at the source file, got: ${error.message}",
        )
    }

    @Test
    fun `light and dark are genuinely different themes`() {
        assertNotEquals(
            tokens.color("background", dark = false).argb,
            tokens.color("background", dark = true).argb,
        )
    }

    // The ramps below are checked for shape, not for exact numbers. The web
    // repo's own tests assert the values and the 25% rule; repeating them here
    // would just mean two places to edit when the ramp is legitimately retuned.

    @Test
    fun `the spacing ramp arrives, ascending`() {
        assertTrue(tokens.spacing.size >= 6, "the spacing ramp looks truncated")
        assertEquals(tokens.spacing.sorted(), tokens.spacing, "spacing is unordered")
        assertTrue(tokens.spacing.all { it > 0 }, "a spacing step is not positive")
    }

    @Test
    fun `the type scale covers the sizes the UI names`() {
        for (step in listOf("xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl")) {
            val size = tokens.typeScale[step] ?: error("missing type step $step")
            assertTrue(size > 0, "$step is not a usable size")
        }
    }

    @Test
    fun `radius roles are present and ordered`() {
        val roles = listOf("sm", "md", "lg", "xl", "2xl", "3xl")
        val values = roles.map { tokens.radius[it] ?: error("missing radius $it") }
        assertEquals(values.sorted(), values, "radius roles are out of order")
    }

    @Test
    fun `role radii are MariSolat's`() {
        assertEquals(16.0, tokens.radius["field"])
        assertEquals(24.0, tokens.radius["card"])
        assertEquals(28.0, tokens.radius["panel"])
        assertEquals(32.0, tokens.radius["sheet"])
    }

    @Test
    fun `elevation maps every web level`() {
        for (level in listOf("e1", "e2", "e3", "e4", "e5")) {
            assertTrue(tokens.elevationDp(level) > 0, "$level has no elevation")
        }
        assertTrue(
            tokens.elevationDp("e5") > tokens.elevationDp("e1"),
            "elevation does not increase",
        )
    }

    @Test
    fun `asking for an elevation level that does not exist says so`() {
        assertFailsWith<IllegalStateException> { tokens.elevationDp("e9") }
    }

    @Test
    fun `the touch floor is Android's, not the web's`() {
        // Deliberate divergence: the web enforces 44px, Android wants 48dp.
        assertEquals(48, tokens.divergences.touchTarget.value)
        assertTrue(tokens.divergences.touchTarget.why.isNotBlank())
    }

    @Test
    fun `the cached instance is the same object`() {
        assertTrue(Tokens.current === Tokens.current, "the cache is not caching")
    }
}
