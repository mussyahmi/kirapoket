package my.kirapoket.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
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
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.draw.innerShadow
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.foundation.border
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.chrisbanes.haze.HazeInput
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.blur.HazeBlurStyle
import dev.chrisbanes.haze.blur.HazeColorEffect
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

/** The header's height below the status bar. Content pads by this to start clear of it. */
val TopBarHeight: Dp = 48.dp

/** Open, the bar is this tall; content pads its foot by this plus the gap below it. */
val BottomBarHeight: Dp = 56.dp

/**
 * The account button: iOS's toolbar glass circle (45pt in a 44pt bar),
 * scaled to the narrower Android screen as the bottom bar is.
 */
private val AccountButtonSize: Dp = 40.dp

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

@Composable
fun GlassTopBar(
    title: String,
    scrolled: Boolean,
    hazeState: HazeState,
    signedInAs: String,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
    /** A page opened from a tab (Budget from Home): a back circle on the left. */
    onBack: (() -> Unit)? = null,
    /** The menu's pages, as on the web: Home's cards are not the only way in. */
    onAccounts: () -> Unit = {},
    onBudget: () -> Unit = {},
    onCategories: () -> Unit = {},
    /** The page's own add (Accounts' "Add account"): a + circle before the account button. */
    onAdd: (() -> Unit)? = null,
    addLabel: String = "Add",
) {
    val scheme = MaterialTheme.colorScheme
    val background = scheme.background
    // The page colour fades out as content scrolls under, uncovering the
    // blur that was there all along; at the top it is simply the page.
    val plain by animateFloatAsState(if (scrolled) 0f else 1f, kiraMotion(), label = "topBarPlain")
    val blur = headerGlassStyle()
    var menuOpen by remember { mutableStateOf(false) }

    // Back closes the menu, not the app.
    BackHandler(enabled = menuOpen) { menuOpen = false }

    // The whole screen, so the open menu can catch a tap anywhere to close;
    // closed, only the bar itself takes touches.
    Box(modifier.fillMaxSize()) {
        Column(
            Modifier
                .fillMaxWidth()
                .hazeBlur(HazeInput.Sources(hazeState), blur)
                .background(background.copy(alpha = plain)),
        ) {
            // As iOS's inline navigation bar: the screen's name centred, and
            // the account button, a glass circle, on the right.
            Box(
                Modifier
                    .statusBarsPadding()
                    .fillMaxWidth()
                    .height(TopBarHeight)
                    .padding(horizontal = KiraTheme.spacing.lg),
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    modifier = Modifier.align(Alignment.Center),
                )
                if (onBack != null) {
                    Box(
                        Modifier
                            .align(Alignment.CenterStart)
                            .size(AccountButtonSize)
                            .webGlass(hazeState, CircleShape, capsuleGlass())
                            .clip(CircleShape)
                            .clickable(role = Role.Button, onClickLabel = "Back", onClick = onBack),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            painterResource(R.drawable.ic_arrow_left),
                            contentDescription = "Back",
                            tint = scheme.primary,
                            modifier = Modifier.size(22.dp),
                        )
                    }
                }
                if (onAdd != null) {
                    Box(
                        Modifier
                            .align(Alignment.CenterEnd)
                            .padding(end = AccountButtonSize + KiraTheme.spacing.sm)
                            .size(AccountButtonSize)
                            .webGlass(hazeState, CircleShape, capsuleGlass())
                            .clip(CircleShape)
                            .clickable(role = Role.Button, onClickLabel = addLabel, onClick = onAdd),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            painterResource(R.drawable.ic_plus),
                            contentDescription = addLabel,
                            tint = scheme.primary,
                            modifier = Modifier.size(22.dp),
                        )
                    }
                }
                Box(
                    Modifier
                        .align(Alignment.CenterEnd)
                        .size(AccountButtonSize)
                        .webGlass(hazeState, CircleShape, capsuleGlass())
                        .clip(CircleShape)
                        .clickable(role = Role.Button, onClickLabel = "Account") { menuOpen = !menuOpen },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        painterResource(R.drawable.ic_account),
                        contentDescription = "Account",
                        tint = scheme.primary,
                        modifier = Modifier.size(22.dp),
                    )
                }
            }
            // No hairline under it: iOS's bar has none, and in dark mode the
            // border colour read as a white line across the screen.
        }
        if (menuOpen) {
            Box(
                Modifier
                    .fillMaxSize()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClickLabel = "Close menu",
                    ) { menuOpen = false },
            )
            GlassMenu(
                hazeState = hazeState,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .statusBarsPadding()
                    .padding(top = TopBarHeight, end = KiraTheme.spacing.md),
            ) {
                Text(
                    text = "Signed in as $signedInAs",
                    style = MaterialTheme.typography.bodySmall,
                    color = scheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = KiraTheme.spacing.lg, vertical = KiraTheme.spacing.md),
                )
                // As iOS 26's menu: no line under who is signed in, and one
                // faint line before Sign out, barely there in either theme.
                // Budget's Home card hides until a budget exists and on past
                // cycles, so the menu is the way in that always works.
                MenuRow("Accounts", R.drawable.ic_wallet, scheme.primary) { menuOpen = false; onAccounts() }
                MenuRow("Budget", R.drawable.ic_chart_column, scheme.primary) { menuOpen = false; onBudget() }
                MenuRow("Categories", R.drawable.ic_tag, scheme.primary) { menuOpen = false; onCategories() }
                HorizontalDivider(
                    color = scheme.onSurface.copy(alpha = 0.08f),
                    modifier = Modifier.padding(horizontal = KiraTheme.spacing.lg, vertical = KiraTheme.spacing.xs),
                )
                // Red, icon and all, as iOS's menu marks a destructive item.
                MenuRow("Sign out", R.drawable.ic_log_out, KiraTheme.colors.danger, KiraTheme.colors.danger) {
                    menuOpen = false
                    onSignOut()
                }
            }
        }
    }
}

/** One item in the account menu: its icon on the left, tinted, as iOS 26's menus draw it. */
@Composable
private fun MenuRow(
    label: String,
    icon: Int,
    iconTint: Color,
    textColor: Color = MaterialTheme.colorScheme.onSurface,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            // The touch floor and no more: the web's and iPhone's menus are
            // as compact, and 16sp rows read twice their size beside them.
            .heightIn(min = 44.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = KiraTheme.spacing.lg),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(KiraTheme.spacing.md),
    ) {
        Icon(painterResource(icon), null, tint = iconTint, modifier = Modifier.size(18.dp))
        Text(text = label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = textColor)
    }
}

/**
 * A menu panel of frosted glass, drawn in the app's own window so Haze can
 * blur what is under it, as the web's menus are (popover/90, blur, saturate).
 * Thick enough that the panel's text always reads first.
 */
@Composable
fun GlassMenu(
    hazeState: HazeState,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier
            .width(240.dp)
            .webGlass(hazeState, shape, popoverGlass())
            // Its own taps stay in the panel, not on the close layer under it.
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {},
        content = content,
    )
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
        BoxWithConstraints(
            Modifier
                .align(if (centred) Alignment.Center else Alignment.CenterStart)
                .width(if (centred) natural else minOf(natural, maxWidth - circle))
                .height(height)
                // The web's GLASS, value for value.
                .webGlass(hazeState, CircleShape, capsuleGlass()),
        ) {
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
                    // The web's lens: black/6 or white/12, a faint ring, lit.
                    .background(lensColor(), CircleShape)
                    .border(1.dp, if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.04f), CircleShape)
                    .innerShadow(CircleShape, Shadow(radius = 1.dp, color = Color.White.copy(alpha = if (dark) 0.10f else 0.55f), offset = DpOffset(0.dp, 1.dp))),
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
                        Icon(painterResource(if (i == selected) tab.selectedIcon else tab.icon), contentDescription = null, tint = ink, modifier = Modifier.size(24.dp))
                        // iOS's 10pt tab label: the one size under the
                        // type scale, as on the web (`text-2xs`).
                        Text(
                            text = tab.label,
                            color = ink,
                            fontSize = 10.sp,
                            lineHeight = 12.sp,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 1,
                        )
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
    if (MaterialTheme.colorScheme.background.luminance() < 0.5f) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.06f)

/**
 * A message at the foot of the screen, frosted like the menu: the web's
 * toast (popover/90 glass) rather than Material's solid dark bar.
 */
@Composable
fun GlassSnackbar(data: SnackbarData, hazeState: HazeState) {
    val scheme = MaterialTheme.colorScheme
    val shape = RoundedCornerShape(16.dp)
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
