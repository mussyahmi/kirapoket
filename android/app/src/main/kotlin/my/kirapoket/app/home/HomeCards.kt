package my.kirapoket.app.home

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import android.content.Context
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.data.Account
import my.kirapoket.app.data.CycleData
import my.kirapoket.app.transactions.typeStyle
import my.kirapoket.app.ui.KiraCard
import my.kirapoket.app.ui.KiraCardTitle
import my.kirapoket.core.BudgetHeadline
import my.kirapoket.core.BudgetState
import my.kirapoket.core.DeltaView
import my.kirapoket.core.DueBeforePayday
import my.kirapoket.core.SpendNode
import my.kirapoket.core.SpendingBreakdown
import my.kirapoket.core.Transaction
import my.kirapoket.core.TxType
import my.kirapoket.core.txRowAmount
import my.kirapoket.core.txRowSubtitle
import my.kirapoket.core.txRowTitle
import my.kirapoket.core.accountsTotal
import my.kirapoket.core.summaryMoney

/** How many rows each card shows before "N more", as on the web. */
private const val DUE_COLLAPSE = 5
private const val ACCOUNTS_COLLAPSE = 4

/**
 * The web's "Due before payday" card. Only when something is outstanding:
 * a card that says "nothing due" every day earns no attention on the day it
 * matters. Rows, order, wording and total all come from `:core`.
 */
@Composable
fun DueCard(due: DueBeforePayday) {
    if (due.rows.isEmpty()) return
    var showAll by rememberSaveable { mutableStateOf(false) }
    val scheme = MaterialTheme.colorScheme
    val colors = KiraTheme.colors

    KiraCard {
        KiraCardTitle("Due before payday") {
            Icon(painterResource(R.drawable.ic_calendar_clock), null, tint = scheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
        }
        Column(verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.md)) {
            for (row in if (showAll) due.rows else due.rows.take(DUE_COLLAPSE)) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = KiraTheme.spacing.xs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(row.name, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            text = row.detail,
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = if (row.overdue) FontWeight.Medium else FontWeight.Normal,
                            color = if (row.overdue) colors.danger else scheme.onSurfaceVariant,
                        )
                    }
                    // No budget means no expected amount: say what would fix
                    // it rather than show a dash.
                    val amount = row.amount
                    if (amount != null) {
                        Text(
                            text = summaryMoney(amount),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = if (row.overdue) colors.danger else scheme.onSurface,
                        )
                    } else {
                        Text("Set a budget", style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant)
                    }
                }
            }
            if (due.rows.size > DUE_COLLAPSE) {
                MoreToggle(showAll, hidden = due.rows.size - DUE_COLLAPSE) { showAll = !showAll }
            }
            // The figure the card exists to give, collapsed or not.
            Column {
                HorizontalDivider(color = scheme.outline)
                Row(Modifier.fillMaxWidth().padding(top = KiraTheme.spacing.sm), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Total", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                        if (due.noAmountCount > 0) {
                            Text(
                                "${due.noAmountCount} without a budget, not counted",
                                style = MaterialTheme.typography.bodySmall,
                                color = scheme.onSurfaceVariant,
                            )
                        }
                    }
                    Text(summaryMoney(due.total), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

/**
 * The web's Budget card: the item running out (or the closest to it), what
 * is over or left, a bar of how much is used, and how many share its state.
 * Which item, and the state, come from `:core`'s [BudgetHeadline].
 */
@Composable
fun BudgetCard(h: BudgetHeadline, onViewAll: () -> Unit) {
    val scheme = MaterialTheme.colorScheme
    val colors = KiraTheme.colors
    val over = h.state == BudgetState.OVER
    KiraCard {
        KiraCardTitle("Budget") {
            ViewAllLink("budgets", onViewAll)
        }
        Column(verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.sm)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(h.lead.name, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                Text(
                    text = "${summaryMoney(kotlin.math.abs(h.lead.budget - h.lead.spent))} ${if (over) "over" else "left"}",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = if (over) colors.danger else scheme.onSurface,
                )
            }
            val fill = (h.lead.spent / h.lead.budget).coerceIn(0.0, 1.0).toFloat()
            Box(Modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(scheme.surfaceVariant)) {
                Box(
                    Modifier.fillMaxWidth(fill).height(8.dp).clip(CircleShape).background(
                        when (h.state) {
                            BudgetState.OVER -> colors.danger
                            BudgetState.LOW -> colors.warning
                            BudgetState.OK -> scheme.primary
                        },
                    ),
                )
            }
            Text(budgetCaption(h), style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant)
        }
    }
}

/** The line under the bar, as the web words it. */
private fun budgetCaption(h: BudgetHeadline): String {
    if (h.state == BudgetState.OK) return "Every item on track"
    val word = if (h.state == BudgetState.OVER) "Over budget" else "Running low"
    return if (h.others > 0) "$word, and ${h.others} more" else word
}

/**
 * The web's Accounts card: name and balance, nothing else (the colour that
 * says an account's type lives on the Accounts page, next to its label).
 */
@Composable
fun AccountsCard(accounts: List<Account>, onViewAll: () -> Unit) {
    var showAll by rememberSaveable { mutableStateOf(false) }
    val scheme = MaterialTheme.colorScheme

    KiraCard {
        KiraCardTitle("Accounts") { ViewAllLink("accounts", onViewAll) }
        if (accounts.isEmpty()) {
            Text("No accounts yet. Add one on the website.", style = MaterialTheme.typography.bodyMedium, color = scheme.onSurfaceVariant)
            return@KiraCard
        }
        Column(verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.md)) {
            for (a in if (showAll) accounts else accounts.take(ACCOUNTS_COLLAPSE)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(a.name, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Text(summaryMoney(a.balance), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                }
            }
            if (accounts.size > ACCOUNTS_COLLAPSE) {
                MoreToggle(showAll, hidden = accounts.size - ACCOUNTS_COLLAPSE) { showAll = !showAll }
            }
            Column {
                HorizontalDivider(color = scheme.outline)
                Row(Modifier.fillMaxWidth().padding(top = KiraTheme.spacing.sm), verticalAlignment = Alignment.CenterVertically) {
                    Text("Total", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                    Text(summaryMoney(accountsTotal(accounts.map { it.balance })), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                }
            }
            // A negative balance is common right after the first expense
            // against the starter RM0 account: reframe it as "set your real
            // balance" rather than leave it reading as debt.
            if (accounts.any { it.balance < 0 }) {
                Row(horizontalArrangement = Arrangement.spacedBy(KiraTheme.spacing.sm)) {
                    Icon(painterResource(R.drawable.ic_wallet), null, tint = scheme.onSurfaceVariant, modifier = Modifier.padding(top = 2.dp).size(14.dp))
                    Text(
                        "Balance below zero? Set your account's real starting balance so it reflects what you actually have.",
                        style = MaterialTheme.typography.bodySmall,
                        color = scheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

/**
 * A link that says where it goes, as the web's (docs/ui-patterns.md, "A card
 * that opens a page"); 48dp to tap.
 */
@Composable
private fun ViewAllLink(what: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier.heightIn(min = 48.dp)
            // Said in full, so TalkBack tells the links apart.
            .semantics(mergeDescendants = true) { contentDescription = "View all $what" }
            .clickable(onClick = onClick).padding(horizontal = KiraTheme.spacing.sm),
        contentAlignment = Alignment.Center,
    ) {
        Text("View all", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** "3 more" / "Show less", with the chevron turning, as on the web. */
@Composable
private fun MoreToggle(expanded: Boolean, hidden: Int, onToggle: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget).clickable(onClick = onToggle),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(KiraTheme.spacing.xs),
    ) {
        Icon(
            painterResource(R.drawable.ic_chevron_down),
            null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(14.dp).rotate(if (expanded) 180f else 0f),
        )
        Text(
            if (expanded) "Show less" else "$hidden more",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/**
 * The web's "Spending by Category": the bar and its legend, then each root
 * with its subcategories and items under a rail in the root's colour. The
 * biggest root starts open. Every figure, share, label and comparison is
 * `:core`'s ([SpendingBreakdown]).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SpendingCard(breakdown: SpendingBreakdown, hasPrev: Boolean) {
    if (!breakdown.show) return
    val scheme = MaterialTheme.colorScheme
    val space = KiraTheme.spacing
    // The web's `home:expandedL1`: nothing saved means the biggest root is
    // open; once the user opens or closes one, their choice sticks, across
    // restarts too.
    val prefs = LocalContext.current.getSharedPreferences("home", Context.MODE_PRIVATE)
    var saved by remember { mutableStateOf(prefs.getStringSet("expandedL1", null)?.toSet()) }
    val open = saved ?: setOfNotNull(breakdown.openByDefault)
    val toggle = { id: String ->
        val next = if (id in open) open - id else open + id
        saved = next
        prefs.edit().putStringSet("expandedL1", next).apply()
    }

    KiraCard {
        Column {
            KiraCardTitle("Spending by category")
            if (hasPrev) {
                Text("vs previous full cycle", style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant)
            }
        }
        if (breakdown.bar.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(space.md)) {
                Row(Modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(scheme.surfaceVariant)) {
                    for (slice in breakdown.bar) {
                        if (slice.share > 0) {
                            Box(Modifier.weight(slice.share.toFloat()).height(8.dp).background(rootColor(slice.type)))
                        }
                    }
                }
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(space.lg, Alignment.CenterHorizontally),
                    verticalArrangement = Arrangement.spacedBy(space.xs),
                ) {
                    for (slice in breakdown.bar) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                            Box(Modifier.size(8.dp).background(rootColor(slice.type), CircleShape))
                            Text(slice.label, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                HorizontalDivider(Modifier.padding(top = space.xs), color = scheme.outline)
            }
        }
        // One column, no gap: each root row is its 48dp touch floor and no
        // more, which keeps the closed roots as close as the web's.
        Column {
        for (root in breakdown.roots) {
            val color = rootColor(root.type)
            val expanded = root.id in open
            Column {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = KiraTheme.touchTarget)
                        .then(
                            if (root.children.isNotEmpty()) {
                                Modifier.clickable { toggle(root.id) }
                            } else {
                                Modifier
                            },
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (root.children.isNotEmpty()) {
                        Icon(
                            painterResource(R.drawable.ic_chevron_down),
                            contentDescription = if (expanded) "Collapse ${root.name}" else "Expand ${root.name}",
                            tint = scheme.onSurfaceVariant,
                            modifier = Modifier.size(14.dp).rotate(if (expanded) 0f else -90f),
                        )
                    } else {
                        Spacer(Modifier.size(14.dp))
                    }
                    Spacer(Modifier.width(space.sm))
                    Box(Modifier.size(10.dp).background(color, CircleShape))
                    Spacer(Modifier.width(space.sm))
                    Text(root.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    Figure(root, hasPrev, MaterialTheme.typography.bodyMedium, scheme.onSurface)
                }
                if (expanded && root.children.isNotEmpty()) {
                    Column(
                        modifier = Modifier.padding(start = 6.dp, bottom = space.sm).rail(color.copy(alpha = 0.4f), 2.dp).padding(start = space.lg),
                        verticalArrangement = Arrangement.spacedBy(space.sm),
                    ) {
                        for (sub in root.children) {
                            Column(verticalArrangement = Arrangement.spacedBy(space.xs)) {
                                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                    Text(sub.name, style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                    Figure(sub, hasPrev, MaterialTheme.typography.bodySmall, scheme.onSurfaceVariant)
                                }
                                if (sub.children.isNotEmpty()) {
                                    // text-muted-foreground/70 under a border/40 rail.
                                    val faint = scheme.onSurfaceVariant.copy(alpha = 0.7f)
                                    Column(
                                        modifier = Modifier.rail(scheme.outline.copy(alpha = 0.4f), 1.dp).padding(start = space.md),
                                        verticalArrangement = Arrangement.spacedBy(space.xxs),
                                    ) {
                                        for (item in sub.children) {
                                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                                Text(item.name, style = MaterialTheme.typography.bodySmall, color = faint, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                                Figure(item, hasPrev, MaterialTheme.typography.bodySmall, faint)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        }
    }
}

/** The amount, and under it the line against last cycle: the web's narrow-screen stack. */
@Composable
private fun Figure(node: SpendNode, hasPrev: Boolean, style: TextStyle, ink: Color) {
    Column(horizontalAlignment = Alignment.End) {
        Text(summaryMoney(node.spent), style = style, color = ink)
        if (hasPrev) DeltaLine(node.delta)
    }
}

/** needs, wants, savings: the web's `l1Color`, the neutral dot otherwise. */
@Composable
private fun rootColor(type: String): Color = when (type) {
    "needs" -> KiraTheme.colors.catNeeds
    "wants" -> KiraTheme.colors.catWants
    "savings" -> KiraTheme.colors.catSavings
    else -> KiraTheme.colors.account("other")
}

/** A left border, as `border-l` draws it. */
private fun Modifier.rail(color: Color, width: Dp) = drawBehind {
    drawLine(color, Offset(width.toPx() / 2, 0f), Offset(width.toPx() / 2, size.height), width.toPx())
}

/**
 * The line against last cycle, as the web prints it under a figure: "new",
 * "same as last", or an arrow and the difference, green when it is good news.
 */
@Composable
fun DeltaLine(view: DeltaView?) {
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    when (view) {
        null -> Unit
        DeltaView.New -> Text("new", style = MaterialTheme.typography.bodySmall, color = muted)
        DeltaView.Same -> Text("same as last", style = MaterialTheme.typography.bodySmall, color = muted)
        is DeltaView.Change -> {
            val c = if (view.good) KiraTheme.colors.success else KiraTheme.colors.danger
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(painterResource(if (view.up) R.drawable.ic_arrow_up else R.drawable.ic_arrow_down), null, tint = c, modifier = Modifier.size(12.dp))
                Spacer(Modifier.width(KiraTheme.spacing.xxs))
                Text(view.amount, style = MaterialTheme.typography.bodySmall, color = c)
            }
        }
    }
}

private val recentHeading: java.time.format.DateTimeFormatter =
    java.time.format.DateTimeFormatter.ofPattern("EEEE, d MMM yyyy")

/**
 * The web's "Recent Transactions": the five newest under day headings, each
 * worded by `:core` exactly as the Transactions tab words it. "View all"
 * opens that tab.
 */
@Composable
fun RecentCard(recent: List<Transaction>, data: CycleData, onViewAll: () -> Unit) {
    val scheme = MaterialTheme.colorScheme
    val space = KiraTheme.spacing
    val categories = data.categories.associateBy { it.id }
    val accountNames = data.accounts.associate { it.id to it.name }
    val today = java.time.LocalDate.now()

    KiraCard {
        KiraCardTitle("Recent transactions") {
            // 48dp to tap, however small the words (DESIGN.md, Touch).
            Box(
                modifier = Modifier.heightIn(min = 48.dp).clickable(onClick = onViewAll).padding(horizontal = space.sm),
                contentAlignment = Alignment.Center,
            ) {
                Text("View all", style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant)
            }
        }
        if (recent.isEmpty()) {
            Text("No transactions yet. Tap + to log one.", style = MaterialTheme.typography.bodyMedium, color = scheme.onSurfaceVariant)
            return@KiraCard
        }
        // Consecutive rows under one heading, as the web groups them.
        val groups = mutableListOf<Pair<String, MutableList<Transaction>>>()
        for (tx in recent) {
            val day = java.time.LocalDate.parse(tx.date)
            val label = when (day) {
                today -> "Today"
                today.minusDays(1) -> "Yesterday"
                else -> day.format(recentHeading)
            }
            if (groups.lastOrNull()?.first == label) groups.last().second += tx else groups += label to mutableListOf(tx)
        }
        Column {
            groups.forEachIndexed { i, (label, txs) ->
                Text(
                    label,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Medium,
                    color = scheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = if (i == 0) 0.dp else space.md, bottom = space.sm),
                )
                for (tx in txs) {
                    val style = typeStyle(tx.type)
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = space.sm),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(space.md),
                    ) {
                        Box(Modifier.size(32.dp).background(style.soft, CircleShape), contentAlignment = Alignment.Center) {
                            Icon(painterResource(style.icon), null, tint = style.strong, modifier = Modifier.size(16.dp))
                        }
                        Column(Modifier.weight(1f)) {
                            Text(txRowTitle(tx, categories), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                txRowSubtitle(tx) { accountNames[it] },
                                style = MaterialTheme.typography.bodySmall,
                                color = scheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Text(txRowAmount(tx), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = rowInk(tx.type))
                    }
                }
            }
        }
    }
}

/** text-success, text-info, text-danger: the web's amount colours by type. */
@Composable
private fun rowInk(type: TxType): Color = when (type) {
    TxType.INCOME -> KiraTheme.colors.success
    TxType.TRANSFER -> KiraTheme.colors.info
    TxType.EXPENSE -> KiraTheme.colors.danger
}
