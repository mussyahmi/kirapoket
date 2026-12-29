package my.kirapoket.app.transactions

import my.kirapoket.app.ui.FrostBehind
import my.kirapoket.app.ui.frostedContainer
import my.kirapoket.app.ui.frostedScrim
import my.kirapoket.app.ui.SheetHandle
import my.kirapoket.app.ui.SheetShape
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
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.InputChip
import androidx.compose.material3.InputChipDefaults
import androidx.compose.material3.ProvideTextStyle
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import my.kirapoket.app.ui.KiraCard
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.ui.BackLink
import my.kirapoket.app.ui.PageTitle
import my.kirapoket.app.data.CycleData
import my.kirapoket.core.Category
import my.kirapoket.core.CycleRange
import my.kirapoket.core.Transaction
import my.kirapoket.core.TxType
import my.kirapoket.core.canEditOnPhone
import my.kirapoket.core.categoryWithDescendants
import my.kirapoket.core.itemSummary
import my.kirapoket.core.relativeDay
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
 * This cycle's or last cycle's transactions, newest first, grouped by day,
 * worded exactly as the web words them (all of it from `:core`, held to
 * `fixtures/balance.json`). Tapping a row opens the detail sheet from
 * `docs/ui-patterns.md`.
 *
 * It leads with its answer (docs/superpowers/specs/2026-12-06-transactions-
 * headline-design.md): narrowed to one category from a row's "See all", what
 * it cost you and how often. Unnarrowed, the list is the answer.
 *
 * Reads nothing: these are the rows Home already loaded for its figures and
 * its comparisons with last cycle.
 */

private val dayHeading = DateTimeFormatter.ofPattern("EEEE, d MMMM yyyy")
private val longDate = DateTimeFormatter.ofPattern("d MMMM yyyy")
private val clock = DateTimeFormatter.ofPattern("h:mm a")
private val dayMonth = DateTimeFormatter.ofPattern("d MMM")

/**
 * Opened from Categories: one category's transactions from all time, as the
 * website's `/transactions?category=` shows them. Loaded by the caller, since
 * Home only holds two cycles; [transactions] is null while that load runs.
 */
/** What an all-time list is of: one category, or one account. */
enum class ScopeKind { CATEGORY, ACCOUNT }

data class AllTimeScope(
    val kind: ScopeKind,
    val id: String,
    val transactions: List<Transaction>?,
    val failed: Boolean = false,
)

/**
 * Reads one category's all-time rows into a scope; a failure becomes
 * [AllTimeScope.failed]. A cancelled read (the category changed, or an edit
 * asked for a fresh one) is rethrown, never reported as failed.
 */
suspend fun loadAllTimeScope(kind: ScopeKind, id: String, load: suspend () -> List<Transaction>): AllTimeScope =
    try {
        AllTimeScope(kind, id, load())
    } catch (e: kotlinx.coroutines.CancellationException) {
        throw e // superseded by a newer read, not a failure
    } catch (e: Exception) {
        android.util.Log.w("KiraPoket", "All-time list failed", e)
        AllTimeScope(kind, id, null, failed = true)
    }

@Composable
fun TransactionsScreen(
    data: CycleData,
    cycle: CycleRange,
    /** Last cycle's rows and range, loaded for Home's comparisons. */
    prevTransactions: List<Transaction>,
    prevCycle: CycleRange?,
    onEdit: (Transaction) -> Unit,
    /** Runs once the confirm closes; the outcome comes back as a message, as on iOS. */
    onDelete: (Transaction) -> Unit,
    modifier: Modifier = Modifier,
    /** Hoisted so the glass bars can tell whether anything is under them. */
    listState: LazyListState = rememberLazyListState(),
    /** Room for the bars that float over this screen, top and bottom. */
    contentPadding: PaddingValues = PaddingValues(),
    allTime: AllTimeScope? = null,
    /** Back to the normal list from [allTime]. */
    onClearAllTime: () -> Unit = {},
    /** An all-time list's link back to the page it was opened from. */
    back: BackLink? = null,
) {
    val space = KiraTheme.spacing
    val layout = LocalLayoutDirection.current
    val categories = remember(data) { data.categories.associateBy { it.id } }
    val accountNames = remember(data) { data.accounts.associate { it.id to it.name } }
    // Which cycle, and which category "See all" narrowed it to: both kept
    // across rotation, and the filter kept when the cycle changes, so one
    // item can be compared this cycle and last.
    var lastCycle by rememberSaveable { mutableStateOf(false) }
    var filterId by rememberSaveable { mutableStateOf<String?>(null) }
    val showLast = lastCycle && prevCycle != null
    val shownCycle = prevCycle?.takeIf { lastCycle } ?: cycle
    val cycleTxs = when {
        allTime != null -> allTime.transactions.orEmpty()
        showLast -> prevTransactions
        else -> data.transactions
    }
    // A filter on a category no longer known (deleted on the web) is dropped.
    // An account's list is shown whole: its rows mix money in, out and
    // transfers, so there is no category to narrow to and no one total.
    val filter = when (allTime?.kind) {
        ScopeKind.CATEGORY -> allTime.id
        ScopeKind.ACCOUNT -> null
        null -> filterId
    }?.let { categories[it] }
    val scopedAccount = allTime?.takeIf { it.kind == ScopeKind.ACCOUNT }?.let { s -> data.accounts.firstOrNull { it.id == s.id } }
    val shown = remember(cycleTxs, filter, data.categories) {
        if (filter == null) {
            cycleTxs
        } else {
            val ids = categoryWithDescendants(data.categories, filter.id)
            cycleTxs.filter { it.categoryId in ids }
        }
    }
    val groups = remember(shown) { groupByDate(sortTransactions(shown)) }
    val summary = remember(shown) { itemSummary(shown) }
    var open by remember { mutableStateOf<Transaction?>(null) }
    var confirmDelete by remember { mutableStateOf<Transaction?>(null) }
    val today = LocalDate.now()
    val todayKey = today.toString()
    val scope = rememberCoroutineScope()
    val periodWord = when {
        allTime != null -> "all time"
        showLast -> "last cycle"
        else -> "this cycle"
    }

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
        item(key = "title") { PageTitle("Transactions", Modifier.padding(bottom = space.md), back = back) }
        item(key = "header") {
            // Which cycle, what it is narrowed to, then the answer (the card)
            // and the dates and count under it as supporting text.
            Column(
                modifier = Modifier.padding(bottom = space.sm),
                verticalArrangement = Arrangement.spacedBy(space.md),
            ) {
                if (prevCycle != null && allTime == null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                        CyclePill("This cycle", selected = !showLast) {
                            lastCycle = false
                            scope.launch { listState.scrollToItem(0) }
                        }
                        CyclePill("Last cycle", selected = showLast) {
                            lastCycle = true
                            scope.launch { listState.scrollToItem(0) }
                        }
                    }
                }
                scopedAccount?.let { FilterTag("${it.name} · All time") { onClearAllTime() } }
                filter?.let { cat ->
                    if (allTime != null) FilterTag("${cat.name} · All time") { onClearAllTime() }
                    else FilterTag(cat.name) { filterId = null }
                }
                // Narrowed to one category, the answer is what it cost. With
                // nothing narrowed the list itself is the answer: the newest
                // row is right there, so no card repeats it.
                if (filter != null) {
                    summary?.let { HeadlineCard(it.total, cat = filter.name, period = periodWord, label = it.label) }
                }
                // Which dates, then the count: supporting text under the
                // answer, as iOS has it, under the page title.
                if (allTime == null) Column(verticalArrangement = Arrangement.spacedBy(space.xs)) {
                    Text(
                        text = "${shownCycle.start.format(dayMonth)} to ${shownCycle.end.format(dayMonth)}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    // The headline already says the count and total.
                    if (shown.isNotEmpty() && filter == null) {
                        Text(
                            text = listSummary(shown),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }

        if (groups.isEmpty()) {
            item {
                // Says why it is empty and what to do: the empty-state rule.
                Text(
                    text = when {
                        allTime?.failed == true -> "Couldn't load these transactions. Check your connection and try again."
                        allTime != null && allTime.transactions == null -> "Loading…"
                        filter != null -> "Nothing on ${filter.name} $periodWord."
                        scopedAccount != null -> "Nothing on ${scopedAccount.name} $periodWord."
                        showLast -> "Nothing was logged last cycle."
                        else -> "Nothing logged this cycle yet. Tap + to log your first one."
                    },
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
                        text = relativeDay(date, todayKey) ?: day.format(dayHeading),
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
            onSeeAll = { id ->
                open = null
                filterId = id
                scope.launch { listState.scrollToItem(0) }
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
            onConfirm = {
                confirmDelete = null
                onDelete(tx)
            },
            onDismiss = { confirmDelete = null },
        )
    }
}

// ── The top of the list ─────────────────────────────────────────────────────

/** One of the two cycle pills: the form's pill, picked is the orange fill. */
@Composable
private fun CyclePill(text: String, selected: Boolean, onClick: () -> Unit) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        label = { ProvideTextStyle(MaterialTheme.typography.bodyMedium) { Text(text) } },
        shape = CircleShape,
        modifier = Modifier.heightIn(min = 36.dp),
        colors = FilterChipDefaults.filterChipColors(
            labelColor = MaterialTheme.colorScheme.onSurface,
            selectedContainerColor = MaterialTheme.colorScheme.primary,
            selectedLabelColor = MaterialTheme.colorScheme.onPrimary,
        ),
    )
}

/** What the list is narrowed to: the name, and an × that clears it. */
@Composable
private fun FilterTag(name: String, onClear: () -> Unit) {
    InputChip(
        selected = true,
        onClick = onClear,
        label = { ProvideTextStyle(MaterialTheme.typography.bodyMedium) { Text(name, maxLines = 1, overflow = TextOverflow.Ellipsis) } },
        trailingIcon = {
            Icon(painterResource(R.drawable.ic_x), contentDescription = "Show everything", modifier = Modifier.size(16.dp))
        },
        shape = CircleShape,
        modifier = Modifier.heightIn(min = 36.dp),
        colors = InputChipDefaults.inputChipColors(
            selectedContainerColor = MaterialTheme.colorScheme.surfaceVariant,
            selectedLabelColor = MaterialTheme.colorScheme.onSurface,
            selectedTrailingIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
        ),
        border = null,
    )
}

/**
 * Narrowed to one category: what it cost you, the largest figure on the
 * screen (the hero style of Home's summary card), then how often.
 */
@Composable
private fun HeadlineCard(total: Double, cat: String, period: String, label: String) {
    val space = KiraTheme.spacing
    KiraCard(contentPadding = PaddingValues(space.xl)) {
        Column(verticalArrangement = Arrangement.spacedBy(space.xs)) {
            Text(
                text = formatRinggit(total),
                // text-4xl, leading-none, as the summary card's hero.
                style = MaterialTheme.typography.displayMedium.copy(lineHeight = MaterialTheme.typography.displayMedium.fontSize),
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = "on $cat · $period",
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = space.xs),
            )
            Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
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
    /** Narrows the list to this category; offered for an expense that has one. */
    onSeeAll: (String) -> Unit,
    onDelete: () -> Unit,
    onDismiss: () -> Unit,
) {
    val space = KiraTheme.spacing
    val style = typeStyle(tx.type)
    val seeAll = tx.categoryId?.let { categories[it] }?.takeIf { tx.type == TxType.EXPENSE }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = frostedContainer(),
        scrimColor = frostedScrim(),
        shape = SheetShape,
        dragHandle = { SheetHandle() },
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
                // One row, at most two: "See all" outlined, Edit the one solid.
                Row(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                    seeAll?.let { cat ->
                        val label = @Composable { Text("See all ${cat.name}", maxLines = 1, overflow = TextOverflow.Ellipsis) }
                        val size = Modifier.weight(1f).heightIn(min = KiraTheme.touchTarget)
                        // The solid one when Edit is not offered: a sheet
                        // always has exactly one.
                        if (canEditOnPhone(tx)) {
                            OutlinedButton(onClick = { onSeeAll(cat.id) }, modifier = size) { label() }
                        } else {
                            Button(onClick = { onSeeAll(cat.id) }, modifier = size) { label() }
                        }
                    }
                    if (canEditOnPhone(tx)) {
                        Button(onClick = onEdit, modifier = Modifier.weight(1f).heightIn(min = KiraTheme.touchTarget)) {
                            Icon(painterResource(R.drawable.ic_pencil), contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(space.sm))
                            Text("Edit")
                        }
                    }
                }
                if (!canEditOnPhone(tx)) {
                    if (seeAll != null) Spacer(Modifier.height(space.md))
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
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    val amount = formatRinggit(tx.amount)
    val from = accountNames[tx.accountId]
    val to = tx.toAccountId?.let { accountNames[it] }
    val changes = when (tx.type) {
        TxType.EXPENSE -> "This removes the $amount expense" + (from?.let { " and puts $amount back in $it." } ?: ".")
        TxType.INCOME -> "This removes the $amount income" + (from?.let { " and takes $amount out of $it." } ?: ".")
        TxType.TRANSFER -> "This removes the $amount transfer" +
            (if (from != null && to != null) " and moves $amount back from $to to $from." else ".")
    }
    BasicAlertDialog(onDismissRequest = onDismiss) {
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
                        // Closes at once, as iOS's system alert does; the
                        // outcome arrives as a message.
                        onClick = onConfirm,
                        modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
                        // The web's `destructive-solid`, white on crimson.
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.error,
                            contentColor = Color.White,
                        ),
                    ) { Text("Delete") }
                    OutlinedButton(
                        onClick = onDismiss,
                        modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
                    ) { Text("Cancel") }
                }
            }
        }
    }
}
