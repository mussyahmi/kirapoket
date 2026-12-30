package my.kirapoket.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.PillShape

/**
 * The large font sizes, where words that sit side by side stop fitting and
 * stack instead: iOS's accessibility sizes.
 */
@Composable
fun largeText(): Boolean = LocalDensity.current.fontScale >= 1.5f

/**
 * A segmented control as one pill, the picked choice a pill inside it, so
 * there is no flat seam between choices. The web's `rounded-full p-1` track.
 *
 * [height] and [inset] are what is drawn; every choice is still at least
 * 48dp to tap (DESIGN.md, Touch). At the large font sizes the choices stack,
 * full width, so no word is cut.
 */
@Composable
fun <T> PillSegmented(
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
    height: Dp = KiraTheme.touchTarget,
    inset: Dp = KiraTheme.spacing.xs,
    textStyle: TextStyle = MaterialTheme.typography.labelLarge,
) {
    val scheme = MaterialTheme.colorScheme
    val tap = maxOf(height, KiraTheme.touchTarget)
    val margin = (tap - height) / 2
    if (largeText()) {
        val track = MaterialTheme.shapes.medium
        Column(modifier.border(1.dp, scheme.outline, track).padding(inset)) {
            for ((value, label) in options) {
                val on = value == selected
                Box(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = KiraTheme.touchTarget)
                        .clip(PillShape)
                        .selectable(selected = on, role = Role.RadioButton) { onSelect(value) }
                        .background(if (on) scheme.primary else Color.Transparent, PillShape)
                        .padding(horizontal = KiraTheme.spacing.md, vertical = KiraTheme.spacing.xs),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(label, style = textStyle, color = if (on) scheme.onPrimary else scheme.onSurfaceVariant)
                }
            }
        }
        return
    }
    Box(modifier.height(tap)) {
        Box(Modifier.matchParentSize().padding(vertical = margin).border(1.dp, scheme.outline, PillShape))
        Row(Modifier.fillMaxSize().padding(horizontal = inset)) {
            for ((value, label) in options) {
                val on = value == selected
                Box(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(PillShape)
                        .selectable(selected = on, role = Role.RadioButton) { onSelect(value) }
                        .padding(vertical = margin + inset)
                        .background(if (on) scheme.primary else Color.Transparent, PillShape)
                        .padding(horizontal = KiraTheme.spacing.md),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(label, style = textStyle, color = if (on) scheme.onPrimary else scheme.onSurfaceVariant, maxLines = 1)
                }
            }
        }
    }
}
