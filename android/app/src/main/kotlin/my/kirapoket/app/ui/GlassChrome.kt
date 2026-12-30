package my.kirapoket.app.ui

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.material3.IconButton
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarData
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.draw.innerShadow
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.border
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import my.kirapoket.app.account.AccountAvatar
import my.kirapoket.app.account.AccountLook
import my.kirapoket.app.account.ProfileSheet
import dev.chrisbanes.haze.HazeInput
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.blur.hazeBlur
import my.kirapoket.R
import my.kirapoket.app.KiraTheme

/**
 * The app's two bars, drawn as iOS 26 draws them, over content that scrolls
 * underneath ([hazeState] is that content's source).
 *
 * The header is plain page at the top and turns to frosted glass once
 * anything has scrolled under it. The bottom bar is a Liquid Glass capsule of
 * tabs, and the add button in its own glass circle beside it: navigation in
 * the capsule, the action outside it and under the right thumb. It stays
 * full size while scrolling.
 *
 * The web's `AppShell` draws the same two bars.
 */

/**
 * The header's height below the status bar: MariSolat's 40dp logo with 12dp
 * above and below it. Content pads by this to start clear of it.
 */
val TopBarHeight: Dp = 64.dp

/** Open, the bar is this tall; content pads its foot by this plus the gap below it. */
val BottomBarHeight: Dp = 56.dp

/**
 * Each tab's share of the capsule. iOS's two-tab bar is 208 by 62pt on a
 * 402pt-wide phone; Android phones run narrower (360dp), so the bar is
 * scaled to the same share of the screen: 56dp tall, 94dp a tab.
 */
private val TabWidth: Dp = 94.dp

/** The add circle beside the capsule: iOS's 57pt, scaled as the capsule is. */
private val AddSize: Dp = 52.dp

/** Space under the bar and at its sides, as iOS floats its tab bar. */
val BottomBarInset: Dp = 16.dp

/**
 * MariSolat's header (`Kepala` in its Kerangka.kt, the web's `Header.tsx`):
 * the logo and wordmark on the left, which go Home; the light/dark switch
 * and the account photo on the right. No screen title, no back and no add
 * here: each screen names itself in its own big title ([PageTitle]), with
 * its back link and its own action beside that.
 *
 * Plain page at the top; once content scrolls under it, frosted glass with
 * a hairline under it, fading over 300ms (at once with animations removed).
 */
@Composable
fun GlassTopBar(
    scrolled: Boolean,
    hazeState: HazeState,
    look: AccountLook,
    /** The app's light or dark now, which the switch flips. */
    dark: Boolean,
    /** Sets light (false) or dark (true) explicitly, as MariSolat's switch does. */
    onTheme: (dark: Boolean) -> Unit,
    /** The logo and wordmark: Home. */
    onLogo: () -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
    /** The profile sheet's pages, as on the web: Home's cards are not the only way in. */
    onAccounts: () -> Unit = {},
    onBudget: () -> Unit = {},
    onCategories: () -> Unit = {},
) {
    val scheme = MaterialTheme.colorScheme
    // 1 at the top (no bar), 0 once content scrolls under (frosted).
    val plain by animateFloatAsState(if (scrolled) 0f else 1f, kiraMotion(durationMillis = 300), label = "topBarPlain")
    val blur = headerGlassStyle()
    // MariSolat's and the web's border/60: the border token's own alpha
    // times 0.6, so in dark it is a faint line, not a white one.
    val hairline = scheme.outlineVariant.let { it.copy(alpha = it.alpha * 0.6f) }
    var sheetOpen by remember { mutableStateOf(false) }

    Box(
        modifier
            .fillMaxWidth()
            // TalkBack reads the header first, though it is drawn after the content.
            .semantics { isTraversalGroup = true; traversalIndex = -1f },
    ) {
    // At the top there is no bar at all, as MariSolat's: the page (and its
    // wash) shows through untouched. The frost is its own layer and fades in
    // only once content scrolls under.
    Box(
        Modifier
            .matchParentSize()
            .graphicsLayer { alpha = 1f - plain }
            .hazeBlur(HazeInput.Sources(hazeState), blur),
    )
    Column(
        Modifier
            .fillMaxWidth()
            .drawWithContent {
                drawContent()
                val thick = 1.dp.toPx()
                drawRect(
                    hairline.copy(alpha = hairline.alpha * (1f - plain)),
                    topLeft = Offset(0f, size.height - thick),
                    size = Size(size.width, thick),
                )
            },
    ) {
        Row(
            Modifier
                .statusBarsPadding()
                .fillMaxWidth()
                .height(TopBarHeight)
                .padding(start = 20.dp, end = KiraTheme.spacing.md),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                // The tile's own corners, not a capsule: a capsule as tall
                // as the logo cut its left side into a half circle.
                Modifier
                    .clip(RoundedCornerShape(LogoCorner))
                    .clickable(role = Role.Button, onClickLabel = "Home", onClick = onLogo),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                LogoTile()
                Text(
                    "KiraPoket",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.SemiBold,
                    lineHeight = 20.sp,
                    // The header floats outside the content's colour provider.
                    color = scheme.onBackground,
                    maxLines = 1,
                )
            }
            Spacer(Modifier.weight(1f))
            // Moon in light, sun in dark: a plain icon, no glass circle.
            val themeLabel = if (dark) "Switch to light mode" else "Switch to dark mode"
            IconButton(onClick = { onTheme(!dark) }) {
                Icon(
                    painterResource(if (dark) R.drawable.ic_sun else R.drawable.ic_moon),
                    contentDescription = themeLabel,
                    tint = scheme.onSurfaceVariant,
                    modifier = Modifier.size(22.dp),
                )
            }
            // The photo on its own, as MariSolat's header shows it.
            IconButton(onClick = { sheetOpen = true }) {
                AccountAvatar(
                    look, 32.dp, 14.sp,
                    Modifier.semantics(mergeDescendants = true) { contentDescription = "Account" },
                )
            }
        }
    }
    }
    if (sheetOpen) {
        ProfileSheet(
            look = look,
            onDismiss = { sheetOpen = false },
            onAccounts = onAccounts,
            onBudget = onBudget,
            onCategories = onCategories,
            onSignOut = onSignOut,
        )
    }
}

private val LogoSize: Dp = 40.dp

/** The web mark's rx 22 on its 100 grid. */
private val LogoCorner: Dp = LogoSize * 0.22f

/** The web's LogoMark: the K and meter in primary-foreground on a primary tile. */
@Composable
private fun LogoTile() {
    val scheme = MaterialTheme.colorScheme
    Box(
        Modifier.size(LogoSize).clip(RoundedCornerShape(LogoCorner)).background(scheme.primary),
    ) {
        // The visible wordmark names it, so the mark itself says nothing.
        Icon(
            painterResource(R.drawable.ic_logo_mark),
            contentDescription = null,
            tint = scheme.onPrimary,
            modifier = Modifier.fillMaxSize(),
        )
    }
}

/** One destination in the capsule. */
data class GlassTab(val label: String, val icon: Int, val selectedIcon: Int = icon)

@Composable
fun GlassBottomBar(
    tabs: List<GlassTab>,
    selected: Int,
    onSelect: (Int) -> Unit,
    onAdd: (() -> Unit)?,
    hazeState: HazeState,
    /** What the capsule's liquid glass shows: the page, recorded by glassSource. */
    backdrop: GlassBackdrop,
    modifier: Modifier = Modifier,
) {
    val scheme = MaterialTheme.colorScheme
    val primary = scheme.primary
    val height = BottomBarHeight
    val dark = scheme.background.luminance() < 0.5f

    // As iOS lays it out: the capsule only as wide as its tabs and centred
    // on the screen, the add circle on its own at the right edge. Once the
    // tabs are too many to centre clear of the circle (three on a 360dp
    // phone), the capsule moves to the left and narrows to what is left
    // beside the circle, as the web's phone bar does.
    BoxWithConstraints(
        modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(start = BottomBarInset, end = BottomBarInset, bottom = BottomBarInset)
            .height(height),
    ) {
        val gap = KiraTheme.spacing.sm
        val circle = if (onAdd != null) AddSize + gap else 0.dp
        val natural = TabWidth * tabs.size
        val centred = natural <= maxWidth - circle * 2
        // MariSolat's liquid glass (LiquidGlass.kt), so both apps' bars feel the same.
        LiquidCapsule(
            backdrop,
            Modifier
                .align(if (centred) Alignment.Center else Alignment.CenterStart)
                .width(if (centred) natural else minOf(natural, maxWidth - circle))
                .height(height),
        ) {
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val tabWidth = maxWidth / tabs.size
            val lensX by animateDpAsState(tabWidth * selected, kiraMotion(), label = "lens")
            // The lens: clear glass behind the active tab. Neutral, as
            // iOS draws it; the tab's own icon and label carry the colour.
            Box(
                Modifier
                    .offset(x = lensX)
                    .width(tabWidth)
                    .fillMaxHeight()
                    .padding(4.dp)
                    // MariSolat's pill: white/13 or black/7, a fine light ring.
                    .background(lensColor(), CircleShape)
                    .border(0.5.dp, Color.White.copy(alpha = if (dark) 0.08f else 0.5f), CircleShape),
            )
            Row(Modifier.fillMaxSize()) {
                tabs.forEachIndexed { i, tab ->
                    val active = i == selected
                    val ink = if (active) primary else scheme.onSurface
                    Column(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(CircleShape)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                role = Role.Tab,
                            ) { onSelect(i) },
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Icon(painterResource(if (i == selected) tab.selectedIcon else tab.icon), contentDescription = null, tint = ink, modifier = Modifier.size(22.dp))
                        // MariSolat's 11pt tab label: the one size under the
                        // type scale, as on the web (`text-2xs`).
                        Text(
                            text = tab.label,
                            color = ink,
                            fontSize = 11.sp,
                            lineHeight = 13.sp,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
        }
        if (onAdd != null) {
            Box(
                Modifier
                    .align(Alignment.CenterEnd)
                    .size(AddSize)
                    .webShadow(CircleShape, Elevation.E4, dark)
                    // The one action, so it is the one solid thing among the
                    // glass: the full brand colour, nothing showing through,
                    // its glyph in the high-contrast foreground. A see-through
                    // + went faint over busy content.
                    .background(primary, CircleShape)
                    // The web's sheen (from-white/20) and lit edge.
                    .background(Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.20f), Color.Transparent)), CircleShape)
                    .border(1.dp, Color.White.copy(alpha = 0.25f), CircleShape)
                    .innerShadow(CircleShape, Shadow(radius = 1.dp, color = Color.White.copy(alpha = if (dark) 0.10f else 0.55f), offset = DpOffset(0.dp, 1.dp)))
                    .clip(CircleShape)
                    .clickable(role = Role.Button, onClickLabel = "Add transaction", onClick = onAdd),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    painterResource(R.drawable.ic_plus),
                    contentDescription = "Add transaction",
                    tint = scheme.onPrimary,
                    modifier = Modifier.size(28.dp),
                )
            }
        }
    }
}

/** The lens fill: a little lighter than the glass, in either theme. */
@Composable
private fun lensColor(): Color =
    if (MaterialTheme.colorScheme.background.luminance() < 0.5f) Color.White.copy(alpha = 0.13f) else Color.Black.copy(alpha = 0.07f)

/**
 * A message at the foot of the screen, frosted like the menu: the web's
 * toast (popover/90 glass) rather than Material's solid dark bar.
 */
@Composable
fun GlassSnackbar(data: SnackbarData, hazeState: HazeState) {
    val scheme = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.small
    Row(
        Modifier
            .padding(horizontal = BottomBarInset, vertical = KiraTheme.spacing.sm)
            .fillMaxWidth()
            .webGlass(hazeState, shape, popoverGlass())
            .padding(horizontal = KiraTheme.spacing.lg, vertical = KiraTheme.spacing.md),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = data.visuals.message,
            style = MaterialTheme.typography.bodyMedium,
            color = scheme.onSurface,
            modifier = Modifier.weight(1f),
        )
        data.visuals.actionLabel?.let { label ->
            Text(
                text = label,
                style = MaterialTheme.typography.labelLarge,
                color = scheme.primary,
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable(role = Role.Button) { data.performAction() }
                    .padding(horizontal = KiraTheme.spacing.sm, vertical = KiraTheme.spacing.xs),
            )
        }
    }
}
