package my.kirapoket.app.expense

import my.kirapoket.app.ui.PillSegmented
import my.kirapoket.app.ui.largeText
import my.kirapoket.app.PillShape
import androidx.compose.material3.DatePickerDefaults
import my.kirapoket.app.ui.FrostBehind
import my.kirapoket.app.ui.frostedContainer
import my.kirapoket.app.ui.frostedScrim
import my.kirapoket.app.ui.SheetHandle
import my.kirapoket.app.ui.SheetShape
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.core.isAmountInput
import my.kirapoket.core.Category
import my.kirapoket.core.INCOME_SOURCES
import my.kirapoket.core.TxType
import my.kirapoket.core.Whose
import my.kirapoket.core.incomeSourceMeta
import my.kirapoket.core.leavesShort
import my.kirapoket.core.formatRinggit
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Add or edit a transaction. The web form's order and words, so someone who
 * uses both never has to relearn either: type, amount, date, source (income),
 * account, destination (transfer), category (expense), note.
 *
 * Draws only. Every rule (what is accepted, what is refused and why, what
 * the balances become) comes from [AddExpenseViewModel], which takes it from
 * `:core`.
 */

/** The web's "Whose money?" choices, in its order and words. */
private val WHOSE = listOf(
    Whose.MINE to "Mine",
    Whose.OTHERS to "Someone else's",
    Whose.BOTH to "Both",
)

/** The switch's three choices, in the web's order. */
private val TYPES = listOf(
    TxType.EXPENSE to "Expense",
    TxType.INCOME to "Income",
    TxType.TRANSFER to "Transfer",
)

private val dayMonthYear = DateTimeFormatter.ofPattern("d MMM yyyy")
private val clock = DateTimeFormatter.ofPattern("h:mm a")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AddExpenseScreen(
    viewModel: AddExpenseViewModel,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val form by viewModel.form.collectAsStateWithLifecycle()
    val space = KiraTheme.spacing
    val today = remember { LocalDate.now() }

    BackHandler(onBack = onClose)

    var showCalendar by remember { mutableStateOf(false) }
    // The amount is the first thing typed, nearly always: open with the
    // keyboard already up for it.
    val amountFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) { amountFocus.requestFocus() }
    // The caret, kept here because the view model holds only the text. It
    // starts at the end, so an edit form's "12.5" is corrected with
    // backspace, not by finding the end of it first.
    var amountCaret by remember { mutableStateOf(TextRange(form.amount.length)) }
    var showClock by remember { mutableStateOf(false) }

    Column(modifier.fillMaxSize().statusBarsPadding().imePadding()) {
        // Header, as the web's: a ghost back arrow and the title at xl/600.
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = space.sm, vertical = space.xs),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onClose) {
                Icon(painterResource(R.drawable.ic_arrow_left), contentDescription = "Back", modifier = Modifier.size(20.dp))
            }
            Text(
                text = if (viewModel.isEdit) "Edit transaction" else "New transaction",
                style = MaterialTheme.typography.titleLarge,
            )
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = space.xl, vertical = space.md),
            verticalArrangement = Arrangement.spacedBy(space.xl),
        ) {
            // The web's segmented Type switch, first, because it decides
            // which of the sections below exist at all.
            PillSegmented(
                options = TYPES,
                selected = form.type,
                onSelect = viewModel::setType,
                modifier = Modifier.fillMaxWidth(),
                height = 40.dp,
            )

            // Amount: labelled above, a plain box, as every web field is.
            Section("Amount (RM)") {
            OutlinedTextField(
                value = TextFieldValue(form.amount, amountCaret),
                onValueChange = { typed ->
                    // A refused keystroke leaves both the text and the caret.
                    if (isAmountInput(typed.text)) {
                        viewModel.setAmount(typed.text)
                        amountCaret = typed.selection
                    }
                },
                placeholder = { Text("0.00") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.fillMaxWidth().focusRequester(amountFocus),
            )
            }

            Section("Date") {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(space.sm),
                ) {
                    val yesterday = today.minusDays(1)
                    val picked = form.date != today && form.date != yesterday
                    Pill(
                        selected = form.date == today,
                        onClick = { viewModel.setDate(today) },
                        label = { Text("Today") },
                    )
                    Pill(
                        selected = form.date == yesterday,
                        onClick = { viewModel.setDate(yesterday) },
                        label = { Text("Yesterday") },
                    )
                    Pill(
                        selected = picked,
                        onClick = { showCalendar = true },
                        icon = R.drawable.ic_calendar,
                        label = { Text(if (picked) form.date.format(dayMonthYear) else "Pick a date") },
                    )
                    // Same row as the date, as on the web: it answers the same
                    // question and, prefilled with now, is rarely touched.
                    Pill(
                        selected = false,
                        onClick = { showClock = true },
                        icon = R.drawable.ic_clock,
                        label = { Text(form.time.format(clock)) },
                    )
                }
            }

            // Income only: a loan or an EPF withdrawal arrives the way a salary
            // does, and only earned and gift count as income. The hint under
            // the pills says which this one is.
            if (form.type == TxType.INCOME) {
                Section("Source") {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                        INCOME_SOURCES.forEach { src ->
                            Pill(
                                selected = form.source == src.value,
                                onClick = { viewModel.setSource(src.value) },
                                label = { Text(src.label) },
                            )
                        }
                    }
                    Muted(incomeSourceMeta(form.source).hint)
                }
            }

            Section(if (form.type == TxType.TRANSFER) "From account" else "Account") {
                if (viewModel.accounts.isEmpty()) {
                    Muted("No accounts yet. Add one on the website first.")
                } else {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                        viewModel.accounts.forEach { a ->
                            Pill(
                                selected = form.accountId == a.id,
                                onClick = { viewModel.setAccount(a.id) },
                                label = { Text(a.name) },
                            )
                        }
                    }
                }
            }

            if (form.type == TxType.TRANSFER) {
                Section("To account") {
                    val destinations = viewModel.toAccounts(form)
                    if (destinations.isEmpty()) {
                        Muted("A transfer needs a second account. Add one on the website first.")
                    } else {
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                            destinations.forEach { a ->
                                Pill(
                                    selected = form.toAccountId == a.id,
                                    onClick = { viewModel.setToAccount(a.id) },
                                    label = { Text(a.name) },
                                )
                            }
                        }
                    }
                }
            }

            if (form.type == TxType.EXPENSE) {
                Section("Category") {
                    if (viewModel.level1.isEmpty()) {
                        Muted("No categories. Add them on the website first.")
                    } else {
                        Pills(viewModel.level1, form.l1Id, viewModel::pickL1)
                    }
                }
            }

            // Each level appears below the fold on a phone, so picking the
            // one above scrolls it into view, as the web's `queueReveal` does.
            // Only a pick made here: an edit form opens with every level
            // chosen, and should stay at the top, on the amount.
            val openedWith = remember { form.l1Id to form.l2Id }
            val l2 = viewModel.level2(form)
            if (l2.isNotEmpty()) {
                Section("Subcategory", revealOn = form.l1Id.takeIf { it != openedWith.first }) { Pills(l2, form.l2Id, viewModel::pickL2) }
            }

            val l3 = viewModel.level3(form)
            if (form.l2Id != null && l3.isNotEmpty()) {
                Section("Item", revealOn = form.l2Id.takeIf { it != openedWith.second }) { Pills(l3, form.l3Id, viewModel::pickL3) }
            }

            // Whose money: the other half of "Held for others". The balance
            // moves either way; spending and budgets count only your part.
            // Same pills-and-hint shape as Source, as on the web.
            if (form.type == TxType.EXPENSE) {
                Section("Whose money?") {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                        WHOSE.forEach { (value, label) ->
                            Pill(
                                selected = form.whose == value,
                                onClick = { viewModel.setWhose(value) },
                                label = { Text(label) },
                            )
                        }
                    }
                    if (form.whose == Whose.BOTH) {
                        FieldLabel("Someone else's part (RM)", Modifier.padding(top = space.sm))
                        OutlinedTextField(
                            value = form.othersPart,
                            onValueChange = viewModel::setOthersPart,
                            placeholder = { Text("0.00") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    // The web's three hints, word for word.
                    Muted(
                        when (form.whose) {
                            Whose.OTHERS ->
                                "Bought with money you're holding for someone else. Excluded from your spending and budgets."
                            Whose.BOTH -> viewModel.ownPart(form)?.let {
                                "Yours: ${formatRinggit(it)}, counted in your spending and budgets. " +
                                    "The rest comes out of money you're holding for someone else."
                            } ?: "Paid partly with money you're holding for someone else. " +
                                "Only your part counts in your spending and budgets."
                            Whose.MINE -> "Counts towards your spending and budgets."
                        },
                    )
                }
            }

            Section("Note (optional)") {
                OutlinedTextField(
                    value = form.note,
                    onValueChange = viewModel::setNote,
                    placeholder = { Text("Add a note...") },
                    minLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
                // Notes used before, one tap to write again; as on the web.
                val noteOptions = remember(form.type, form.l1Id, form.l2Id, form.l3Id, form.note) {
                    viewModel.noteOptions(form)
                }
                if (noteOptions.isNotEmpty()) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                        noteOptions.forEach { n ->
                            Pill(
                                selected = false,
                                onClick = { viewModel.setNote(n) },
                                label = { Text(n, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                            )
                        }
                    }
                }
            }
        }

        // The one solid button, pinned so it is reachable with the keyboard up.
        // The error sits directly above it: it is about the press just made.
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = space.xl, vertical = space.md),
        ) {
            form.error?.let {
                Text(
                    text = it,
                    style = MaterialTheme.typography.bodySmall,
                    color = KiraTheme.colors.dangerStrong,
                )
                Spacer(Modifier.height(space.sm))
            }
            Button(
                onClick = viewModel::submit,
                enabled = !form.saving,
                modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
            ) {
                Text(
                    when {
                        viewModel.confirmBeforeSaving -> "Review"
                        viewModel.isEdit -> "Save changes"
                        else -> "Save ${TYPES.first { it.first == form.type }.second.lowercase()}"
                    },
                )
            }
        }
    }

    if (showCalendar) {
        CalendarDialog(
            initial = form.date,
            latest = today,
            onPick = {
                viewModel.setDate(it)
                showCalendar = false
            },
            onDismiss = { showCalendar = false },
        )
    }

    if (showClock) {
        ClockDialog(
            initial = form.time,
            onPick = {
                viewModel.setTime(it)
                showClock = false
            },
            onDismiss = { showClock = false },
        )
    }

    if (form.confirming) {
        viewModel.preview(form)?.let { preview ->
            ConfirmSheet(
                preview = preview,
                isEdit = viewModel.isEdit,
                saving = form.saving,
                onSave = viewModel::save,
                onDismiss = viewModel::dismissConfirm,
            )
        }
    }
}

/**
 * A labelled group. With [revealOn], it scrolls itself fully into view each
 * time that value changes to something non-null: the pick that made it appear.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Section(label: String, revealOn: Any? = null, content: @Composable () -> Unit) {
    val reveal = remember { BringIntoViewRequester() }
    if (revealOn != null) {
        LaunchedEffect(revealOn) { reveal.bringIntoView() }
    }
    Column(
        modifier = Modifier.bringIntoViewRequester(reveal),
        verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.sm),
    ) {
        FieldLabel(label)
        content()
    }
}

/** The web's `<Label>`: text-sm, medium, in the text colour, not muted. */
@Composable
private fun FieldLabel(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, modifier = modifier)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Pills(options: List<Category>, selected: String?, onPick: (String) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(KiraTheme.spacing.sm)) {
        options.forEach { c ->
            Pill(
                selected = selected == c.id,
                onClick = { onPick(c.id) },
                label = { Text(c.name) },
            )
        }
    }
}

/**
 * A choice pill. Picked means the brand colour, solid, as on the web; the
 * Material default tints it a grey-violet that is not in KiraPoket's palette.
 */
@Composable
private fun Pill(selected: Boolean, onClick: () -> Unit, icon: Int? = null, label: @Composable () -> Unit) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        // The web's pills: text-sm at normal weight, in the text colour
        // whether picked or not; picked is the fill, not dimmer words.
        label = { ProvideTextStyle(MaterialTheme.typography.bodyMedium) { label() } },
        leadingIcon = icon?.let { { Icon(painterResource(it), contentDescription = null, modifier = Modifier.size(16.dp)) } },
        shape = PillShape,
        modifier = Modifier.heightIn(min = 36.dp),
        colors = FilterChipDefaults.filterChipColors(
            labelColor = MaterialTheme.colorScheme.onSurface,
            iconColor = MaterialTheme.colorScheme.onSurface,
            selectedContainerColor = MaterialTheme.colorScheme.primary,
            selectedLabelColor = MaterialTheme.colorScheme.onPrimary,
            selectedLeadingIconColor = MaterialTheme.colorScheme.onPrimary,
        ),
    )
}

@Composable
private fun Muted(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

// ── Pickers ────────────────────────────────────────────────────────────────

/** The picker works in UTC midnights; the form works in local dates. */
private fun LocalDate.utcMillis() = atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
private fun Long.utcDate(): LocalDate = Instant.ofEpochMilli(this).atZone(ZoneOffset.UTC).toLocalDate()

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CalendarDialog(
    initial: LocalDate,
    latest: LocalDate,
    onPick: (LocalDate) -> Unit,
    onDismiss: () -> Unit,
) {
    val state = rememberDatePickerState(
        initialSelectedDateMillis = initial.utcMillis(),
        // No future dates: the web's calendar refuses them too.
        selectableDates = object : SelectableDates {
            override fun isSelectableDate(utcTimeMillis: Long) = !utcTimeMillis.utcDate().isAfter(latest)
            override fun isSelectableYear(year: Int) = year <= latest.year
        },
    )
    val colors = DatePickerDefaults.colors(containerColor = frostedContainer())
    DatePickerDialog(
        onDismissRequest = onDismiss,
        colors = colors,
        confirmButton = {
            TextButton(onClick = { state.selectedDateMillis?.let { onPick(it.utcDate()) } ?: onDismiss() }) {
                Text("Done")
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    ) {
        FrostBehind()
        DatePicker(state = state, colors = colors)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ClockDialog(initial: LocalTime, onPick: (LocalTime) -> Unit, onDismiss: () -> Unit) {
    val state = rememberTimePickerState(initialHour = initial.hour, initialMinute = initial.minute)
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(onClick = { onPick(LocalTime.of(state.hour, state.minute)) }) { Text("Done") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
        text = {
            FrostBehind()
            TimePicker(state = state)
        },
        containerColor = frostedContainer(),
    )
}

// ── Confirm ────────────────────────────────────────────────────────────────

/**
 * The web's confirm dialog, as a bottom sheet: the amount, the details, what
 * happens to the account, what happens to the budget. Same figures in the
 * same order, so the two never look like they disagree.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ConfirmSheet(
    preview: ExpensePreview,
    isEdit: Boolean,
    saving: Boolean,
    onSave: () -> Unit,
    onDismiss: () -> Unit,
) {
    val space = KiraTheme.spacing
    val colors = KiraTheme.colors
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = frostedContainer(),
        scrimColor = frostedScrim(),
        shape = SheetShape,
        // A sheet tall with large text stops below the status bar.
        modifier = Modifier.statusBarsPadding(),
        dragHandle = { SheetHandle() },
    ) {
        FrostBehind()
        // The summary scrolls; Cancel and Save stay under it, always in view.
        Column(
            modifier = Modifier
                .weight(1f, fill = false)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = space.xl)
                .padding(bottom = space.sm),
            verticalArrangement = Arrangement.spacedBy(space.lg),
        ) {
            // The web's two titles, word for word.
            Text(
                text = if (isEdit) "Confirm changes" else "Confirm new transaction",
                style = MaterialTheme.typography.titleMedium,
            )

            // The web's headline: the type, then the amount signed and
            // coloured by it. Money out red, in green, moved blue.
            val (sign, accent) = when (preview.type) {
                TxType.EXPENSE -> "-" to colors.dangerStrong
                TxType.INCOME -> "+" to colors.successStrong
                TxType.TRANSFER -> "" to colors.infoStrong
            }
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                Caption(preview.type.name)
                Text(
                    text = "$sign${formatRinggit(preview.amount)}",
                    style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.Bold,
                    color = accent,
                )
            }

            Panel {
                Detail("Date", "${preview.date.format(dayMonthYear)}, ${preview.time.format(clock)}")
                if (preview.type == TxType.TRANSFER) {
                    Detail("Accounts", "${preview.accountName}  →  ${preview.toAccountName.orEmpty()}")
                } else {
                    Detail("Account", preview.accountName)
                }
                if (preview.categoryPath.isNotEmpty()) Detail("Category", preview.categoryPath)
                preview.sourceLabel?.let { label ->
                    Detail("Source", label, under = "Not counted as income".takeIf { preview.sourceExcluded })
                }
                if (preview.note.isNotEmpty()) Detail("Note", preview.note)
            }

            // Empty only when the row's account no longer exists: nothing moves.
            if (preview.impacts.isNotEmpty()) Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
                Caption("Account impact")
                // One panel per account that moves: an edit that switches
                // account moves two, one back and one out.
                for (impact in preview.impacts) {
                    val short = leavesShort(impact.before, impact.after)
                    Panel(tint = if (short) colors.dangerSoft else null) {
                        Pair {
                            Text(impact.account.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                            Text(
                                // An amount never breaks in two: before and after take a line each instead.
                                text = formatRinggit(impact.before) + (if (largeText()) "\n→ " else "  →  ") +
                                    formatRinggit(impact.after),
                                style = MaterialTheme.typography.bodyMedium,
                                color = if (short) colors.dangerStrong else MaterialTheme.colorScheme.onSurface,
                            )
                        }
                        if (short) {
                            Text(
                                text = "Short by ${formatRinggit(-impact.after)}, not enough in this account.",
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.dangerStrong,
                            )
                        }
                    }
                }
            }

            preview.budget?.let { b ->
                Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
                    Caption("Budget impact")
                    Panel(tint = if (b.isOver) colors.dangerSoft else null) {
                        Pair {
                            Text(b.categoryName, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                            Text(
                                text = if (b.isOver) "${formatRinggit(b.leftOrOver)} over" else "${formatRinggit(b.leftOrOver)} left",
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.Medium,
                                color = if (b.isOver) colors.dangerStrong else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Bar(fraction = b.usedFraction.toFloat(), over = b.isOver)
                        Text(
                            text = "${formatRinggit(b.projected)} of ${formatRinggit(b.budget)}",
                            style = MaterialTheme.typography.bodySmall,
                            // No grey on a coloured panel: a shade of the panel's own colour.
                            color = if (b.isOver) colors.dangerStrong else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }

        }
        ConfirmButtons(preview, saving, onSave, onDismiss)
    }
}

/**
 * Cancel outline, the action solid: the confirm-dialog rule. Stacked at the
 * large font sizes, as on iOS.
 */
@Composable
private fun ConfirmButtons(preview: ExpensePreview, saving: Boolean, onSave: () -> Unit, onDismiss: () -> Unit) {
    val space = KiraTheme.spacing
    val cancel: @Composable (Modifier) -> Unit = { modifier ->
        OutlinedButton(
            onClick = onDismiss,
            enabled = !saving,
            modifier = modifier.heightIn(min = KiraTheme.touchTarget),
        ) { Text("Cancel") }
    }
    val save: @Composable (Modifier) -> Unit = { modifier ->
        Button(
            onClick = onSave,
            enabled = !saving,
            modifier = modifier.heightIn(min = KiraTheme.touchTarget),
        ) {
            // The web's label: saving past zero is allowed, and the button
            // says so rather than pretending nothing is wrong.
            val anyShort = preview.impacts.any { leavesShort(it.before, it.after) }
            Text(
                when {
                    saving -> "Saving…"
                    anyShort -> "Save anyway"
                    else -> "Save"
                },
            )
        }
    }
    val padding = Modifier.fillMaxWidth().padding(horizontal = space.xl).padding(top = space.sm, bottom = space.xl)
    if (largeText()) {
        Column(padding, verticalArrangement = Arrangement.spacedBy(space.sm)) {
            cancel(Modifier.fillMaxWidth())
            save(Modifier.fillMaxWidth())
        }
    } else {
        Row(padding, horizontalArrangement = Arrangement.spacedBy(space.md)) {
            cancel(Modifier.weight(1f))
            save(Modifier.weight(1f))
        }
    }
}

/** Two things at either end of a row; one above the other at the large font sizes. */
@Composable
private fun Pair(content: @Composable () -> Unit) {
    if (largeText()) {
        Column(verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.xs)) { content() }
    } else {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) { content() }
    }
}

@Composable
private fun Caption(text: String) {
    // The web's `text-xs uppercase tracking-wide`: capitals only on a tiny
    // label, with tracking-wide's 0.025em of 12sp.
    Text(
        text = text.uppercase(),
        style = MaterialTheme.typography.labelSmall,
        fontWeight = FontWeight.Medium,
        letterSpacing = 0.3.sp,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
private fun Panel(tint: androidx.compose.ui.graphics.Color? = null, content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(
                color = tint ?: MaterialTheme.colorScheme.surfaceVariant,
                shape = MaterialTheme.shapes.small,
            )
            .padding(horizontal = KiraTheme.spacing.md, vertical = KiraTheme.spacing.md),
        verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.sm),
    ) { content() }
}

/** A label and its value; [under] is a muted second line beneath the value. */
@Composable
private fun Detail(label: String, value: String, under: String? = null) {
    val stacked = largeText()
    Pair {
        Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (!stacked) Spacer(Modifier.width(KiraTheme.spacing.md))
        Column(horizontalAlignment = if (stacked) Alignment.Start else Alignment.End) {
            Text(value, style = MaterialTheme.typography.bodySmall)
            under?.let {
                Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun Bar(fraction: Float, over: Boolean) {
    Box(
        Modifier
            .fillMaxWidth()
            .height(8.dp)
            .background(MaterialTheme.colorScheme.surface, PillShape),
    ) {
        Box(
            Modifier
                .fillMaxWidth(fraction.coerceIn(0f, 1f))
                .fillMaxHeight()
                .background(
                    if (over) KiraTheme.colors.danger else MaterialTheme.colorScheme.primary,
                    PillShape,
                ),
        )
    }
}
