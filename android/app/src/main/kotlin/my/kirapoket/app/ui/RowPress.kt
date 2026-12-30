package my.kirapoket.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Constraints
import androidx.compose.foundation.layout.padding
import my.kirapoket.app.KiraTheme

/**
 * A tappable row inside a card, with its press highlight in the field shape
 * (DESIGN.md: never square inside rounded). The highlight reaches 8dp past
 * the content on each side, into the card's padding, so nothing moves and no
 * text meets the rounded corner. Put size modifiers before this one.
 */
@Composable
fun Modifier.rowPress(
    enabled: Boolean = true,
    role: Role? = null,
    onClickLabel: String? = null,
    onClick: () -> Unit,
): Modifier {
    val reach = KiraTheme.spacing.sm
    return this
        .layout { measurable, constraints ->
            val extra = reach.roundToPx()
            fun widen(width: Int) = if (width == Constraints.Infinity) width else width + extra * 2
            val placeable = measurable.measure(
                constraints.copy(
                    minWidth = if (constraints.minWidth > 0) widen(constraints.minWidth) else 0,
                    maxWidth = widen(constraints.maxWidth),
                ),
            )
            layout((placeable.width - extra * 2).coerceAtLeast(0), placeable.height) {
                placeable.placeRelative(-extra, 0)
            }
        }
        .clip(MaterialTheme.shapes.small)
        .then(if (enabled) Modifier.clickable(role = role, onClickLabel = onClickLabel, onClick = onClick) else Modifier)
        .padding(horizontal = reach)
}
