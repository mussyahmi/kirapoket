package my.kirapoket.app.ui

import androidx.compose.ui.graphics.Shape
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import my.kirapoket.app.KiraTheme

/** The web's `py-5 px-5`: between two steps of the spacing ramp. */
private val CardPadding = 20.dp

/**
 * The web's `<Card>` (`src/components/ui/card.tsx`): the card surface, a
 * 1px ring at a tenth of the text colour, the e1 shadow, the card radius,
 * and 20dp of padding with 16dp between its parts. [dense] is 16dp, for the
 * cards that are long lists of rows. A coloured panel passes [shape].
 *
 * [contentPadding] is for the cards that bleed to the edge, as the summary
 * card's hero and tiles do (`py-0`, `p-0` on the web).
 */
@Composable
fun KiraCard(
    modifier: Modifier = Modifier,
    dense: Boolean = false,
    shape: Shape = MaterialTheme.shapes.medium,
    contentPadding: PaddingValues = PaddingValues(if (dense) KiraTheme.spacing.lg else CardPadding),
    content: @Composable ColumnScope.() -> Unit,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = shape,
        color = MaterialTheme.colorScheme.surface,
        contentColor = MaterialTheme.colorScheme.onSurface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.onSurface.copy(alpha = 0.1f)),
        shadowElevation = KiraTheme.colors.elevation("e1"),
    ) {
        Column(
            modifier = Modifier.padding(contentPadding),
            verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.lg),
            content = content,
        )
    }
}

/** The web's `CardHeader` with a `CardTitle`: text-base, medium; [action] on the right. */
@Composable
fun KiraCardTitle(text: String, action: (@Composable () -> Unit)? = null) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(
            text = text,
            style = MaterialTheme.typography.bodyLarge,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.weight(1f),
        )
        action?.invoke()
    }
}
