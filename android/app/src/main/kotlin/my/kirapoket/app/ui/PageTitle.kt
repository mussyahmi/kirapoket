package my.kirapoket.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.ui.draw.innerShadow
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.unit.DpOffset
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import my.kirapoket.R
import my.kirapoket.app.KiraTheme

/** Where an inner page's back link goes, and what it says: "Home", or the page it came from. */
data class BackLink(val label: String, val onBack: () -> Unit)

/**
 * A screen's own name, at the top of its content, as MariSolat's
 * `TajukHalaman` and the web's page heading: Nunito bold at the 3xl step,
 * left-aligned, scrolling away with the content. Home has none; the header's
 * wordmark is its name.
 *
 * An inner page (Budget, Accounts, Categories, an all-time list) has
 * MariSolat's `PautanKembali` above it: "‹ Home" in primary. The system back
 * gesture does the same, through the caller's BackHandler.
 *
 * [action] is the page's own action (Accounts' add), on the right of the title.
 */
@Composable
fun PageTitle(
    title: String,
    modifier: Modifier = Modifier,
    back: BackLink? = null,
    action: (@Composable RowScope.() -> Unit)? = null,
) {
    Column(modifier.fillMaxWidth()) {
        back?.let { BackLinkRow(it) }
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(KiraTheme.spacing.lg),
        ) {
            Text(
                title,
                style = MaterialTheme.typography.headlineLarge,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            action?.invoke(this)
        }
    }
}

/** MariSolat's `PautanKembali`: a chevron and the destination's name, 14/600 in primary. */
@Composable
private fun BackLinkRow(link: BackLink) {
    val primary = MaterialTheme.colorScheme.primary
    Row(
        Modifier
            // Up and left of the text, so the touch area reaches the floor
            // while the link itself sits where the eye expects it.
            .padding(bottom = KiraTheme.spacing.xs)
            .clip(RoundedCornerShape(8.dp))
            .clickable(role = Role.Button, onClickLabel = "Back to ${link.label}", onClick = link.onBack)
            .padding(vertical = KiraTheme.spacing.md, horizontal = KiraTheme.spacing.xs),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(KiraTheme.spacing.xs),
    ) {
        Icon(painterResource(R.drawable.ic_chevron_left), null, tint = primary, modifier = Modifier.size(16.dp))
        Text(
            link.label,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
            color = primary,
        )
    }
}

/**
 * A page's own add, beside its title: the same glass + circle the bar had,
 * drawn from the capsule's recipe without its blur. It sits inside the
 * content the bars blur, so it cannot blur that content itself, and on the
 * plain page at the top of a screen there is nothing under it to blur.
 */
@Composable
fun TitleAddButton(label: String, onClick: () -> Unit) {
    val glass = capsuleGlass()
    val dark = KiraTheme.colors.dark
    Box(
        Modifier
            .size(40.dp)
            .webShadow(CircleShape, Elevation.E4, dark)
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.background)
            .background(glass.tint)
            .then(glass.gloss?.let { Modifier.background(it) } ?: Modifier)
            .border(1.dp, glass.border, CircleShape)
            .innerShadow(CircleShape, Shadow(radius = 1.dp, color = glass.lit, offset = DpOffset(0.dp, 1.dp)))
            .clickable(role = Role.Button, onClickLabel = label, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            painterResource(R.drawable.ic_plus),
            contentDescription = label,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(22.dp),
        )
    }
}
