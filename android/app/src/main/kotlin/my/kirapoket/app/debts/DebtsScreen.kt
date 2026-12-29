package my.kirapoket.app.debts

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.ui.PageTitle
import my.kirapoket.app.ui.KiraCard
import my.kirapoket.core.DebtDirection
import my.kirapoket.core.DebtGroup
import my.kirapoket.core.DueDebt
import my.kirapoket.core.debtSummary
import my.kirapoket.core.formatRinggit
import my.kirapoket.core.groupDebts
import my.kirapoket.core.paymentsLeft

/**
 * Debts, answering "how much do I still owe, and to whom?" (DESIGN.md), as
 * the web's Debts page reads: the answer card, then one card per person,
 * then the settled ones behind Show settled. View only for now: adding,
 * paying and editing stay on the website.
 *
 * Reads nothing: these are the debts Home already loaded for its "Due before
 * payday" card. All the wording and maths is `:core`'s (`Debts.kt`), held to
 * `fixtures/balance.json`.
 */

private val longDate = DateTimeFormatter.ofPattern("d MMM yyyy")

@Composable
fun DebtsScreen(
    debts: List<DueDebt>,
    listState: LazyListState,
    contentPadding: PaddingValues,
    modifier: Modifier = Modifier,
) {
    val space = KiraTheme.spacing
    val layout = LocalLayoutDirection.current
    val summary = remember(debts) { debtSummary(debts) }
    val open = remember(debts) { groupDebts(debts, settled = false) }
    val settled = remember(debts) { groupDebts(debts, settled = true) }
    val settledCount = remember(debts) { debts.count { it.settled } }
    var showSettled by rememberSaveable { mutableStateOf(false) }
    val expanded = remember { mutableStateOf(setOf<String>()) }
    val today = LocalDate.now().toString()
    fun toggle(key: String) {
        expanded.value = if (key in expanded.value) expanded.value - key else expanded.value + key
    }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        state = listState,
        contentPadding = PaddingValues(
            start = space.lg + contentPadding.calculateStartPadding(layout),
            end = space.lg + contentPadding.calculateEndPadding(layout),
            top = space.xl + contentPadding.calculateTopPadding(),
            bottom = space.xl + contentPadding.calculateBottomPadding(),
        ),
        verticalArrangement = Arrangement.spacedBy(space.sm),
    ) {
        item(key = "title") { PageTitle("Debts", Modifier.padding(bottom = space.md)) }
        summary?.let { s ->
            item(key = "summary") {
                // The answer first: what you still owe, and to whom.
                KiraCard(modifier = Modifier.padding(bottom = space.md), contentPadding = PaddingValues(space.xl)) {
                    Column(verticalArrangement = Arrangement.spacedBy(space.xs)) {
                        Caption(if (s.lead.direction == DebtDirection.I_OWE) "STILL TO PAY" else "OWED TO YOU")
                        Text(
                            text = formatRinggit(s.lead.total),
                            // text-4xl, leading-none, as the other answer cards.
                            style = MaterialTheme.typography.displayMedium.copy(
                                lineHeight = MaterialTheme.typography.displayMedium.fontSize,
                            ),
                            fontWeight = FontWeight.Bold,
                        )
                        Text(s.lead.people, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = space.xs))
                        s.other?.let {
                            Text(
                                text = "${formatRinggit(it.total)} owed to you ${it.people}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }

        if (open.isEmpty()) {
            item(key = "empty") { Empty(anySettled = settledCount > 0) }
        }
        items(open, key = { "open-${it.key}" }) { g ->
            Person(g, today, expanded = g.key in expanded.value, onToggle = { toggle(g.key) })
        }

        if (settledCount > 0) {
            item(key = "settled-toggle") {
                Box(
                    modifier = Modifier
                        .padding(top = space.sm)
                        .heightIn(min = KiraTheme.touchTarget)
                        .clickable(role = Role.Button) { showSettled = !showSettled },
                    contentAlignment = Alignment.CenterStart,
                ) {
                    Text(
                        text = "${if (showSettled) "Hide" else "Show"} settled ($settledCount)",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        textDecoration = TextDecoration.Underline,
                    )
                }
            }
            if (showSettled) {
                items(settled, key = { "settled-${it.key}" }) { g ->
                    Person(g, today, expanded = "s-${g.key}" in expanded.value, onToggle = { toggle("s-${g.key}") })
                }
            }
        }
    }
}

/** One person: their one debt as a card, or several behind a header that opens. */
@Composable
private fun Person(group: DebtGroup, today: String, expanded: Boolean, onToggle: () -> Unit) {
    if (group.debts.size == 1) {
        KiraCard(
            modifier = Modifier.alpha(if (group.debts[0].settled) 0.6f else 1f),
            contentPadding = PaddingValues(0.dp),
        ) { DebtRow(group.debts[0], today, showName = true) }
        return
    }
    val c = KiraTheme.colors
    val space = KiraTheme.spacing
    // A settled debt counts at what it was, an open one at what is left.
    fun counted(d: DueDebt) = if (d.settled) d.originalAmount ?: d.amount else d.amount
    val iOwe = group.debts.filter { it.direction == DebtDirection.I_OWE }.sumOf(::counted)
    val theyOwe = group.debts.filter { it.direction == DebtDirection.THEY_OWE }.sumOf(::counted)
    val dot = when {
        iOwe > 0 && theyOwe == 0.0 -> c.danger
        theyOwe > 0 && iOwe == 0.0 -> c.success
        else -> c.warning
    }
    val turn by animateFloatAsState(if (expanded) 180f else 0f, label = "chevron")
    KiraCard(
        modifier = Modifier.alpha(if (group.debts.all { it.settled }) 0.6f else 1f),
        contentPadding = PaddingValues(0.dp),
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = KiraTheme.touchTarget)
                    .clickable(role = Role.Button, onClick = onToggle)
                    .padding(space.md),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(space.md),
            ) {
                Dot(dot)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                        Text(group.displayName, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                        Pill("${group.debts.size} entries", MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                        if (theyOwe > 0) Text(formatRinggit(theyOwe), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = c.success)
                        if (iOwe > 0) Text(formatRinggit(iOwe), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = c.danger)
                    }
                }
                Icon(
                    painterResource(R.drawable.ic_chevron_down),
                    contentDescription = if (expanded) "Hide ${group.displayName}'s debts" else "Show ${group.displayName}'s debts",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(16.dp).rotate(turn),
                )
            }
            if (expanded) {
                group.debts.forEach { d ->
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    DebtRow(d, today, showName = false)
                }
            }
        }
    }
}

/** The web's DebtCard, without its buttons: who, which way, what is left, and when. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DebtRow(debt: DueDebt, today: String, showName: Boolean) {
    val c = KiraTheme.colors
    val space = KiraTheme.spacing
    val iOwe = debt.direction == DebtDirection.I_OWE
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val small = MaterialTheme.typography.bodySmall
    Row(
        modifier = Modifier.fillMaxWidth().padding(space.md),
        horizontalArrangement = Arrangement.spacedBy(space.md),
    ) {
        Box(Modifier.padding(top = 6.dp)) { Dot(if (iOwe) c.danger else c.success) }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                if (showName) {
                    Text(
                        debt.personName,
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                }
                if (iOwe) Pill("I owe", c.dangerSoft, c.dangerStrong) else Pill("Owes me", c.successSoft, c.successStrong)
            }
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                Text(
                    formatRinggit(debt.amount),
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.Bold,
                    color = if (iOwe) c.danger else c.success,
                )
                debt.originalAmount?.takeIf { it != debt.amount }?.let {
                    Text(formatRinggit(it), style = small, color = muted, textDecoration = TextDecoration.LineThrough)
                }
            }
            debt.note?.takeIf { it.isNotBlank() }?.let { Text(it, style = small, color = muted) }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                if (debt.date.isNotEmpty()) Text(day(debt.date), style = small, color = muted)
                debt.dueDate?.takeIf { it.isNotEmpty() }?.let { due ->
                    val overdue = !debt.settled && due < today
                    Text(
                        (if (overdue) "Overdue · " else "Due · ") + day(due),
                        style = small,
                        color = if (overdue) c.danger else muted,
                        fontWeight = if (overdue) FontWeight.Medium else null,
                    )
                }
                // Derived from what is left, never counted down separately.
                if (!debt.settled) {
                    paymentsLeft(debt.amount, debt.installmentAmount)?.let { left ->
                        Text("${formatRinggit(debt.installmentAmount!!)}/month · $left left", style = small, color = muted)
                    }
                }
                if (debt.settled) debt.settledDate?.let { Text("Settled · ${day(it)}", style = small, color = muted) }
            }
        }
    }
}

/** No open debts: says why it is empty, and where to add one for now. */
@Composable
private fun Empty(anySettled: Boolean) {
    val space = KiraTheme.spacing
    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = space.xxxl),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(space.lg),
    ) {
        Box(
            Modifier.size(64.dp).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.1f), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(R.drawable.ic_tab_debts), contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(28.dp))
        }
        Text(if (anySettled) "All settled up" else "No debts tracked", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
        Text(
            "Money you owe and money owed to you show here. Add a debt on the KiraPoket website for now.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            modifier = Modifier.width(280.dp),
        )
    }
}

@Composable
private fun Caption(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelMedium,
        // tracking-wider: 0.05em of 12sp, as "LEFT THIS CYCLE".
        letterSpacing = 0.6.sp,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
private fun Dot(color: Color) {
    Box(Modifier.size(10.dp).background(color, CircleShape))
}

@Composable
private fun Pill(text: String, background: Color, color: Color) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelMedium,
        fontWeight = FontWeight.Medium,
        color = color,
        maxLines = 1,
        modifier = Modifier.background(background, CircleShape).padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

private fun day(iso: String): String =
    runCatching { LocalDate.parse(iso).format(longDate) }.getOrDefault(iso)
