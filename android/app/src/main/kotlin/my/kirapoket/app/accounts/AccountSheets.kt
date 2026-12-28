package my.kirapoket.app.accounts

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.categories.Buttons
import my.kirapoket.app.categories.Caps
import my.kirapoket.app.categories.Choice
import my.kirapoket.app.categories.ConfirmFrame
import my.kirapoket.app.categories.Field
import my.kirapoket.app.categories.Title
import my.kirapoket.app.data.Account
import my.kirapoket.app.ui.FrostBehind
import my.kirapoket.app.ui.frostedContainer
import my.kirapoket.app.ui.frostedScrim
import my.kirapoket.app.ui.SheetHandle
import my.kirapoket.app.ui.SheetShape
import my.kirapoket.core.ACCOUNT_TYPES
import my.kirapoket.core.AccountForm
import my.kirapoket.core.accountBalanceInput
import my.kirapoket.core.accountDeleteState
import my.kirapoket.core.accountWriteFields
import my.kirapoket.core.summaryMoney
import my.kirapoket.core.validateAccountForm

/**
 * The Accounts sheets, as `src/app/(app)/accounts/page.tsx` and in its words;
 * laid out as the phone Categories sheets (`docs/ui-patterns.md`).
 */

// ── Detail ─────────────────────────────────────────────────────────────────

/** The web's detail dialog: balance, type, the set-aside and archived notes, then the actions. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AccountSheet(
    account: Account,
    onTransactions: () -> Unit,
    onEdit: () -> Unit,
    onArchive: () -> Unit,
    onDelete: () -> Unit,
    onDismiss: () -> Unit,
) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    val tint = KiraTheme.colors.account(tokenType(account.type))
    val panel = Modifier
        .fillMaxWidth()
        .background(scheme.surfaceVariant.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
        .padding(horizontal = space.lg, vertical = space.md)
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
            Modifier.fillMaxWidth().padding(horizontal = space.xl).padding(bottom = space.xl),
            verticalArrangement = Arrangement.spacedBy(space.lg),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier
                        .size(32.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(tint.copy(alpha = if (isSystemInDarkTheme()) 0.2f else 0.12f)),
                    contentAlignment = Alignment.Center,
                ) { Icon(painterResource(typeIcon(account.type)), null, tint = tint, modifier = Modifier.size(16.dp)) }
                Spacer(Modifier.width(space.md))
                Text(account.name, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
            }
            Row(panel, verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) { Caps("Balance") }
                Text(summaryMoney(account.balance), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            }
            Row(Modifier.fillMaxWidth()) {
                Text("Type", style = MaterialTheme.typography.bodyMedium, color = scheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                Text(typeLabel(account.type), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
            }
            // Only when set: the line's presence is the information.
            if (account.earmarked) {
                Note(panel, "Set aside. Counted in your balance, but never counted as money that's free to spend.")
            }
            if (account.archived) {
                Note(panel, "Archived. Hidden from pickers and left out of your total balance. Its past transactions are untouched.")
            }
            Column {
                Row(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                    Button(onClick = onTransactions, modifier = Modifier.weight(1f).heightIn(min = KiraTheme.touchTarget)) {
                        Icon(painterResource(R.drawable.ic_list), null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(space.sm))
                        Text("Transactions")
                    }
                    OutlinedButton(onClick = onEdit, modifier = Modifier.weight(1f).heightIn(min = KiraTheme.touchTarget)) {
                        Icon(painterResource(R.drawable.ic_pencil), null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(space.sm))
                        Text("Edit")
                    }
                }
                Spacer(Modifier.height(space.lg))
                HorizontalDivider()
                Row(Modifier.fillMaxWidth().padding(top = space.sm), horizontalArrangement = Arrangement.SpaceBetween) {
                    val muted = ButtonDefaults.textButtonColors(contentColor = scheme.onSurfaceVariant)
                    TextButton(onClick = onArchive, colors = muted) {
                        Icon(painterResource(if (account.archived) R.drawable.ic_archive_restore else R.drawable.ic_archive), null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(space.sm))
                        Text(if (account.archived) "Unarchive" else "Archive")
                    }
                    TextButton(onClick = onDelete, colors = muted) {
                        Icon(painterResource(R.drawable.ic_trash), null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(space.sm))
                        Text("Delete")
                    }
                }
            }
        }
    }
}

@Composable
private fun Note(panel: Modifier, text: String) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = panel)
}

// ── Add and edit ───────────────────────────────────────────────────────────

/**
 * The web's add/edit dialog. [onSave] gets what a save writes
 * (`accountWriteFields`) once the form passes `validateAccountForm`; it
 * throws when the write fails.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AccountFormSheet(
    editing: Account?,
    onSave: suspend (Map<String, Any>) -> Unit,
    onDismiss: () -> Unit,
) {
    val space = KiraTheme.spacing
    var form by remember {
        mutableStateOf(
            editing?.let { AccountForm(it.name, it.type, accountBalanceInput(it.balance), it.earmarked) }
                ?: AccountForm(name = "", type = "bank", balance = "", earmarked = false),
        )
    }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    ModalBottomSheet(
        onDismissRequest = { if (!saving) onDismiss() },
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = frostedContainer(),
        scrimColor = frostedScrim(),
        shape = SheetShape,
        dragHandle = { SheetHandle() },
    ) {
        FrostBehind()
        Column(
            Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = space.xl)
                .padding(bottom = space.xl),
            verticalArrangement = Arrangement.spacedBy(space.lg),
        ) {
            Text(if (editing != null) "Edit account" else "Add account", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
            Field("Name") {
                OutlinedTextField(
                    value = form.name,
                    onValueChange = { form = form.copy(name = it) },
                    placeholder = { Text("e.g. Maybank") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Field("Type") {
                Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
                    for (row in ACCOUNT_TYPES.chunked(3)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                            for ((value, label) in row) {
                                Choice(label, form.type == value, Modifier.weight(1f)) { form = form.copy(type = value) }
                            }
                        }
                    }
                }
            }
            Field("Current balance (RM)") {
                OutlinedTextField(
                    value = form.balance,
                    onValueChange = { form = form.copy(balance = it) },
                    placeholder = { Text("0.00") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            // An envelope's balance is real but spoken for.
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable(role = Role.Switch) { form = form.copy(earmarked = !form.earmarked) },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f).padding(end = space.md)) {
                    Text("Money already set aside", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                    Text(
                        "An envelope you fund on payday, like fuel or groceries. Still counted in your balance, never counted as free to spend.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Switch(checked = form.earmarked, onCheckedChange = null)
            }
            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = KiraTheme.colors.danger) }
            Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
                Button(
                    enabled = !saving,
                    onClick = {
                        val problem = validateAccountForm(form)
                        if (problem != null) {
                            error = problem
                            return@Button
                        }
                        error = null
                        saving = true
                        scope.launch {
                            try {
                                onSave(accountWriteFields(form))
                            } catch (e: CancellationException) {
                                throw e
                            } catch (e: Exception) {
                                error = "Couldn't save the account. Nothing was changed. Check your connection and try again."
                            } finally {
                                saving = false
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
                ) { Text(if (saving) "Saving..." else if (editing != null) "Save changes" else "Add") }
                OutlinedButton(
                    onClick = onDismiss,
                    enabled = !saving,
                    modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
                ) { Text("Cancel") }
            }
        }
    }
}

// ── Archive and delete ─────────────────────────────────────────────────────

@Composable
private fun Muted(text: androidx.compose.ui.text.AnnotatedString) = Text(
    text,
    style = MaterialTheme.typography.bodyMedium,
    color = MaterialTheme.colorScheme.onSurfaceVariant,
)

@Composable
private fun Muted(text: String) = Muted(buildAnnotatedString { append(text) })

/** The web's "Archive account" confirm. Unarchive needs none: the caller writes it at once. */
@Composable
internal fun ArchiveAccountDialog(target: Account, onConfirm: suspend () -> Unit, onDismiss: () -> Unit) {
    var saving by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    ConfirmFrame(onDismiss = { if (!saving) onDismiss() }) {
        Title("Archive account")
        Muted(
            buildAnnotatedString {
                append("Archive ")
                withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(target.name) }
                append("? It will be hidden from your account lists and pickers, and its balance of ")
                withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(summaryMoney(target.balance)) }
                append(" will be left out of your total.")
            },
        )
        Muted("Nothing is deleted. Its past transactions stay exactly as they are, and you can unarchive it at any time.")
        if (failed) {
            Text("Couldn't archive the account. Nothing was changed. Try again.", style = MaterialTheme.typography.bodySmall, color = KiraTheme.colors.danger)
        }
        Buttons(
            action = if (saving) "Archiving..." else "Archive",
            enabled = !saving,
            onAction = {
                saving = true; failed = false
                scope.launch {
                    try { onConfirm() } catch (e: CancellationException) { throw e } catch (e: Exception) { failed = true } finally { saving = false }
                }
            },
            cancel = "Cancel",
            onCancel = onDismiss,
            cancelEnabled = !saving,
        )
    }
}

/**
 * The web's delete confirm. [count] is every transaction on the account,
 * all time; nothing is offered until it lands.
 */
@Composable
internal fun DeleteAccountDialog(
    target: Account,
    count: suspend () -> Int,
    onConfirm: suspend () -> Unit,
    onArchiveInstead: () -> Unit,
    onViewLinked: () -> Unit,
    onDismiss: () -> Unit,
) {
    var linked by remember { mutableStateOf<Int?>(null) }
    // Offline the count fails: refuse rather than guess from the loaded
    // cycles, since a queued delete would land over older transactions.
    var countFailed by remember { mutableStateOf(false) }
    LaunchedEffect(target.id) {
        try { linked = count() } catch (e: CancellationException) { throw e } catch (e: Exception) { countFailed = true }
    }
    var deleting by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val state = accountDeleteState(linked, target.archived, countFailed)
    val n = linked ?: 0
    ConfirmFrame(onDismiss = { if (!deleting) onDismiss() }) {
        Title(if (state.kind == "blocked" || state.kind == "failed") "Can't delete this account" else "Delete this account?")
        when (state.kind) {
            "failed" -> Text(
                "Couldn't check this account's transactions. Check your connection and try again.",
                style = MaterialTheme.typography.bodyMedium,
                color = KiraTheme.colors.danger,
            )
            "checking" -> Muted("Checking linked transactions…")
            "blocked" -> {
                Muted(
                    buildAnnotatedString {
                        withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)) {
                            append("$n transaction${if (n == 1) "" else "s"}")
                        }
                        append(" still ${if (n == 1) "points" else "point"} at ${target.name}. Reassign or delete ${if (n == 1) "it" else "them"} first.")
                    },
                )
                if (state.offerArchive) {
                    Muted("Archiving keeps all of it. The account drops out of your lists and total balance, and every transaction stays where it is.")
                }
                OutlinedButton(onClick = onViewLinked, modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget)) {
                    Text("View linked transactions")
                }
            }
            else -> {
                Muted(
                    buildAnnotatedString {
                        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(target.name) }
                        append(" will be deleted for good, and its balance of ")
                        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(summaryMoney(target.balance)) }
                        append(" will leave your total. You can't undo this.")
                    },
                )
                Muted("No transactions use this account, so your records and other accounts stay exactly as they are.")
            }
        }
        if (failed) {
            Text("Couldn't delete the account. Nothing was deleted. Check your connection and try again.", style = MaterialTheme.typography.bodySmall, color = KiraTheme.colors.danger)
        }
        when {
            state.kind == "blocked" && state.offerArchive -> Buttons(
                action = "Archive instead",
                enabled = true,
                onAction = onArchiveInstead,
                cancel = "Cancel",
                onCancel = onDismiss,
            )
            state.kind == "blocked" || state.kind == "failed" -> OutlinedButton(
                onClick = onDismiss,
                modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
            ) { Text("Cancel") }
            // Kept in place, disabled, while the count loads, so the buttons don't jump.
            else -> Buttons(
                action = if (deleting) "Deleting..." else "Delete",
                enabled = state.kind == "free" && !deleting,
                destructive = true,
                onAction = {
                    deleting = true; failed = false
                    scope.launch {
                        try { onConfirm() } catch (e: CancellationException) { throw e } catch (e: Exception) { failed = true } finally { deleting = false }
                    }
                },
                cancel = "Cancel",
                onCancel = onDismiss,
                cancelEnabled = !deleting,
            )
        }
    }
}
