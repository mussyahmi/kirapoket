package my.kirapoket.app.categories

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialogDefaults
import androidx.compose.material3.BasicAlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.ui.FrostBehind
import my.kirapoket.app.ui.frostedContainer
import my.kirapoket.app.ui.frostedScrim
import my.kirapoket.app.ui.SheetHandle
import my.kirapoket.app.ui.SheetShape
import my.kirapoket.core.Category
import my.kirapoket.core.CategoryForm
import my.kirapoket.core.CycleRange
import my.kirapoket.core.RUNNING_LOW
import my.kirapoket.core.BudgetType
import my.kirapoket.core.countWeekdays
import my.kirapoket.core.dailyBudgetDays
import my.kirapoket.core.deleteBlockReason
import my.kirapoket.core.effectiveCatBudget
import my.kirapoket.core.formatRinggit
import my.kirapoket.core.initialWeekdays
import my.kirapoket.core.spendMeterView
import my.kirapoket.core.validateCategoryForm
import java.time.format.DateTimeFormatter
import kotlin.math.abs

private val dayMonth = DateTimeFormatter.ofPattern("d MMM")
private const val SAVE_FAILED = "Couldn't save the category. Nothing was changed. Check your connection and try again."

// ── Item detail ────────────────────────────────────────────────────────────

/**
 * An item's detail sheet, as the website's preview dialog and
 * `docs/ui-patterns.md`'s Detail sheet: identity, the budget fact, due day,
 * note and links; Transactions solid with Edit beside it; Archive and Delete
 * set apart below as labelled tertiary text.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ItemSheet(
    item: Category,
    color: Color,
    cycle: CycleRange,
    spent: Double,
    onTransactions: () -> Unit,
    onEdit: () -> Unit,
    onArchive: () -> Unit,
    onDelete: () -> Unit,
    onDismiss: () -> Unit,
) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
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
                    Modifier.size(32.dp).background(color.copy(alpha = 0.14f), RoundedCornerShape(8.dp)),
                    contentAlignment = Alignment.Center,
                ) { Box(Modifier.size(10.dp).clip(CircleShape).background(color)) }
                Spacer(Modifier.width(space.md))
                Text(item.name, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
            }
            DetailRows(item, cycle, spent)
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
                        Icon(painterResource(if (item.archived) R.drawable.ic_archive_restore else R.drawable.ic_archive), null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(space.sm))
                        Text(if (item.archived) "Unarchive" else "Archive")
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

/** The website's CategoryDetailRows: what is left leads; spent is the line under the meter. */
@Composable
private fun DetailRows(item: Category, cycle: CycleRange, spent: Double) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    val colors = KiraTheme.colors
    val hasBudget = item.budget != null
    val total = if (hasBudget) effectiveCatBudget(item, cycle) else 0.0
    val remaining = total - spent
    val state = when {
        !hasBudget || total <= 0 -> "none"
        abs(remaining) < 0.005 -> "exact"
        remaining < 0 -> "over"
        spent / total >= RUNNING_LOW -> "low"
        else -> "under"
    }
    val panel = Modifier.fillMaxWidth().background(scheme.surfaceVariant.copy(alpha = 0.5f), RoundedCornerShape(12.dp)).padding(horizontal = space.lg, vertical = space.md)
    Column(verticalArrangement = Arrangement.spacedBy(space.md)) {
        Column(panel, verticalArrangement = Arrangement.spacedBy(space.md)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
                Column(Modifier.weight(1f)) {
                    Caps(when (state) { "none" -> "Spent"; "over" -> "Over by"; else -> "Left" })
                    Text(
                        formatRinggit(when (state) { "none" -> spent; "exact" -> 0.0; else -> abs(remaining) }),
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.Bold,
                        color = when (state) {
                            "over" -> colors.danger
                            "low" -> colors.warningStrong
                            "under" -> colors.success
                            else -> scheme.onSurface
                        },
                    )
                }
                if (hasBudget) {
                    Column(horizontalAlignment = Alignment.End) {
                        Text("of", style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant)
                        Text(formatRinggit(total), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                        if (item.budgetType == BudgetType.DAILY) {
                            Text("${formatRinggit(item.budget ?: 0.0)}/day × ${dailyBudgetDays(item, cycle)} days",
                                style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant)
                        }
                    }
                }
            }
            if (state != "none") {
                spendMeterView(spent, total, remaining)?.let { view ->
                    Box(Modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(scheme.surfaceVariant)) {
                        Box(
                            Modifier.fillMaxWidth((view.fill / 100).coerceIn(0.0, 1.0).toFloat()).height(8.dp).clip(CircleShape).background(
                                when (state) { "over" -> colors.danger; "exact", "low" -> colors.warning; else -> colors.success },
                            ),
                        )
                    }
                }
                Text(
                    if (state == "exact") "${formatRinggit(spent)} spent, exactly on budget" else "${formatRinggit(spent)} spent this cycle",
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Medium,
                    color = when (state) { "over" -> colors.danger; "exact" -> colors.warningStrong; else -> scheme.onSurfaceVariant },
                )
            }
        }
        item.dueDay?.let { day ->
            Row(Modifier.fillMaxWidth().padding(horizontal = space.xs)) {
                Text("Due", style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                Text("Day $day each month", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
            }
        }
        item.note?.takeIf { it.isNotBlank() }?.let { note ->
            Column(panel, verticalArrangement = Arrangement.spacedBy(space.xs)) {
                Caps("Note")
                Text(note, style = MaterialTheme.typography.bodyMedium)
            }
        }
        item.links?.takeIf { it.isNotEmpty() }?.let { links ->
            val context = LocalContext.current
            Column(panel, verticalArrangement = Arrangement.spacedBy(space.sm)) {
                Caps("Links")
                for (link in links) {
                    Text(
                        link,
                        style = MaterialTheme.typography.bodyMedium,
                        color = scheme.primary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.clickable(role = Role.Button) {
                            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link))) }
                        },
                    )
                }
            }
        }
    }
}

@Composable
internal fun Caps(text: String) {
    Text(text.uppercase(), style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

// ── Add and edit ───────────────────────────────────────────────────────────

/**
 * The website's add/edit dialog, as a sheet: Name for every level, Type for a
 * new root, and for an item its budget, due day, note and links. Checked and
 * written by `:core`'s CategoryRules.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun CategoryFormSheet(
    request: FormRequest,
    cycle: CycleRange,
    onDismiss: () -> Unit,
    onSave: suspend (form: CategoryForm, level: Int, type: String?) -> Unit,
) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    val editing = request.editing
    var form by remember {
        mutableStateOf(
            editing?.let { c ->
                CategoryForm(
                    name = c.name,
                    budgetType = if (c.budgetType == BudgetType.DAILY) "daily" else "cycle",
                    budget = c.budget?.let { plain(it) } ?: "",
                    budgetWeekdays = initialWeekdays(c),
                    dueDay = c.dueDay?.toString() ?: "",
                    note = c.note ?: "",
                    links = c.links ?: emptyList(),
                    color = c.color ?: "",
                )
            } ?: CategoryForm(),
        )
    }
    var type by remember { mutableStateOf(request.type) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val title = when {
        editing?.level == 2 -> "Edit subcategory"
        editing?.level == 3 -> "Edit item"
        editing != null -> "Edit category"
        request.level == 1 -> "Add L1 Category"
        request.level == 2 -> "Add subcategory"
        else -> "Add item"
    }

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
            Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
            Field("Name") {
                OutlinedTextField(
                    value = form.name,
                    onValueChange = { form = form.copy(name = it) },
                    placeholder = { Text("e.g. Groceries") },
                    singleLine = true,
                    readOnly = editing?.level == 1,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (request.level == 1 && editing == null) {
                Field("Type") {
                    Row(horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                        for (t in listOf("needs", "wants", "savings")) {
                            Choice(t.replaceFirstChar { it.uppercase() }, type == t, Modifier.weight(1f)) { type = t }
                        }
                    }
                }
            }
            if (request.level == 3) {
                Field("Budget (optional)") {
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).border(1.dp, scheme.outline.copy(alpha = 0.4f), RoundedCornerShape(8.dp))) {
                        for ((key, label) in listOf("cycle" to "Whole cycle", "daily" to "Per day")) {
                            val on = form.budgetType == key
                            Box(
                                Modifier
                                    .weight(1f)
                                    .heightIn(min = KiraTheme.touchTarget)
                                    .background(if (on) scheme.primary else Color.Transparent)
                                    .clickable(role = Role.RadioButton) { form = form.copy(budgetType = key) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium,
                                    color = if (on) scheme.onPrimary else scheme.onSurfaceVariant)
                            }
                        }
                    }
                    Hint(
                        if (form.budgetType == "cycle") "One amount for the whole cycle, like RM400 for groceries."
                        else "An amount for each day you pick, like RM15 for lunch on workdays.",
                    )
                }
                Field(if (form.budgetType == "cycle") "Amount (RM)" else "Amount / day (RM)") {
                    OutlinedTextField(
                        value = form.budget,
                        onValueChange = { form = form.copy(budget = it) },
                        placeholder = { Text("0.00") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (form.budgetType == "daily") {
                    WeekdayPicker(form.budgetWeekdays, form.budget.trim().toDoubleOrNull() ?: 0.0, cycle) {
                        form = form.copy(budgetWeekdays = it)
                    }
                }
                Field("Due day (optional)") {
                    OutlinedTextField(
                        value = form.dueDay,
                        onValueChange = { form = form.copy(dueDay = it) },
                        placeholder = { Text("e.g. 15") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Hint(
                        "For bills that come round every month, like a loan or a utility. KiraPoket works out whether it has been paid from what you spend in this category" +
                            if (form.budget.isNotBlank() && form.budgetType == "cycle") ", counting it settled once the budget amount is reached."
                            else ". Set a budget too and it can tell part paid from paid.",
                    )
                }
                Field("Note (optional)") {
                    OutlinedTextField(
                        value = form.note,
                        onValueChange = { form = form.copy(note = it) },
                        placeholder = { Text("Add a note...") },
                        minLines = 3,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                Field("Links (optional)") {
                    form.links.forEachIndexed { i, link ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = link,
                                onValueChange = { v -> form = form.copy(links = form.links.toMutableList().also { it[i] = v }) },
                                placeholder = { Text("https://...") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                                modifier = Modifier.weight(1f),
                            )
                            IconButton(onClick = { form = form.copy(links = form.links.filterIndexed { j, _ -> j != i }) }) {
                                Icon(painterResource(R.drawable.ic_trash), "Remove link", tint = scheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                    OutlinedButton(
                        onClick = { form = form.copy(links = form.links + "") },
                        modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
                    ) {
                        Icon(painterResource(R.drawable.ic_plus), null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(space.sm))
                        Text("Add link")
                    }
                }
            }
            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = KiraTheme.colors.danger) }
            Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
                Button(
                    enabled = !saving,
                    onClick = {
                        val problem = validateCategoryForm(form)
                        if (problem != null) {
                            error = problem
                            return@Button
                        }
                        error = null
                        saving = true
                        scope.launch {
                            try {
                                onSave(form, request.level, type)
                            } catch (e: Exception) {
                                error = SAVE_FAILED
                            } finally {
                                saving = false
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
                ) { Text(if (saving) "Saving..." else if (editing != null) "Save" else "Add") }
                OutlinedButton(
                    onClick = onDismiss,
                    enabled = !saving,
                    modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
                ) { Text("Cancel") }
            }
        }
    }
}

/** A typed amount shown back as the website shows it: 400, not 400.0. */
private fun plain(n: Double): String = if (n % 1.0 == 0.0) n.toLong().toString() else n.toString()

@Composable
internal fun Field(label: String, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.sm)) {
        Text(label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
        content()
    }
}

@Composable
internal fun Hint(text: String) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
internal fun Choice(label: String, on: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val scheme = MaterialTheme.colorScheme
    Box(
        modifier
            .heightIn(min = KiraTheme.touchTarget)
            .clip(RoundedCornerShape(8.dp))
            .background(if (on) scheme.primary else Color.Transparent)
            .border(1.dp, if (on) scheme.primary else scheme.outline.copy(alpha = 0.4f), RoundedCornerShape(8.dp))
            .clickable(role = Role.RadioButton, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium,
            color = if (on) scheme.onPrimary else scheme.onSurfaceVariant)
    }
}

private val DAYS = listOf(1 to "Mon", 2 to "Tue", 3 to "Wed", 4 to "Thu", 5 to "Fri", 6 to "Sat", 0 to "Sun")
private val PRESETS = listOf("Every day" to listOf(0, 1, 2, 3, 4, 5, 6), "Weekdays" to listOf(1, 2, 3, 4, 5), "Weekends" to listOf(0, 6))

/** The website's WeekdayPicker: presets, the seven days, and this cycle's count and total. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WeekdayPicker(value: List<Int>, amount: Double, cycle: CycleRange, onChange: (List<Int>) -> Unit) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(space.md)) {
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Which days?", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
            Row(horizontalArrangement = Arrangement.spacedBy(space.md)) {
                for ((label, days) in PRESETS) {
                    val same = value.size == days.size && days.all { it in value }
                    Text(
                        label,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (same) scheme.onSurface else scheme.onSurfaceVariant,
                        modifier = Modifier.clickable(role = Role.Button) { onChange(days) }.padding(vertical = space.xs),
                    )
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(space.xs)) {
            for ((d, short) in DAYS) {
                Choice(short, d in value, Modifier.weight(1f)) {
                    onChange(if (d in value) value - d else (value + d).sorted())
                }
            }
        }
        if (value.isEmpty()) {
            Text("Pick at least one day.", style = MaterialTheme.typography.bodySmall, color = KiraTheme.colors.danger)
        } else {
            val days = countWeekdays(value, cycle)
            Row(
                Modifier.fillMaxWidth().background(scheme.surfaceVariant, RoundedCornerShape(8.dp)).padding(horizontal = space.md, vertical = space.sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "$days ${if (days == 1) "day" else "days"} this cycle (${cycle.start.format(dayMonth)} – ${cycle.end.format(dayMonth)})",
                    style = MaterialTheme.typography.bodySmall,
                    color = scheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f),
                )
                if (amount > 0) Text(rm(amount * days), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
            }
        }
        Hint("Repeats every cycle. The number of days is counted again each time.")
    }
}

// ── Archive and delete ─────────────────────────────────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ArchiveDialog(target: Category, onConfirm: suspend () -> Unit, onDismiss: () -> Unit) {
    var saving by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val verb = if (target.archived) "Unarchive" else "Archive"
    ConfirmFrame(onDismiss = { if (!saving) onDismiss() }) {
        Title("$verb ${target.name}?")
        if (target.archived) {
            Body("It comes back in the picker and the budget list, and any budget on it starts counting again.")
        } else {
            Body("It drops out of the picker and the budget list, any budget on it stops counting, and it stops falling due." +
                if (target.level == 2) " Everything inside it goes too." else "")
            Small("Past transactions keep their category, so your reports and history are unchanged. You can bring it back at any time.")
        }
        if (failed) Small("Couldn't update the category. Nothing was changed. Check your connection and try again.", danger = true)
        Buttons(
            action = if (saving) "Saving…" else verb,
            enabled = !saving,
            onAction = {
                saving = true; failed = false
                scope.launch {
                    try { onConfirm() } catch (e: Exception) { failed = true } finally { saving = false }
                }
            },
            cancel = "Cancel",
            onCancel = onDismiss,
            cancelEnabled = !saving,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DeleteCategoryDialog(
    target: Category,
    categories: List<Category>,
    countLinked: suspend () -> Int,
    onViewLinked: () -> Unit,
    onConfirm: suspend () -> Unit,
    onDismiss: () -> Unit,
) {
    // An item's transactions are counted on the server, all time; nothing
    // is offered until the answer is in.
    var linked by remember { mutableStateOf<Int?>(if (target.level == 3) null else 0) }
    var countFailed by remember { mutableStateOf(false) }
    LaunchedEffect(target.id) {
        if (target.level == 3) {
            try { linked = countLinked() } catch (e: Exception) { countFailed = true }
        }
    }
    var deleting by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val pending = linked == null && !countFailed
    val reason = when {
        countFailed -> "Couldn't check this item's transactions. Check your connection and try again."
        pending -> null
        else -> deleteBlockReason(target, categories, linked ?: 0)
    }
    val what = if (target.level == 3) "item" else "subcategory"
    ConfirmFrame(onDismiss = { if (!deleting) onDismiss() }) {
        Title(if (reason != null) "Can't delete this $what" else "Delete this $what?")
        when {
            reason != null -> {
                Text(reason, style = MaterialTheme.typography.bodyMedium, color = KiraTheme.colors.danger)
                if (target.level == 3 && !countFailed) {
                    OutlinedButton(onClick = onViewLinked, modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget)) {
                        Text("View linked transactions")
                    }
                }
            }
            pending -> Text(
                buildAnnotatedString {
                    append("Checking whether any transactions use ")
                    withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(target.name) }
                    append("…")
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            else -> {
                Text(
                    buildAnnotatedString {
                        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(target.name) }
                        append(" and any budget set on it will be deleted for good. You can't undo this.")
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Body("Your transactions and account balances stay as they are.", muted = true)
            }
        }
        if (failed) Small("Couldn't delete the category. Nothing was deleted. Check your connection and try again.", danger = true)
        if (reason != null) {
            OutlinedButton(onClick = onDismiss, modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget)) { Text("OK") }
        } else {
            Buttons(
                action = when { pending -> "Checking…"; deleting -> "Deleting..."; else -> "Delete" },
                enabled = !pending && !deleting,
                destructive = true,
                onAction = {
                    deleting = true; failed = false
                    scope.launch {
                        try { onConfirm() } catch (e: Exception) { failed = true } finally { deleting = false }
                    }
                },
                cancel = "Cancel",
                onCancel = onDismiss,
                cancelEnabled = !deleting,
            )
        }
    }
}

/** `docs/ui-patterns.md`, Confirm dialogs: frosted, the action on top, Cancel under it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ConfirmFrame(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    BasicAlertDialog(onDismissRequest = onDismiss) {
        FrostBehind()
        Surface(shape = AlertDialogDefaults.shape, color = frostedContainer(), tonalElevation = AlertDialogDefaults.TonalElevation) {
            Column(Modifier.padding(KiraTheme.spacing.xl), verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.md)) { content() }
        }
    }
}

@Composable
internal fun Title(text: String) = Text(text, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)

@Composable
internal fun Body(text: String, muted: Boolean = false) = Text(
    text,
    style = MaterialTheme.typography.bodyMedium,
    color = if (muted) MaterialTheme.colorScheme.onSurfaceVariant else Color.Unspecified,
)

@Composable
internal fun Small(text: String, danger: Boolean = false) = Text(
    text,
    style = MaterialTheme.typography.bodySmall,
    color = if (danger) KiraTheme.colors.danger else MaterialTheme.colorScheme.onSurfaceVariant,
)

@Composable
internal fun Buttons(
    action: String,
    enabled: Boolean,
    onAction: () -> Unit,
    cancel: String,
    onCancel: () -> Unit,
    destructive: Boolean = false,
    /** False while the write runs: closing then would skip the reload after it lands. */
    cancelEnabled: Boolean = true,
) {
    Column(Modifier.padding(top = KiraTheme.spacing.sm), verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.sm)) {
        Button(
            onClick = onAction,
            enabled = enabled,
            modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
            colors = if (destructive) {
                ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error, contentColor = Color.White)
            } else {
                ButtonDefaults.buttonColors()
            },
        ) { Text(action) }
        OutlinedButton(
            onClick = onCancel,
            enabled = cancelEnabled,
            modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
        ) { Text(cancel) }
    }
}
