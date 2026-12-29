package my.kirapoket.app.accounts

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
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.ui.BackLink
import my.kirapoket.app.ui.PageTitle
import my.kirapoket.app.ui.TitleAddButton
import my.kirapoket.app.data.Account
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import my.kirapoket.app.categories.Grip
import my.kirapoket.app.data.FirestoreRepository
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.app.ui.Reorderable
import my.kirapoket.app.ui.KiraCard
import my.kirapoket.core.TypeShare
import my.kirapoket.core.accountTypeBreakdown
import my.kirapoket.core.accountsTotal
import my.kirapoket.core.summaryMoney

/**
 * Accounts, answering "how much do I have, and where?" (DESIGN.md), as the
 * web's Accounts page reads: the total and its split by type, then every
 * active account, then the archived ones folded away. View only for now:
 * accounts are added, edited and archived on the website. Opened from
 * Home's Accounts card.
 *
 * The total and the split are `:core`'s (`Balance.kt`), held to
 * `fixtures/balance.json`.
 */

/** The web's ACCOUNT_TYPE_LABELS. */
internal fun typeLabel(type: String) = when (type) {
    "bank" -> "Bank"
    "cash" -> "Cash"
    "ewallet" -> "E-wallet"
    "credit" -> "Credit card"
    "savings" -> "Savings"
    else -> "Other"
}

/** The web's ACCOUNT_ICON (Lucide). */
internal fun typeIcon(type: String) = when (type) {
    "bank" -> R.drawable.ic_banknote
    "cash" -> R.drawable.ic_wallet
    "ewallet" -> R.drawable.ic_smartphone
    "credit" -> R.drawable.ic_credit_card
    "savings" -> R.drawable.ic_piggy_bank
    else -> R.drawable.ic_circle_ellipsis
}

private val knownTypes = setOf("bank", "cash", "ewallet", "credit", "savings", "other")
internal fun tokenType(type: String) = if (type in knownTypes) type else "other"

@Composable
fun AccountsScreen(
    uid: String,
    accounts: List<Account>,
    activeAccounts: List<Account>,
    repository: FirestoreRepository,
    /** The "‹ Home" link above the title. */
    back: BackLink,
    /** A write finished: say [message] (blank says nothing) and read the data again. */
    onSaved: (message: String) -> Unit,
    /** An account's Transactions, all time, as the website's `/transactions?account=`. */
    onOpenTransactions: (accountId: String) -> Unit,
    listState: LazyListState,
    contentPadding: PaddingValues,
    modifier: Modifier = Modifier,
) {
    val space = KiraTheme.spacing
    val layout = LocalLayoutDirection.current
    val archived = remember(accounts) { accounts.filter { it.archived } }
    val total = remember(activeAccounts) { accountsTotal(activeAccounts.map { it.balance }) }
    val shares = remember(activeAccounts) { accountTypeBreakdown(activeAccounts.map { it.type to it.balance }) }
    var archivedOpen by rememberSaveable { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    var detail by remember { mutableStateOf<Account?>(null) }
    var formOpen by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<Account?>(null) }
    var archiveTarget by remember { mutableStateOf<Account?>(null) }
    var deleteTarget by remember { mutableStateOf<Account?>(null) }
    fun report(outcome: SaveOutcome, saved: String) = onSaved(
        when (outcome) {
            is SaveOutcome.Saved -> saved
            is SaveOutcome.Queued -> "Saved on this phone. It will sync when you're back online."
        },
    )
    fun setArchived(a: Account, archived: Boolean) = scope.launch {
        try {
            report(repository.setAccountArchived(uid, a.id, a.name, archived), if (archived) "Account archived." else "Account unarchived.")
            if (archived) archivedOpen = true
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            onSaved("Couldn't ${if (archived) "archive" else "unarchive"} the account. Nothing was changed. Try again.")
        }
    }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        state = listState,
        contentPadding = PaddingValues(
            start = space.lg + contentPadding.calculateStartPadding(layout),
            end = space.lg + contentPadding.calculateEndPadding(layout),
            top = space.lg + contentPadding.calculateTopPadding(),
            bottom = space.xl + contentPadding.calculateBottomPadding(),
        ),
        verticalArrangement = Arrangement.spacedBy(space.xl),
    ) {
        item(key = "title") {
            PageTitle("Accounts", back = back) {
                TitleAddButton("Add account") { editing = null; formOpen = true }
            }
        }
        item(key = "answer") { AnswerCard(total, shares, showSplit = activeAccounts.isNotEmpty() && total > 0) }
        item(key = "list") {
            if (activeAccounts.isEmpty()) {
                Text(
                    if (archived.isEmpty()) "No accounts yet. Add one with the + above."
                    else "Everything you have is archived. Add a new account, or unarchive one below.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            } else {
                AccountList(
                    activeAccounts,
                    onOpen = { detail = it },
                    onReorder = { ids ->
                        scope.launch {
                            try { repository.reorderAccounts(ids); onSaved("") }
                            catch (e: CancellationException) { throw e }
                            catch (e: Exception) { onSaved("Couldn't save the new order. Try again.") }
                        }
                    },
                )
            }
        }
        if (archived.isNotEmpty()) {
            item(key = "archived") {
                Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
                    ArchivedToggle(archived.size, archivedOpen) { archivedOpen = !archivedOpen }
                    if (archivedOpen) AccountList(archived, archived = true, onOpen = { detail = it })
                }
            }
        }
    }

    detail?.let { a ->
        AccountSheet(
            account = a,
            onTransactions = { detail = null; onOpenTransactions(a.id) },
            onEdit = { detail = null; editing = a; formOpen = true },
            // As the web: archiving asks first, unarchiving just happens.
            onArchive = { detail = null; if (a.archived) setArchived(a, false) else archiveTarget = a },
            onDelete = { detail = null; deleteTarget = a },
            onDismiss = { detail = null },
        )
    }

    if (formOpen) {
        val target = editing
        AccountFormSheet(
            editing = target,
            onSave = { fields ->
                if (target != null) report(repository.updateAccount(target.id, fields), "Account updated.")
                else report(repository.addAccount(uid, fields), "Account created.")
                formOpen = false
            },
            onDismiss = { formOpen = false },
        )
    }

    archiveTarget?.let { a ->
        ArchiveAccountDialog(
            target = a,
            onConfirm = {
                report(repository.setAccountArchived(uid, a.id, a.name, true), "Account archived.")
                archivedOpen = true
                archiveTarget = null
            },
            onDismiss = { archiveTarget = null },
        )
    }

    deleteTarget?.let { a ->
        DeleteAccountDialog(
            target = a,
            count = { repository.countAccountTransactions(uid, a.id) },
            onConfirm = {
                report(repository.deleteAccount(uid, a.id, a.name), "Account deleted.")
                deleteTarget = null
            },
            onArchiveInstead = { deleteTarget = null; archiveTarget = a },
            onViewLinked = { deleteTarget = null; onOpenTransactions(a.id) },
            onDismiss = { deleteTarget = null },
        )
    }
}

/** The answer: what everything holds, then where it sits, by type. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AnswerCard(total: Double, shares: List<TypeShare>, showSplit: Boolean) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    KiraCard(contentPadding = PaddingValues(space.xl)) {
        Column(verticalArrangement = Arrangement.spacedBy(space.xs)) {
            Text(
                "TOTAL BALANCE",
                style = MaterialTheme.typography.labelMedium,
                letterSpacing = 0.6.sp,
                color = scheme.onSurfaceVariant,
            )
            Text(
                text = summaryMoney(total),
                style = MaterialTheme.typography.displayMedium.copy(lineHeight = MaterialTheme.typography.displayMedium.fontSize),
                fontWeight = FontWeight.Bold,
                color = if (total < 0) KiraTheme.colors.danger else scheme.onSurface,
            )
            if (showSplit) {
                // The web's bar: one segment per type, as wide as its share,
                // a hairline apart.
                Row(
                    Modifier.padding(top = space.md).fillMaxWidth().height(8.dp),
                    horizontalArrangement = Arrangement.spacedBy(1.dp),
                ) {
                    for (s in shares) {
                        Box(
                            Modifier.weight(s.total.toFloat()).fillMaxHeight()
                                .clip(CircleShape)
                                .background(KiraTheme.colors.account(tokenType(s.type))),
                        )
                    }
                }
                FlowRow(
                    modifier = Modifier.padding(top = space.sm),
                    horizontalArrangement = Arrangement.spacedBy(space.md),
                    verticalArrangement = Arrangement.spacedBy(space.md),
                ) {
                    for (s in shares) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                            Box(Modifier.size(8.dp).clip(CircleShape).background(KiraTheme.colors.account(tokenType(s.type))))
                            Text(typeLabel(s.type), style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant)
                            Text(summaryMoney(s.total), style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AccountList(
    accounts: List<Account>,
    archived: Boolean = false,
    onOpen: (Account) -> Unit,
    onReorder: ((List<String>) -> Unit)? = null,
) {
    KiraCard(contentPadding = PaddingValues(horizontal = KiraTheme.spacing.lg, vertical = KiraTheme.spacing.xs)) {
        // One child, so the card's own gap doesn't open around each divider.
        Column {
            if (onReorder != null) {
                // Active rows carry the grip; archived rows have none, as the web.
                Reorderable(items = accounts, idOf = { it.id }, onReorder = onReorder) { a, grip ->
                    Column {
                        if (a.id != accounts.firstOrNull()?.id) Divider()
                        AccountRow(a, archived, grip, onOpen)
                    }
                }
            } else {
                accounts.forEachIndexed { i, a ->
                    if (i > 0) Divider()
                    AccountRow(a, archived, null, onOpen)
                }
            }
        }
    }
}

@Composable
private fun Divider() = HorizontalDivider(color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.2f))

/** The web's account row: type medallion, name over type, balance. */
@Composable
private fun AccountRow(a: Account, archived: Boolean, grip: Modifier?, onOpen: (Account) -> Unit) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    val tint = KiraTheme.colors.account(tokenType(a.type))
    // The web's tint ramp: /12 light, /20 dark.
    val wash = tint.copy(alpha = if (KiraTheme.colors.dark) 0.2f else 0.12f)
    Row(verticalAlignment = Alignment.CenterVertically) {
    if (grip != null) Grip(grip, 16)
    Row(
        Modifier
            .weight(1f)
            .heightIn(min = 56.dp)
            .clickable(role = Role.Button, onClickLabel = "Open ${a.name}") { onOpen(a) }
            .padding(vertical = space.sm),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(space.md),
    ) {
        Box(
            Modifier.size(36.dp).alpha(if (archived) 0.6f else 1f).clip(RoundedCornerShape(8.dp)).background(wash),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(typeIcon(a.type)), null, tint = tint, modifier = Modifier.size(18.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(a.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                typeLabel(a.type),
                style = MaterialTheme.typography.bodySmall,
                color = scheme.onSurfaceVariant,
            )
        }
        Text(summaryMoney(a.balance), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
    }
    }
}

/** "Archived (2)" and a chevron, as the web's; folded by default. */
@Composable
private fun ArchivedToggle(count: Int, open: Boolean, onToggle: () -> Unit) {
    val scheme = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget).clickable(role = Role.Button, onClick = onToggle),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(KiraTheme.spacing.sm),
    ) {
        Icon(painterResource(R.drawable.ic_archive), null, tint = scheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
        Text("Archived ($count)", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = scheme.onSurfaceVariant)
        Icon(
            painterResource(R.drawable.ic_chevron_down),
            null,
            tint = scheme.onSurfaceVariant,
            modifier = Modifier.size(16.dp).rotate(if (open) 180f else 0f),
        )
    }
}
