package my.kirapoket.app.transactions

import my.kirapoket.app.ui.FrostBehind
import my.kirapoket.app.ui.frostedContainer
import my.kirapoket.app.ui.frostedScrim
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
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
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialogDefaults
import androidx.compose.material3.BasicAlertDialog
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
import androidx.compose.material3.Surface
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
import my.kirapoket.core.listSummary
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
    /** Hoisted so the glass bars can tell whether anything is under them. */
    listState: LazyListState = rememberLazyListState(),
    /** Room for the bars that float over this screen, top and bottom. */
    contentPadding: PaddingValues = PaddingValues(),
) {
    val space = KiraTheme.spacing
    val layout = LocalLayoutDirection.current
    val categories = remember(data) { data.categories.associateBy { it.id } }
    val accountNames = remember(data) { data.accounts.associate { it.id to it.name } }
    val groups = remember(data) { groupByDate(sortTransactions(data.transactions)) }
    var open by remember { mutableStateOf<Transaction?>(null) }
    var confirmDelete by remember { mutableStateOf<Transaction?>(null) }
    val today = LocalDate.now()

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        state = listState,
        // Clear of the glass bars above and below, which the rows scroll under.
        contentPadding = PaddingValues(
            start = space.lg + contentPadding.calculateStartPadding(layout),
            end = space.lg + contentPadding.calculateEndPadding(layout),
            top = space.xl + contentPadding.calculateTopPadding(),
            bottom = space.xl + contentPadding.calculateBottomPadding(),
        ),
        verticalArrangement = Arrangement.spacedBy(space.sm),
    ) {
        item {
            // The web's header: the title at xl/600, the cycle (its "This
            // cycle" picker, read-only here), then the count and totals.
            Column(Modifier.padding(bottom = space.sm), verticalArrangement = Arrangement.spacedBy(space.xs)) {
                Text("Transactions", style = MaterialTheme.typography.titleLarge)
                Text(
                    text = "${cycle.start.format(dayMonth)} to ${cycle.end.format(dayMonth)}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (data.transactions.isNotEmpty()) {
                    Text(
                        text = listSummary(data.transactions),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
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

internal data class TypeStyle(val icon: Int, val soft: Color, val strong: Color)

/** A row's icon and colours by type: shared with Home's Recent card. */
@Composable
internal fun typeStyle(type: TxType): TypeStyle {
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
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = frostedContainer(),
        scrimColor = frostedScrim(),
    ) {
        FrostBehind()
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
                // The web's DialogTitle: text-base, medium.
                Text(txRowTitle(tx, categories), style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
            }

            // 2. The one number.
            Box(
                modifier = Modifier.fillMaxWidth().background(style.soft, RoundedCornerShape(8.dp)).padding(vertical = space.lg),
                contentAlignment = Alignment.Center,
            ) {
                Text(txRowAmount(tx), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold, color = style.strong)
            }

            // 3. Supporting facts, labelled by an icon rather than a word,
            // as the web does (§2: labels are a last resort). A formatted
            // date needs neither.
            Column(verticalArrangement = Arrangement.spacedBy(space.md)) {
                val date = LocalDate.parse(tx.date).format(longDate)
                val time = tx.time?.let { runCatching { LocalTime.parse(it).format(clock) }.getOrNull() }
                Text(if (time != null) "$date at $time" else date, style = MaterialTheme.typography.bodyMedium)
                Fact(
                    R.drawable.ic_wallet,
                    if (tx.type == TxType.TRANSFER) {
                        "${accountNames[tx.accountId] ?: "Unknown account"} → ${tx.toAccountId?.let { accountNames[it] } ?: "Unknown account"}"
                    } else {
                        accountNames[tx.accountId] ?: "Unknown account"
                    },
                )
                categoryLine(tx, categories)?.let { Fact(R.drawable.ic_tag, it) }
                // Source is income's category, so it takes the same tag.
                if (tx.type == TxType.INCOME) Fact(R.drawable.ic_tag, incomeSourceMeta(incomeSourceOf(tx)).label)
                whoseMoneyLabel(tx, ::formatRinggit)?.let { whose ->
                    Fact(
                        R.drawable.ic_users,
                        if (isSplitExpense(tx)) "$whose · ${formatRinggit(ownShare(tx))} yours" else whose,
                    )
                }
                tx.note?.takeIf { it.isNotEmpty() && tx.type != TxType.INCOME }?.let { Fact(R.drawable.ic_note, it, muted = true) }
            }

            // 4. The action. 5. The way out, below a divider.
            Column {
                if (canEditOnPhone(tx)) {
                    Button(onClick = onEdit, modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget)) {
                        Icon(painterResource(R.drawable.ic_pencil), contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(space.sm))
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
                    // The web's ghost button: muted until pressed, so Delete
                    // sits a tier below Edit (§2). The red is kept for the
                    // confirm step, where deleting is the primary action.
                    TextButton(
                        onClick = onDelete,
                        colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.onSurfaceVariant),
                    ) {
                        Icon(painterResource(R.drawable.ic_trash), contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(space.sm))
                        Text("Delete")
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

/** One fact under a 16dp muted icon: the web's `flex items-center gap-2`. */
@Composable
private fun Fact(icon: Int, value: String, muted: Boolean = false) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
        Icon(
            painterResource(icon),
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            // Centred on the first line: 20sp line, 16dp icon.
            modifier = Modifier.padding(top = 2.dp).size(16.dp),
        )
        Spacer(Modifier.width(KiraTheme.spacing.sm))
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            color = if (muted) MaterialTheme.colorScheme.onSurfaceVariant else Color.Unspecified,
            modifier = Modifier.weight(1f),
        )
    }
}

// ── Delete ─────────────────────────────────────────────────────────────────

/**
 * `docs/ui-patterns.md`, Confirm dialogs: the title names the thing, the
 * body says what changes and then, smaller, what does not; Cancel outlined,
 * the destructive action solid, here and only here.
 */
@OptIn(ExperimentalMaterial3Api::class)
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
    BasicAlertDialog(onDismissRequest = { if (!deleting) onDismiss() }) {
        FrostBehind()
        Surface(
            shape = AlertDialogDefaults.shape,
            color = frostedContainer(),
            tonalElevation = AlertDialogDefaults.TonalElevation,
        ) {
            val space = KiraTheme.spacing
            Column(Modifier.padding(space.xl), verticalArrangement = Arrangement.spacedBy(space.md)) {
                // The web's DialogTitle: text-base, medium.
                Text("Delete $title?", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
                Text(changes, style = MaterialTheme.typography.bodyMedium)
                Text(
                    "Nothing else is touched: your other transactions, accounts and categories stay as they are.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                // The web's footer at phone width (flex-col-reverse): both
                // full width, the action on top, Cancel under it.
                Column(Modifier.padding(top = space.sm), verticalArrangement = Arrangement.spacedBy(space.sm)) {
                    Button(
                        onClick = {
                            deleting = true
                            onConfirm { deleting = false }
                        },
                        enabled = !deleting,
                        modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
                        // The web's `destructive-solid`, white on crimson.
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.error,
                            contentColor = Color.White,
                        ),
                    ) { Text(if (deleting) "Deleting…" else "Delete") }
                    OutlinedButton(
                        onClick = onDismiss,
                        enabled = !deleting,
                        modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
                    ) { Text("Cancel") }
                }
            }
        }
    }
}
