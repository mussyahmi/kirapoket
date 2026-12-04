package my.kirapoket.app.ui

import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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
import dev.chrisbanes.haze.glass.GlassStyle
import dev.chrisbanes.haze.glass.hazeGlass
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
val TopBarHeight: Dp = 56.dp

/** Open, the bar is this tall; content pads its foot by this plus the gap below it. */
val BottomBarHeight: Dp = 64.dp

/** Space under the bar and at its sides, as iOS floats its tab bar. */
val BottomBarInset: Dp = 16.dp

private val springy = spring<Dp>(dampingRatio = 0.72f, stiffness = Spring.StiffnessMediumLow)

@Composable
fun GlassTopBar(
    scrolled: Boolean,
    hazeState: HazeState,
    signedInAs: String,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scheme = MaterialTheme.colorScheme
    val background = scheme.background
    // The page colour fades out as content scrolls under, uncovering the
    // blur that was there all along; at the top it is simply the page.
    val plain by animateFloatAsState(if (scrolled) 0f else 1f, label = "topBarPlain")
    val blur = remember(background) {
        HazeBlurStyle {
            blurRadius(24.dp)
            colorEffects(listOf(HazeColorEffect.tint(background.copy(alpha = 0.6f))))
        }
    }
    var menuOpen by remember { mutableStateOf(false) }

    Column(
        modifier
            .fillMaxWidth()
            .hazeBlur(HazeInput.Sources(hazeState), blur)
            .background(background.copy(alpha = plain)),
    ) {
        Row(
            Modifier
                .statusBarsPadding()
                .fillMaxWidth()
                .height(TopBarHeight)
                .padding(start = KiraTheme.spacing.xl, end = KiraTheme.spacing.sm),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "KiraPoket",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            Box {
                IconButton(onClick = { menuOpen = true }) {
                    Icon(painterResource(R.drawable.ic_menu), contentDescription = "Menu")
                }
                DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                    Text(
                        text = "Signed in as $signedInAs",
                        style = MaterialTheme.typography.bodySmall,
                        color = scheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = KiraTheme.spacing.lg, vertical = KiraTheme.spacing.sm),
                    )
                    HorizontalDivider()
                    DropdownMenuItem(
                        text = { Text("Sign out") },
                        onClick = {
                            menuOpen = false
                            onSignOut()
                        },
                    )
                }
            }
        }
        // The hairline only once there is something to separate from.
        HorizontalDivider(color = scheme.outline.copy(alpha = 0.6f * (1f - plain)))
    }
}

/** One destination in the capsule. */
data class GlassTab(val label: String, val icon: Int)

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
    val glass = remember { GlassStyle { shape(RoundedCornerShape(percent = 50)) } }
    // Frosting over the glass, so a label never fights the text behind it:
    // iOS's dark glass is this much frostier than the bare refraction.
    val frost = scheme.surface.copy(alpha = if (scheme.background.luminance() < 0.5f) 0.45f else 0.35f)
    val input = HazeInput.Sources(hazeState)

    Row(
        modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(start = BottomBarInset, end = BottomBarInset, bottom = BottomBarInset),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        val capsule = Modifier
            .height(height)
            .hazeGlass(input, glass)
            .background(frost, CircleShape)
        BoxWithConstraints(capsule.weight(1f).clip(CircleShape)) {
            val tabWidth = maxWidth / tabs.size
            val lensX by animateDpAsState(tabWidth * selected, springy, label = "lens")
            // The lens: clear glass behind the active tab. Neutral, as
            // iOS draws it; the tab's own icon and label carry the colour.
            Box(
                Modifier
                    .offset(x = lensX)
                    .width(tabWidth)
                    .fillMaxHeight()
                    .padding(4.dp)
                    .background(lensColor(), CircleShape),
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
                        Icon(painterResource(tab.icon), contentDescription = null, tint = ink, modifier = Modifier.size(24.dp))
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
                    .size(height)
                    .shadow(8.dp, CircleShape)
                    // The one action, so it is the one solid thing among the
                    // glass: the full brand colour, nothing showing through,
                    // its glyph in the high-contrast foreground. A see-through
                    // + went faint over busy content.
                    .background(primary, CircleShape)
                    .border(1.dp, Color.White.copy(alpha = 0.25f), CircleShape)
                    .clip(CircleShape)
                    .clickable(role = Role.Button, onClickLabel = "Add transaction", onClick = onAdd),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    painterResource(R.drawable.ic_plus),
                    contentDescription = "Add transaction",
                    tint = scheme.onPrimary,
                    modifier = Modifier.size(32.dp),
                )
            }
        }
    }
}

/** The lens fill: a little lighter than the glass, in either theme. */
@Composable
private fun lensColor(): Color =
    if (MaterialTheme.colorScheme.background.luminance() < 0.5f) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.06f)
