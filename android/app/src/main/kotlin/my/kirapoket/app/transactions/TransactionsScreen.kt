package my.kirapoket.app.transactions

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.data.CycleData
import my.kirapoket.core.Category
import my.kirapoket.core.CycleRange
import my.kirapoket.core.Transaction
import my.kirapoket.core.TxType
import my.kirapoket.core.canEditOnPhone
import my.kirapoket.core.dayNet
import my.kirapoket.core.dayNetLabel
import my.kirapoket.core.formatRinggit
import my.kirapoket.core.groupByDate
import my.kirapoket.core.incomeSourceMeta
import my.kirapoket.core.incomeSourceOf
import my.kirapoket.core.isSplitExpense
import my.kirapoket.core.ownShare
import my.kirapoket.core.sortTransactions
import my.kirapoket.core.txRowAmount
import my.kirapoket.core.txRowSubtitle
import my.kirapoket.core.txRowTitle
import my.kirapoket.core.whoseMoneyLabel
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter

/**
 * This cycle's transactions, newest first, grouped by day, worded exactly as
 * the web words them (all of it from `:core`, held to `fixtures/balance.json`).
 * Tapping a row opens the detail sheet from `docs/ui-patterns.md`.
 *
 * Reads nothing: these are the rows Home already loaded for its figures.
 */

private val dayHeading = DateTimeFormatter.ofPattern("EEEE, d MMMM yyyy")
private val longDate = DateTimeFormatter.ofPattern("d MMMM yyyy")
private val clock = DateTimeFormatter.ofPattern("h:mm a")
private val dayMonth = DateTimeFormatter.ofPattern("d MMM")

@Composable
fun TransactionsScreen(
    data: CycleData,
    cycle: CycleRange,
    onEdit: (Transaction) -> Unit,
    onDelete: (Transaction, done: () -> Unit) -> Unit,
    modifier: Modifier = Modifier,
) {
    val space = KiraTheme.spacing
    val categories = remember(data) { data.categories.associateBy { it.id } }
    val accountNames = remember(data) { data.accounts.associate { it.id to it.name } }
    val groups = remember(data) { groupByDate(sortTransactions(data.transactions)) }
    var open by remember { mutableStateOf<Transaction?>(null) }
    var confirmDelete by remember { mutableStateOf<Transaction?>(null) }
    val today = LocalDate.now()

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        // Bottom room for the floating Add expense button.
        contentPadding = PaddingValues(start = space.lg, end = space.lg, top = space.xl, bottom = 96.dp),
        verticalArrangement = Arrangement.spacedBy(space.sm),
    ) {
        item {
            Column(Modifier.padding(bottom = space.sm)) {
                Text("Transactions", style = MaterialTheme.typography.headlineSmall)
                Text(
                    text = "${cycle.start.format(dayMonth)} to ${cycle.end.format(dayMonth)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        if (groups.isEmpty()) {
            item {
                // Says why it is empty and what to do: the empty-state rule.
                Text(
                    text = "Nothing logged this cycle yet. Tap Add expense to log your first one.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(vertical = space.xxxl),
                )
            }
        }

        for ((date, txs) in groups) {
            item(key = "day-$date") {
                val day = LocalDate.parse(date)
                val net = dayNet(txs)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = space.md, bottom = space.xs),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = when (day) {
                            today -> "Today"
                            today.minusDays(1) -> "Yesterday"
                            else -> day.format(dayHeading)
                        },
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        text = dayNetLabel(net),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = when {
                            net > 0 -> KiraTheme.colors.successStrong
                            net < 0 -> KiraTheme.colors.dangerStrong
                            else -> MaterialTheme.colorScheme.onSurfaceVariant
                        },
                    )
                }
            }
            item(key = "rows-$date") {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    // Content colour set explicitly: the card would otherwise
                    // pair its muted fill with muted text, and titles would
                    // read at the same weight as the line under them.
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surfaceVariant,
                        contentColor = MaterialTheme.colorScheme.onSurface,
                    ),
                ) {
                    txs.forEachIndexed { i, tx ->
                        // A gap in the page colour, not a drawn line: rows
                        // inside one card need separating, not boxing.
                        if (i > 0) HorizontalDivider(color = MaterialTheme.colorScheme.background)
                        TxRow(
                            tx = tx,
                            title = txRowTitle(tx, categories),
                            subtitle = txRowSubtitle(tx) { accountNames[it] },
                            onClick = { open = tx },
                        )
                    }
                }
            }
        }
    }

    open?.let { tx ->
        TransactionSheet(
            tx = tx,
            categories = categories,
            accountNames = accountNames,
            onEdit = {
                open = null
                onEdit(tx)
            },
            onDelete = {
                open = null
                confirmDelete = tx
            },
            onDismiss = { open = null },
        )
    }

    confirmDelete?.let { tx ->
        DeleteDialog(
            tx = tx,
            title = txRowTitle(tx, categories),
            accountNames = accountNames,
            onConfirm = { done -> onDelete(tx) { confirmDelete = null; done() } },
            onDismiss = { confirmDelete = null },
        )
    }
}

// ── A row ──────────────────────────────────────────────────────────────────

private data class TypeStyle(val icon: Int, val soft: Color, val strong: Color)

@Composable
private fun typeStyle(type: TxType): TypeStyle {
    val c = KiraTheme.colors
    return when (type) {
        TxType.EXPENSE -> TypeStyle(R.drawable.ic_money_out, c.dangerSoft, c.dangerStrong)
        TxType.INCOME -> TypeStyle(R.drawable.ic_money_in, c.successSoft, c.successStrong)
        TxType.TRANSFER -> TypeStyle(R.drawable.ic_transfer, c.infoSoft, c.infoStrong)
    }
}

@Composable
private fun TxRow(tx: Transaction, title: String, subtitle: String, onClick: () -> Unit) {
    val space = KiraTheme.spacing
    val style = typeStyle(tx.type)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = KiraTheme.touchTarget)
            .clickable(onClick = onClick)
            .padding(horizontal = space.lg, vertical = space.md),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier.size(32.dp).background(style.soft, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(style.icon), contentDescription = null, tint = style.strong, modifier = Modifier.size(16.dp))
        }
        Spacer(Modifier.width(space.md))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (subtitle.isNotEmpty()) {
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Spacer(Modifier.width(space.md))
        Text(txRowAmount(tx), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = style.strong)
    }
}

// ── The detail sheet ───────────────────────────────────────────────────────

/**
 * `docs/ui-patterns.md`, Detail sheet: identity, the one number, supporting
 * facts, one solid action, and Delete alone below a divider. A transaction
 * has nothing to archive.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TransactionSheet(
    tx: Transaction,
    categories: Map<String, Category>,
    accountNames: Map<String, String>,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onDismiss: () -> Unit,
) {
    val space = KiraTheme.spacing
    val style = typeStyle(tx.type)
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = space.xl).padding(bottom = space.xl),
            verticalArrangement = Arrangement.spacedBy(space.lg),
        ) {
            // 1. Identity: a 32dp tile, tinted from the mark it holds.
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier.size(32.dp).background(style.soft, RoundedCornerShape(8.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(painterResource(style.icon), contentDescription = null, tint = style.strong, modifier = Modifier.size(16.dp))
                }
                Spacer(Modifier.width(space.md))
                Text(txRowTitle(tx, categories), style = MaterialTheme.typography.titleMedium)
            }

            // 2. The one number.
            Box(
                modifier = Modifier.fillMaxWidth().background(style.soft, RoundedCornerShape(8.dp)).padding(vertical = space.lg),
                contentAlignment = Alignment.Center,
            ) {
                Text(txRowAmount(tx), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold, color = style.strong)
            }

            // 3. Supporting facts. Muted labels, plain values.
            Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
                val date = LocalDate.parse(tx.date).format(longDate)
                val time = tx.time?.let { runCatching { LocalTime.parse(it).format(clock) }.getOrNull() }
                Fact("Date", if (time != null) "$date at $time" else date)
                Fact(
                    if (tx.type == TxType.TRANSFER) "Accounts" else "Account",
                    if (tx.type == TxType.TRANSFER) {
                        "${accountNames[tx.accountId] ?: "Unknown account"} → ${tx.toAccountId?.let { accountNames[it] } ?: "Unknown account"}"
                    } else {
                        accountNames[tx.accountId] ?: "Unknown account"
                    },
                )
                categoryLine(tx, categories)?.let { Fact("Category", it) }
                if (tx.type == TxType.INCOME) Fact("Source", incomeSourceMeta(incomeSourceOf(tx)).label)
                whoseMoneyLabel(tx, ::formatRinggit)?.let { whose ->
                    Fact(
                        "Whose money",
                        if (isSplitExpense(tx)) "$whose · ${formatRinggit(ownShare(tx))} yours" else whose,
                    )
                }
                tx.note?.takeIf { it.isNotEmpty() && tx.type != TxType.INCOME }?.let { Fact("Note", it) }
            }

            // 4. The action. 5. The way out, below a divider.
            Column {
                if (canEditOnPhone(tx)) {
                    Button(onClick = onEdit, modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget)) {
                        Text("Edit")
                    }
                } else {
                    // Said, not hidden: a missing Edit button reads as a bug.
                    Text(
                        text = "Edit this one on the website. The app can only edit your own expenses so far.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Spacer(Modifier.height(space.lg))
                HorizontalDivider()
                Row(Modifier.fillMaxWidth().padding(top = space.sm), horizontalArrangement = Arrangement.End) {
                    // The web's destructive token, which ui-patterns.md keeps
                    // far from primary. danger-strong is a salmon that sits
                    // next to the orange Edit button and reads as its twin.
                    TextButton(onClick = onDelete) {
                        Text("Delete", color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
    }
}

/** "Food & Drinks › Groceries": the item under its subcategory, as the web shows it. */
private fun categoryLine(tx: Transaction, categories: Map<String, Category>): String? {
    val cat = tx.categoryId?.let { categories[it] } ?: return null
    val parent = cat.parentId?.let { categories[it] } ?: return null
    return if (parent.id != cat.id) "${parent.name} › ${cat.name}" else parent.name
}

@Composable
private fun Fact(label: String, value: String) {
    Row(Modifier.fillMaxWidth()) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.width(104.dp),
        )
        Text(value, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
    }
}

// ── Delete ─────────────────────────────────────────────────────────────────

/**
 * `docs/ui-patterns.md`, Confirm dialogs: the title names the thing, the
 * body says what changes and then, smaller, what does not; Cancel outlined,
 * the destructive action solid, here and only here.
 */
@Composable
private fun DeleteDialog(
    tx: Transaction,
    title: String,
    accountNames: Map<String, String>,
    onConfirm: (done: () -> Unit) -> Unit,
    onDismiss: () -> Unit,
) {
    var deleting by remember { mutableStateOf(false) }
    val amount = formatRinggit(tx.amount)
    val from = accountNames[tx.accountId]
    val to = tx.toAccountId?.let { accountNames[it] }
    val changes = when (tx.type) {
        TxType.EXPENSE -> "This removes the $amount expense" + (from?.let { " and puts $amount back in $it." } ?: ".")
        TxType.INCOME -> "This removes the $amount income" + (from?.let { " and takes $amount out of $it." } ?: ".")
        TxType.TRANSFER -> "This removes the $amount transfer" +
            (if (from != null && to != null) " and moves $amount back from $to to $from." else ".")
    }
    AlertDialog(
        onDismissRequest = { if (!deleting) onDismiss() },
        title = { Text("Delete $title?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.md)) {
                Text(changes, style = MaterialTheme.typography.bodyMedium)
                Text(
                    "Nothing else is touched: your other transactions, accounts and categories stay as they are.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        },
        dismissButton = {
            OutlinedButton(onClick = onDismiss, enabled = !deleting) { Text("Cancel") }
        },
        confirmButton = {
            Button(
                onClick = {
                    deleting = true
                    onConfirm { deleting = false }
                },
                enabled = !deleting,
                // The web's `destructive-solid`: the same crimson as the
                // sheet's Delete link, white on it. `danger` is lighter and
                // leaves white text faint.
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.error,
                    contentColor = Color.White,
                ),
            ) { Text(if (deleting) "Deleting…" else "Delete") }
        },
    )
}
