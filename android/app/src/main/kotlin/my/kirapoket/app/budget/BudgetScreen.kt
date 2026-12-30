package my.kirapoket.app.budget

import my.kirapoket.app.ui.rowPress
import my.kirapoket.app.ui.PillSegmented
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.format.DateTimeFormatter
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.ui.BackLink
import my.kirapoket.app.ui.PageTitle
import my.kirapoket.app.data.CycleData
import my.kirapoket.app.data.KiraData
import my.kirapoket.app.categories.CategoryOverlays
import my.kirapoket.app.categories.rememberCategoryOverlays
import my.kirapoket.core.ForecastItem
import my.kirapoket.core.withIds
import my.kirapoket.app.ui.KiraCard
import my.kirapoket.app.ui.KiraCardTitle
import my.kirapoket.core.BudgetGroup
import my.kirapoket.core.BudgetLine
import my.kirapoket.core.BudgetRoot
import my.kirapoket.core.BudgetState
import my.kirapoket.core.CycleRange
import my.kirapoket.core.IncomeMode
import my.kirapoket.core.budgetHeadline
import my.kirapoket.core.budgetItems
import my.kirapoket.core.budgetPlan
import my.kirapoket.core.budgetTree
import my.kirapoket.core.defaultIncomeMode
import my.kirapoket.core.formatRinggit
import my.kirapoket.core.largestRoot
import my.kirapoket.core.leftToBudget
import my.kirapoket.core.spendMeterView

/**
 * Budget, answering "which category is running out?" (DESIGN.md), as the
 * web's Budget page reads: the answer card, the Summary, then Budgets by
 * category. An item row opens the sheet Categories opens, and the Expected
 * tab edits the expected income lines. Opened from Home's Budget card.
 *
 * Reads nothing: the cycle Home already loaded. Every sum is `:core`'s
 * (`BudgetPage.kt`, `BudgetHeadline.kt`), held to `fixtures/money.json`.
 */

private val shortDay = DateTimeFormatter.ofPattern("d MMM")
private val longDay = DateTimeFormatter.ofPattern("d MMM yyyy")

@Composable
fun BudgetScreen(
    uid: String,
    data: CycleData,
    cycle: CycleRange,
    repository: KiraData,
    /** A category write finished: say [message] and read the data again. */
    onSaved: (message: String) -> Unit,
    /** The expected income list reached the server, or is queued on this phone. */
    onForecastSaved: (List<ForecastItem>) -> Unit,
    onNotice: (message: String) -> Unit,
    /** An item's Transactions, all time. */
    onOpenTransactions: (categoryId: String) -> Unit,
    /** The no-budgets card's way to Categories. */
    onOpenCategories: () -> Unit,
    listState: LazyListState,
    contentPadding: PaddingValues,
    /** The "‹ Home" link above the title. */
    back: BackLink,
    modifier: Modifier = Modifier,
) {
    val space = KiraTheme.spacing
    val layout = LocalLayoutDirection.current
    // A line from an older client has no id; it gets one here and keeps it on
    // the next save.
    val newId = remember { idSource() }
    val forecast = remember(data.profile.forecastIncome) { withIds(data.profile.forecastIncome, newId) }
    val overlays = rememberCategoryOverlays()
    val editor = rememberForecastEditor()
    val plan = remember(data, cycle) {
        budgetPlan(data.categories, data.activeCategories, data.transactions, cycle, forecast.map { it.amount })
    }
    val tree = remember(data, cycle) { budgetTree(data.categories, data.activeCategories, data.transactions, cycle) }
    val headline = remember(data, cycle) { budgetHeadline(budgetItems(data.activeCategories, data.transactions, cycle)) }
    var modeChoice by rememberSaveable { mutableStateOf<String?>(null) }
    val mode = modeChoice?.let { w -> IncomeMode.entries.first { it.wire == w } }
        ?: defaultIncomeMode(plan, forecast.size)
    val hasBudgets = plan.totalBudgeted > 0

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
        item(key = "title") { PageTitle("Budget", back = back) }
        item(key = "dates") {
            Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
                Text(
                    "${cycle.start.format(shortDay)} – ${cycle.end.format(longDay)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                // Only until the first budget exists, after that it's noise.
                if (!hasBudgets) {
                    Text(
                        "Decide how much of this cycle's income goes to each category, then see how your spending keeps up.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
        headline?.let { h -> item(key = "answer") { AnswerCard(h.state, h.lead, h.rest) } }
        item(key = "summary") {
            SummaryCard(
                mode = mode,
                onMode = { modeChoice = it.wire },
                plan = plan,
                expected = {
                    ExpectedIncome(
                        forecast,
                        editor,
                        onReorder = { ids ->
                            editor.reorder(repository, uid, forecast, ids, onForecastSaved, onNotice) { modeChoice = IncomeMode.FORECAST.wire }
                        },
                    )
                },
            )
        }
        item(key = "tree") {
            TreeCard(tree, hasBudgets, onOpenCategories) { id -> overlays.detail = data.categories.firstOrNull { it.id == id } }
        }
    }

    CategoryOverlays(overlays, uid, data, cycle, repository, onSaved, onOpenTransactions)
    ForecastOverlays(editor, repository, uid, forecast, newId, onForecastSaved, onNotice) {
        // Stay on the tab being edited: with the last line gone the default
        // would otherwise jump to Received.
        modeChoice = IncomeMode.FORECAST.wire
    }
}

@Composable
private fun AnswerCard(
    state: BudgetState,
    lead: my.kirapoket.core.BudgetItem,
    rest: List<my.kirapoket.core.BudgetItem>,
) {
    val space = KiraTheme.spacing
    val colors = KiraTheme.colors
    val scheme = MaterialTheme.colorScheme
    val over = state == BudgetState.OVER
    KiraCard(contentPadding = PaddingValues(space.xl)) {
        Column(verticalArrangement = Arrangement.spacedBy(space.xs)) {
            Caption(
                when (state) {
                    BudgetState.OVER -> "OVER BUDGET"
                    BudgetState.LOW -> "RUNNING LOW"
                    BudgetState.OK -> "ON TRACK"
                },
            )
            Text(
                text = formatRinggit(kotlin.math.abs(lead.budget - lead.spent)),
                style = MaterialTheme.typography.displayMedium.copy(lineHeight = MaterialTheme.typography.displayMedium.fontSize),
                fontWeight = FontWeight.Bold,
                color = if (over) colors.danger else scheme.onSurface,
            )
            Text(
                if (over) "over the ${formatRinggit(lead.budget)} budget for ${lead.name}"
                else "left of ${formatRinggit(lead.budget)} for ${lead.name}",
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = space.xs),
            )
            Meter(
                spent = lead.spent,
                total = lead.budget,
                color = when (state) {
                    BudgetState.OVER -> colors.danger
                    BudgetState.LOW -> colors.warning
                    BudgetState.OK -> scheme.primary
                },
                modifier = Modifier.padding(top = space.md),
            )
            if (rest.isEmpty()) {
                Text(
                    when {
                        state == BudgetState.OK -> "Nothing is running low yet."
                        over -> "Everything else is within budget."
                        else -> "Everything else has room."
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = scheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = space.sm),
                )
            } else {
                // The others in the same state fold open under the lead, so
                // "2 more running low" names them instead of leaving a count.
                var restOpen by rememberSaveable { mutableStateOf(false) }
                val what = if (over) "over budget" else "running low"
                Row(
                    Modifier
                        .padding(top = space.xs)
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .rowPress(
                            role = Role.Button,
                            onClickLabel = if (restOpen) "Hide" else "Show",
                            onClick = { restOpen = !restOpen },
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(space.sm),
                ) {
                    Icon(
                        painterResource(R.drawable.ic_chevron_down),
                        null,
                        tint = scheme.onSurfaceVariant,
                        modifier = Modifier.size(14.dp).rotate(if (restOpen) 180f else 0f),
                    )
                    Text(
                        "${rest.size} more $what",
                        style = MaterialTheme.typography.bodyMedium,
                        color = scheme.onSurfaceVariant,
                    )
                }
                if (restOpen) {
                    Column {
                        rest.forEachIndexed { i, item ->
                            if (i > 0) HorizontalDivider(color = scheme.onSurfaceVariant.copy(alpha = 0.2f))
                            Row(
                                Modifier.fillMaxWidth().heightIn(min = 48.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(space.md),
                            ) {
                                Text(
                                    item.name,
                                    style = MaterialTheme.typography.bodyMedium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(
                                    "${formatRinggit(kotlin.math.abs(item.budget - item.spent))} ${if (over) "over" else "left"}",
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Medium,
                                    color = if (over) colors.danger else scheme.onSurface,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SummaryCard(
    mode: IncomeMode,
    onMode: (IncomeMode) -> Unit,
    plan: my.kirapoket.core.BudgetPlan,
    expected: @Composable () -> Unit,
) {
    val space = KiraTheme.spacing
    val colors = KiraTheme.colors
    val scheme = MaterialTheme.colorScheme
    val income = if (mode == IncomeMode.FORECAST) plan.forecastIncome else plan.actualIncome
    val left = leftToBudget(plan, income)
    val leftToSpend = income - plan.totalSpent
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    fun toggle(key: String) { open = if (open == key) null else key }

    KiraCard(dense = true) {
        KiraCardTitle("Summary") {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                Text("Income", style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant)
                // 32dp to look at, as iOS draws it.
                PillSegmented(
                    options = listOf(IncomeMode.ACTUAL to "Received", IncomeMode.FORECAST to "Expected"),
                    selected = mode,
                    onSelect = onMode,
                    modifier = Modifier.width(IntrinsicSize.Max),
                    height = 32.dp,
                    inset = space.xxs,
                    textStyle = MaterialTheme.typography.bodySmall,
                )
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(space.xl)) {
            // Income
            Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        if (mode == IncomeMode.ACTUAL) "Income received" else "Expected income",
                        style = MaterialTheme.typography.bodyMedium,
                        color = scheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f),
                    )
                    Text(formatRinggit(income), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                }
                if (mode == IncomeMode.ACTUAL && plan.actualIncome == 0.0) {
                    Note("No income logged this cycle yet. Log your salary when it comes in, or switch to Expected to plan ahead.")
                }
                if (mode == IncomeMode.FORECAST) expected()
            }
            // Your plan
            Section("YOUR PLAN") {
                ExplainRow(
                    label = "Set aside in budgets",
                    amount = formatRinggit(plan.totalBudgeted),
                    color = scheme.onSurfaceVariant,
                    info = "The total of every budget you've set for this cycle.",
                    open = open == "budgeted",
                    onToggle = { toggle("budgeted") },
                )
                if (plan.unbudgeted > 0) {
                    ExplainRow(
                        label = "Spent without a budget",
                        amount = "− ${formatRinggit(plan.unbudgeted)}",
                        color = colors.warningStrong,
                        info = "Spending on items that don't have a budget yet. It still comes out of your income, so give them a budget if it happens often.",
                        open = open == "unbudgeted",
                        onToggle = { toggle("unbudgeted") },
                    )
                }
                if (plan.overBudget > 0) {
                    ExplainRow(
                        label = "Spent over budget",
                        amount = "− ${formatRinggit(plan.overBudget)}",
                        color = colors.danger,
                        info = "How far spending went past its budgets. It comes out of your income on top of the budgets themselves.",
                        open = open == "over",
                        onToggle = { toggle("over") },
                    )
                }
                // Faint, as the web's dashed border-border/60: a pause, not a rule.
                HorizontalDivider(color = scheme.onSurfaceVariant.copy(alpha = 0.2f))
                ExplainRow(
                    label = "Left to budget",
                    amount = formatRinggit(left),
                    color = if (left < 0) colors.danger else colors.info,
                    strong = true,
                    info = "Your ${if (mode == IncomeMode.ACTUAL) "income received" else "expected income"}, minus everything above. It's money without a plan yet: give it a budget, or keep it as a buffer.",
                    open = open == "left",
                    onToggle = { toggle("left") },
                )
                if (left < 0) {
                    Text(
                        "Your budgets and spending add up to more than your ${if (mode == IncomeMode.ACTUAL) "income received" else "expected income"}.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.danger,
                    )
                }
            }
            // So far this cycle
            Section("SO FAR THIS CYCLE") {
                Row(Modifier.fillMaxWidth()) {
                    Text("Spent", style = MaterialTheme.typography.bodyMedium, color = scheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                    Text(formatRinggit(plan.totalSpent), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = colors.danger)
                }
                Row(Modifier.fillMaxWidth()) {
                    Text("Left to spend", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    Text(
                        formatRinggit(leftToSpend),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = if (leftToSpend < 0) colors.danger else colors.success,
                    )
                }
                if (income > 0) Meter(plan.totalSpent, income, if (leftToSpend < 0) colors.danger else colors.success)
            }
        }
    }
}

@Composable
private fun TreeCard(
    tree: List<BudgetRoot>,
    hasBudgets: Boolean,
    onOpenCategories: () -> Unit,
    onOpenItem: (String) -> Unit,
) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    val firstOpen = remember(tree) { largestRoot(tree) }
    var expanded by rememberSaveable { mutableStateOf<List<String>?>(null) }
    val openRoots = expanded ?: listOfNotNull(firstOpen)
    var openGroups by rememberSaveable { mutableStateOf(listOf<String>()) }

    KiraCard(dense = true) {
        KiraCardTitle("Budgets by category")
        if (!hasBudgets) {
            Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
                Text("No budgets yet. Setting one takes a minute:", style = MaterialTheme.typography.bodyMedium, color = scheme.onSurfaceVariant)
                for ((i, step) in listOf(
                    "Open Categories and pick an item, like Groceries under Food & Drinks.",
                    "Enter how much you plan to spend on it each cycle.",
                    "Come back here to see how much is spent and how much is left.",
                ).withIndex()) {
                    Text("${i + 1}. $step", style = MaterialTheme.typography.bodyMedium, color = scheme.onSurfaceVariant)
                }
                Button(
                    onClick = onOpenCategories,
                    // Set apart from the steps, as on iOS.
                    modifier = Modifier.fillMaxWidth().padding(top = space.sm).heightIn(min = KiraTheme.touchTarget),
                ) {
                    Icon(painterResource(R.drawable.ic_tag), null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(space.sm))
                    Text("Set your first budget")
                }
            }
            return@KiraCard
        }
        Column(verticalArrangement = Arrangement.spacedBy(space.xl)) {
            for (root in tree) {
                val isOpen = root.id in openRoots
                RootBlock(
                    root = root,
                    open = isOpen,
                    onToggle = { expanded = if (isOpen) openRoots - root.id else openRoots + root.id },
                    openGroups = openGroups,
                    onToggleGroup = { id -> openGroups = if (id in openGroups) openGroups - id else openGroups + id },
                    onOpenItem = onOpenItem,
                )
            }
        }
    }
}

@Composable
private fun RootBlock(
    root: BudgetRoot,
    open: Boolean,
    onToggle: () -> Unit,
    openGroups: List<String>,
    onToggleGroup: (String) -> Unit,
    onOpenItem: (String) -> Unit,
) {
    val space = KiraTheme.spacing
    val colors = KiraTheme.colors
    val scheme = MaterialTheme.colorScheme
    val color = rootColor(root.type)
    val over = root.budget > 0 && root.spent > root.budget
    Column(verticalArrangement = Arrangement.spacedBy(space.md)) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .rowPress(role = Role.Button, onClickLabel = if (open) "Collapse ${root.name}" else "Expand ${root.name}", onClick = onToggle),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(space.sm),
        ) {
            Icon(
                painterResource(R.drawable.ic_chevron_down),
                null,
                tint = scheme.onSurfaceVariant,
                modifier = Modifier.size(14.dp).rotate(if (open) 0f else -90f),
            )
            Box(Modifier.size(10.dp).clip(CircleShape).background(color))
            Text(root.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            Text(
                when {
                    root.budget == 0.0 -> "${formatRinggit(root.spent)} spent"
                    over -> "Over by ${formatRinggit(root.spent - root.budget)} · ${formatRinggit(root.budget)} budget"
                    else -> "${formatRinggit(root.budget - root.spent)} left of ${formatRinggit(root.budget)}"
                },
                style = MaterialTheme.typography.bodySmall,
                color = if (over) colors.danger else scheme.onSurfaceVariant,
            )
        }
        if (open) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .padding(start = space.xs)
                    .leftRule(color.copy(alpha = 0.4f))
                    .padding(start = space.lg),
                verticalArrangement = Arrangement.spacedBy(space.lg),
            ) {
                for (g in root.groups) GroupBlock(g, color, g.id in openGroups, onOpenItem) { onToggleGroup(g.id) }
            }
        }
    }
}

@Composable
private fun GroupBlock(g: BudgetGroup, color: Color, open: Boolean, onOpenItem: (String) -> Unit, onToggle: () -> Unit) {
    val space = KiraTheme.spacing
    val colors = KiraTheme.colors
    val scheme = MaterialTheme.colorScheme
    val over = g.budget > 0 && g.budgetedSpent > g.budget
    val remaining = g.budget - g.budgetedSpent
    val shown = if (open) g.items else g.items.filter { it.id !in g.usedUp }
    Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(g.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            Text(
                formatRinggit(g.spent) + if (g.budget > 0) " / ${formatRinggit(g.budget)}" else "",
                style = MaterialTheme.typography.bodySmall,
                color = if (over) colors.danger else scheme.onSurfaceVariant,
            )
        }
        if (g.budget > 0) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(space.sm)) {
                Bar(g.budgetedSpent / g.budget, if (over) colors.danger else color, Modifier.weight(1f))
                Text(
                    when {
                        over -> "${formatRinggit(kotlin.math.abs(remaining))} over"
                        remaining == 0.0 -> "Used up"
                        else -> "${formatRinggit(remaining)} left"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = if (over) colors.danger else scheme.onSurfaceVariant,
                )
            }
        }
        if (shown.isNotEmpty()) {
            Column(
                Modifier.fillMaxWidth().leftRule(scheme.outline.copy(alpha = 0.4f)).padding(start = space.md),
            ) {
                for (line in shown) ItemRow(line) { onOpenItem(line.id) }
            }
        }
        if (g.usedUp.isNotEmpty()) {
            Box(
                Modifier.heightIn(min = 48.dp).rowPress(role = Role.Button, onClick = onToggle),
                contentAlignment = Alignment.CenterStart,
            ) {
                Text(
                    if (open) "Hide" else "${g.usedUp.size} used up",
                    style = MaterialTheme.typography.bodySmall,
                    color = scheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun ItemRow(line: BudgetLine, onOpen: () -> Unit) {
    val colors = KiraTheme.colors
    val scheme = MaterialTheme.colorScheme
    val over = line.budget > 0 && line.spent > line.budget
    val none = line.budget == 0.0
    val remaining = line.budget - line.spent
    val tone = when {
        over -> colors.danger
        none -> colors.warningStrong
        else -> scheme.onSurfaceVariant
    }
    Row(
        Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget).rowPress(role = Role.Button, onClick = onOpen),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            line.name,
            style = MaterialTheme.typography.bodySmall,
            color = when {
                over -> colors.dangerStrong
                none -> colors.warningStrong
                else -> scheme.onSurfaceVariant
            },
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Text(
            formatRinggit(line.spent) + (if (none) "" else " / ${formatRinggit(line.budget)}") + " " + when {
                none -> "(no budget)"
                over -> "(${formatRinggit(kotlin.math.abs(remaining))} over)"
                remaining == 0.0 -> "(used up)"
                else -> "(${formatRinggit(remaining)} left)"
            },
            style = MaterialTheme.typography.bodySmall,
            color = tone,
        )
    }
}

@Composable
private fun ExplainRow(
    label: String,
    amount: String,
    color: Color,
    info: String,
    open: Boolean,
    onToggle: () -> Unit,
    strong: Boolean = false,
) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(space.xs)) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 40.dp)
                .rowPress(role = Role.Button, onClickLabel = if (open) "Hide explanation" else "What is this?", onClick = onToggle),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(space.xs)) {
                Text(
                    label,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = if (strong) FontWeight.SemiBold else FontWeight.Normal,
                    color = color,
                )
                // Says the row explains itself, as the web's info icon.
                Icon(painterResource(R.drawable.ic_info), null, tint = color, modifier = Modifier.size(14.dp))
            }
            Text(amount, style = MaterialTheme.typography.bodyMedium, fontWeight = if (strong) FontWeight.SemiBold else FontWeight.Medium, color = color)
        }
        if (open) {
            Text(
                info,
                style = MaterialTheme.typography.bodySmall,
                color = if (color == scheme.onSurfaceVariant || strong) scheme.onSurfaceVariant else color,
                modifier = Modifier.leftRule(color.copy(alpha = 0.4f), width = 2.dp).padding(start = space.md),
            )
        }
    }
}

@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    Column(
        Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.small)
            .background(scheme.surfaceVariant.copy(alpha = 0.5f))
            .padding(horizontal = space.md, vertical = space.md),
        verticalArrangement = Arrangement.spacedBy(space.sm),
    ) {
        Caption(title)
        content()
    }
}

@Composable
private fun Bar(fill: Double, color: Color, modifier: Modifier = Modifier) {
    val scheme = MaterialTheme.colorScheme
    Box(modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(scheme.surfaceVariant)) {
        Box(Modifier.fillMaxWidth(fill.coerceIn(0.0, 1.0).toFloat()).height(8.dp).clip(CircleShape).background(color))
    }
}

/** The web's SpendMeter: the bar, then "63% spent" and "37% left" under it, worded by `:core`. */
@Composable
private fun Meter(spent: Double, total: Double, color: Color, modifier: Modifier = Modifier) {
    val view = spendMeterView(spent, total, total - spent) ?: return
    val scheme = MaterialTheme.colorScheme
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.sm)) {
        Bar(view.fill / 100, color)
        Row(Modifier.fillMaxWidth()) {
            Text(view.spentLabel, style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant, modifier = Modifier.weight(1f))
            Text(
                view.leftLabel,
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.Medium,
                color = if (view.over) KiraTheme.colors.danger else scheme.onSurface,
            )
        }
    }
}

@Composable
private fun Note(text: String) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun Caption(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelMedium,
        letterSpacing = 0.6.sp,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
private fun rootColor(type: String?): Color {
    val colors = KiraTheme.colors
    return when (type) {
        "needs" -> colors.catNeeds
        "wants" -> colors.catWants
        "savings" -> colors.catSavings
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }
}

/** A thin rule down the left edge, as the web's `border-l`. */
private fun Modifier.leftRule(color: Color, width: androidx.compose.ui.unit.Dp = 1.dp): Modifier =
    this.then(
        Modifier.drawBehind {
            drawRect(color, size = androidx.compose.ui.geometry.Size(width.toPx(), size.height))
        },
    )
