package my.kirapoket.app.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.ui.KiraCard
import my.kirapoket.core.CycleFigures
import my.kirapoket.core.DeltaDirection
import my.kirapoket.core.DeltaView
import my.kirapoket.core.deltaView
import my.kirapoket.core.heldLine
import my.kirapoket.core.heroDelta
import my.kirapoket.core.spendMeterView
import my.kirapoket.core.summaryMoney

/**
 * The web's `CycleSummaryCard`: one hero figure, the two that produced it,
 * and footer lines for money in that isn't income. Every figure and every
 * word comes from `:core` (`CycleSummary.kt`), held to the web's fixture.
 *
 * [prev] is last cycle's figures, or null when it had no transactions.
 */
@Composable
fun SummaryCard(figures: CycleFigures, prev: CycleFigures?) {
    val space = KiraTheme.spacing
    val colors = KiraTheme.colors
    val scheme = MaterialTheme.colorScheme
    val dark = scheme.background.luminance() < 0.5f
    val hasPrev = prev != null
    val positive = figures.remaining >= 0

    // The coloured hero panel: 28dp, where an ordinary card is 24.
    KiraCard(shape = MaterialTheme.shapes.large, contentPadding = PaddingValues(0.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
            // Hero. White like every other card: the page's warm glow already
            // carries the brand. Only a short cycle tints it red, as the web's
            // `from-danger/10` (dark /25).
            val wash = if (positive) Color.Transparent else colors.danger.copy(alpha = if (dark) 0.25f else 0.1f)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Brush.verticalGradient(listOf(wash, Color.Transparent)))
                    .padding(space.xl),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(space.sm),
            ) {
                Text(
                    text = if (positive) "LEFT THIS CYCLE" else "OVER THIS CYCLE",
                    style = MaterialTheme.typography.labelMedium,
                    // tracking-wider: 0.05em of 12sp.
                    letterSpacing = 0.6.sp,
                    color = scheme.onSurfaceVariant,
                )
                Text(
                    text = summaryMoney(kotlin.math.abs(figures.remaining)),
                    // text-4xl, leading-none.
                    style = MaterialTheme.typography.displayMedium.copy(lineHeight = MaterialTheme.typography.displayMedium.fontSize),
                    fontWeight = FontWeight.Bold,
                    color = if (positive) scheme.onSurface else colors.danger,
                )
                heroDelta(figures.remaining, prev?.remaining, hasPrev)?.let { pill ->
                    Row(
                        modifier = Modifier
                            .background(if (pill.up) colors.successSoft else colors.dangerSoft, CircleShape)
                            .padding(horizontal = space.md, vertical = space.xs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(space.xs),
                    ) {
                        val ink = if (pill.up) colors.successStrong else colors.dangerStrong
                        Icon(painterResource(if (pill.up) R.drawable.ic_arrow_up else R.drawable.ic_arrow_down), null, tint = ink, modifier = Modifier.size(12.dp))
                        Text(pill.label, style = MaterialTheme.typography.labelMedium, color = ink)
                    }
                }
                spendMeterView(figures.expenses, figures.income, figures.remaining)?.let { meter ->
                    Column(
                        modifier = Modifier.widthIn(max = 320.dp).fillMaxWidth().padding(top = space.md),
                        verticalArrangement = Arrangement.spacedBy(space.sm),
                    ) {
                        Box(Modifier.fillMaxWidth().height(8.dp).background(scheme.surfaceVariant, CircleShape)) {
                            Box(
                                Modifier
                                    .fillMaxWidth((meter.fill / 100).toFloat())
                                    .height(8.dp)
                                    // Full means spending reached income: danger.
                                    .background(if (meter.fill >= 100) colors.danger else scheme.primary, CircleShape),
                            )
                        }
                        Row(Modifier.fillMaxWidth()) {
                            Text(meter.spentLabel, style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                            // Left is the headline, spent the supporting fact (DESIGN.md, Numbers).
                            Text(meter.leftLabel, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium, color = if (meter.over) colors.danger else scheme.onSurface)
                        }
                    }
                }
            }

            // The two inputs that produced the figure above.
            HorizontalDivider(color = scheme.outline)
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
                Tile(
                    label = "Income",
                    value = figures.income,
                    delta = if (hasPrev) deltaView(figures.income, prev?.income, DeltaDirection.INCOME, showZero = true) else null,
                    icon = R.drawable.ic_money_in,
                    soft = colors.successSoft,
                    strong = colors.successStrong,
                    ink = colors.success,
                    modifier = Modifier.weight(1f),
                )
                VerticalDivider(Modifier.fillMaxHeight(), color = scheme.outline)
                Tile(
                    label = "Expenses",
                    value = figures.expenses,
                    delta = if (hasPrev) deltaView(figures.expenses, prev?.expenses, DeltaDirection.EXPENSE, showZero = true) else null,
                    icon = R.drawable.ic_money_out,
                    soft = colors.dangerSoft,
                    strong = colors.dangerStrong,
                    ink = colors.danger,
                    modifier = Modifier.weight(1f),
                )
            }

            if (figures.borrowed > 0) {
                FooterLine(R.drawable.ic_alert, figures.borrowedLabel, summaryMoney(figures.borrowed), warn = true)
            }
            if (figures.gifts > 0) {
                FooterLine(R.drawable.ic_gift, "Income includes gifts", summaryMoney(figures.gifts), warn = false)
            }
            heldLine(figures.held.held, figures.held.left)?.let {
                FooterLine(if (it.overpaid) R.drawable.ic_alert else R.drawable.ic_users, it.label, it.amount, warn = it.overpaid)
            }
        }
    }
}

@Composable
private fun Tile(
    label: String,
    value: Double,
    delta: DeltaView?,
    icon: Int,
    soft: Color,
    strong: Color,
    ink: Color,
    modifier: Modifier = Modifier,
) {
    val space = KiraTheme.spacing
    Column(
        modifier = modifier.padding(horizontal = space.md, vertical = space.lg),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            Modifier.size(40.dp).background(soft, MaterialTheme.shapes.small),
            contentAlignment = Alignment.Center,
        ) { Icon(painterResource(icon), null, tint = strong, modifier = Modifier.size(20.dp)) }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(summaryMoney(value), style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = ink)
            DeltaLine(delta)
        }
    }
}

/** A footer line: border on top, an icon, the words, the amount (xs, semibold). */
@Composable
private fun FooterLine(icon: Int, label: String, amount: String, warn: Boolean) {
    val space = KiraTheme.spacing
    val ink = if (warn) KiraTheme.colors.warningStrong else MaterialTheme.colorScheme.onSurfaceVariant
    HorizontalDivider(color = MaterialTheme.colorScheme.outline)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .then(if (warn) Modifier.background(KiraTheme.colors.warningSoft) else Modifier)
            .padding(horizontal = space.lg, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(space.sm),
    ) {
        Icon(painterResource(icon), null, tint = ink, modifier = Modifier.size(16.dp))
        Text(label, style = MaterialTheme.typography.bodySmall, color = ink, modifier = Modifier.weight(1f))
        Text(amount, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = ink)
    }
}
