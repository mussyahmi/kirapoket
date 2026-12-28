package my.kirapoket.app.categories

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.data.CycleData
import my.kirapoket.app.data.FirestoreRepository
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.app.ui.KiraCard
import my.kirapoket.core.Category
import my.kirapoket.core.CategoryForm
import my.kirapoket.core.CycleRange
import my.kirapoket.core.categoryActions
import my.kirapoket.core.categoryCreateFields
import my.kirapoket.core.categoryEditFields
import my.kirapoket.core.categorySubtotals
import my.kirapoket.core.effectiveCatBudget
import my.kirapoket.core.isOwnExpense
import my.kirapoket.core.ownShare
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.roundToInt

/**
 * The website's Categories page (`src/app/(app)/categories/page.tsx`), all of
 * it: the Needs / Wants / Savings tree with budget subtotals, an item's detail
 * sheet, add and edit, archive, delete with the website's refusals, and
 * reordering by the grip. What is allowed and what a save writes come from
 * `:core`'s CategoryRules, held to the same fixture as the website, so a
 * save here writes the document the website would.
 *
 * Writes go straight to Firestore; [onSaved] then reads Home's data again,
 * which is where this screen's categories come from.
 */
@Composable
fun CategoriesScreen(
    uid: String,
    data: CycleData,
    cycle: CycleRange,
    repository: FirestoreRepository,
    /** A write finished: say [message] and read the data again. */
    onSaved: (message: String) -> Unit,
    /** An item's Transactions, all time, as the website's `/transactions?category=`. */
    onOpenTransactions: (categoryId: String) -> Unit,
    modifier: Modifier = Modifier,
    listState: LazyListState = rememberLazyListState(),
    contentPadding: PaddingValues = PaddingValues(),
) {
    val space = KiraTheme.spacing
    val layout = LocalLayoutDirection.current
    val scope = rememberCoroutineScope()
    val categories = data.categories
    var showArchived by rememberSaveable { mutableStateOf(false) }
    // Roots open by default, groups closed, as on the website.
    val closedRoots = remember { mutableStateMapOf<String, Boolean>() }
    val openGroups = remember { mutableStateMapOf<String, Boolean>() }
    val subtotals = remember(categories, cycle) { categorySubtotals(categories, cycle) }
    // This cycle's own spending per item, for the detail sheet.
    val spentByItem = remember(data.transactions) {
        data.transactions.filter { isOwnExpense(it) && it.categoryId != null }
            .groupBy { it.categoryId!! }
            .mapValues { (_, txs) -> txs.sumOf { ownShare(it) } }
    }
    val roots = remember(categories) {
        val order = mapOf("needs" to 0, "wants" to 1, "savings" to 2)
        categories.filter { it.level == 1 }.sortedBy { order[it.type] ?: 9 }
    }
    fun childrenOf(parentId: String, level: Int) = categories
        .filter { it.level == level && it.parentId == parentId && (showArchived || !it.archived) }
        .sortedBy { it.sortOrder ?: 0 }

    var detail by remember { mutableStateOf<Category?>(null) }
    var form by remember { mutableStateOf<FormRequest?>(null) }
    var archiveTarget by remember { mutableStateOf<Category?>(null) }
    var deleteTarget by remember { mutableStateOf<Category?>(null) }

    fun report(outcome: SaveOutcome, saved: String) = onSaved(
        when (outcome) {
            is SaveOutcome.Saved -> saved
            is SaveOutcome.Queued -> "Saved on this phone. It will sync when you're back online."
        },
    )

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        state = listState,
        contentPadding = PaddingValues(
            start = space.lg + contentPadding.calculateStartPadding(layout),
            end = space.lg + contentPadding.calculateEndPadding(layout),
            top = space.xl + contentPadding.calculateTopPadding(),
            bottom = space.xl + contentPadding.calculateBottomPadding(),
        ),
        verticalArrangement = Arrangement.spacedBy(space.md),
    ) {
        if (roots.isEmpty()) {
            item { EmptyState { form = FormRequest(level = 1, parentId = null, type = "needs") } }
        }
        for (root in roots) {
            item(key = root.id) {
                val groups = childrenOf(root.id, 2)
                RootCard(
                    root = root,
                    subtotal = subtotals[root.id] ?: 0.0,
                    open = closedRoots[root.id] != true,
                    onToggle = { closedRoots[root.id] = closedRoots[root.id] != true },
                    onAdd = { form = FormRequest(level = 2, parentId = root.id, type = root.type) },
                ) {
                    val allArchived = groups.isEmpty() &&
                        categories.any { it.level == 2 && it.parentId == root.id && it.archived }
                    when {
                        allArchived -> EmptyLine("Everything here is archived.", "Show archived") { showArchived = true }
                        groups.isEmpty() -> EmptyLine("No subcategories.", "Add one") {
                            form = FormRequest(level = 2, parentId = root.id, type = root.type)
                        }
                    }
                    Reorderable(
                        items = groups,
                        onReorder = { ids -> scope.launch { runCatching { repository.reorderCategories(ids) }
                            .onSuccess { onSaved("") }
                            .onFailure { onSaved("Couldn't save the new order. Try again.") } } },
                    ) { group, grip ->
                        val items = childrenOf(group.id, 3)
                        GroupRow(
                            group = group,
                            color = rootColor(root.type),
                            subtotal = subtotals[group.id] ?: 0.0,
                            hasItems = items.isNotEmpty(),
                            open = openGroups[group.id] == true,
                            grip = grip,
                            onToggle = { openGroups[group.id] = openGroups[group.id] != true },
                            onAddItem = { form = FormRequest(level = 3, parentId = group.id, type = root.type) },
                            onRename = { form = FormRequest(level = 2, parentId = group.parentId, type = group.type, editing = group) },
                            onArchive = { archiveTarget = group },
                            onDelete = { deleteTarget = group },
                        )
                        if (openGroups[group.id] == true && items.isNotEmpty()) {
                            Column(
                                Modifier
                                    .padding(start = 32.dp)
                                    .leftRule(rootColor(root.type).copy(alpha = 0.4f), 2.dp)
                                    .padding(start = space.md),
                            ) {
                                Reorderable(
                                    items = items,
                                    onReorder = { ids -> scope.launch { runCatching { repository.reorderCategories(ids) }
                                        .onSuccess { onSaved("") }
                                        .onFailure { onSaved("Couldn't save the new order. Try again.") } } },
                                ) { item, itemGrip ->
                                    ItemRow(item, cycle, itemGrip) { detail = item }
                                }
                            }
                        }
                    }
                }
            }
        }
        // Last, the least-used control, and only once something is archived.
        if (categories.any { it.archived }) {
            item(key = "archived") {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = KiraTheme.touchTarget)
                        .clickable(role = Role.Switch) { showArchived = !showArchived },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(painterResource(R.drawable.ic_archive), null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(space.sm))
                    Text(
                        if (showArchived) "Hide archived" else "Show archived",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }

    detail?.let { item ->
        val byId = categories.associateBy { it.id }
        val rootType = item.type ?: item.parentId?.let { byId[it] }?.parentId?.let { byId[it] }?.type
        ItemSheet(
            item = item,
            color = rootColor(rootType),
            cycle = cycle,
            spent = spentByItem[item.id] ?: 0.0,
            onTransactions = { detail = null; onOpenTransactions(item.id) },
            onEdit = { detail = null; form = FormRequest(level = 3, parentId = item.parentId, type = item.type, editing = item) },
            onArchive = { detail = null; archiveTarget = item },
            onDelete = { detail = null; deleteTarget = item },
            onDismiss = { detail = null },
        )
    }

    form?.let { req ->
        CategoryFormSheet(
            request = req,
            cycle = cycle,
            onDismiss = { form = null },
            onSave = { typed, level, type ->
                val editing = req.editing
                if (editing != null) {
                    report(repository.updateCategory(editing.id, categoryEditFields(typed, cycle)), "Category updated.")
                } else {
                    report(repository.addCategory(uid, categoryCreateFields(typed, level, req.parentId, type, cycle)), "Category created.")
                }
                form = null
            },
        )
    }

    archiveTarget?.let { target ->
        ArchiveDialog(
            target = target,
            onConfirm = {
                report(repository.setCategoryArchived(uid, target.id, target.name, !target.archived),
                    if (target.archived) "Unarchived ${target.name}." else "Archived ${target.name}.")
                archiveTarget = null
            },
            onDismiss = { archiveTarget = null },
        )
    }

    deleteTarget?.let { target ->
        DeleteCategoryDialog(
            target = target,
            categories = categories,
            countLinked = { repository.countCategoryTransactions(uid, target.id) },
            onViewLinked = { deleteTarget = null; onOpenTransactions(target.id) },
            onConfirm = {
                report(repository.deleteCategory(target.id), "Category deleted.")
                deleteTarget = null
            },
            onDismiss = { deleteTarget = null },
        )
    }
}

/** What the add/edit sheet is for: where the category goes, or which one it edits. */
data class FormRequest(
    val level: Int,
    val parentId: String?,
    val type: String?,
    val editing: Category? = null,
)

// ── The tree ───────────────────────────────────────────────────────────────

@Composable
private fun RootCard(
    root: Category,
    subtotal: Double,
    open: Boolean,
    onToggle: () -> Unit,
    onAdd: () -> Unit,
    content: @Composable () -> Unit,
) {
    val space = KiraTheme.spacing
    val color = rootColor(root.type)
    KiraCard(contentPadding = PaddingValues(0.dp)) {
        Column {
            Row(
                Modifier.fillMaxWidth().padding(start = space.lg, end = space.xs).heightIn(min = 52.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    Modifier
                        .weight(1f)
                        .heightIn(min = KiraTheme.touchTarget)
                        .clickable(role = Role.Button, onClickLabel = if (open) "Collapse ${root.name}" else "Expand ${root.name}", onClick = onToggle),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(space.sm),
                ) {
                    Icon(
                        painterResource(R.drawable.ic_chevron_down), null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(16.dp).rotate(if (open) 0f else -90f),
                    )
                    // The website's pill: the root's name in caps on its tint.
                    Text(
                        root.name.uppercase(),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = color,
                        modifier = Modifier
                            .background(color.copy(alpha = 0.14f), RoundedCornerShape(50))
                            .padding(horizontal = space.sm, vertical = 2.dp),
                    )
                    if (subtotal > 0) {
                        Text("· ${rm(subtotal)}", style = MaterialTheme.typography.bodySmall, fontStyle = FontStyle.Italic, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                IconButton(onClick = onAdd) {
                    Icon(painterResource(R.drawable.ic_plus), "Add subcategory to ${root.name}", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
                }
            }
            if (open) {
                HorizontalDivider(color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f))
                Column(Modifier.padding(horizontal = space.xs, vertical = space.xs)) { content() }
            }
        }
    }
}

@Composable
private fun GroupRow(
    group: Category,
    color: Color,
    subtotal: Double,
    hasItems: Boolean,
    open: Boolean,
    grip: Modifier,
    onToggle: () -> Unit,
    onAddItem: () -> Unit,
    onRename: () -> Unit,
    onArchive: () -> Unit,
    onDelete: () -> Unit,
) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    val actions = categoryActions(group)
    var menu by remember { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget).alpha(if (group.archived) 0.6f else 1f),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Grip(grip, 16)
        Row(
            Modifier.weight(1f).heightIn(min = KiraTheme.touchTarget).clickable(role = Role.Button, onClick = onToggle),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(space.sm),
        ) {
            Box(Modifier.size(6.dp).clip(CircleShape).background(color))
            if (hasItems) {
                Icon(painterResource(R.drawable.ic_chevron_down), null, tint = scheme.onSurfaceVariant,
                    modifier = Modifier.size(14.dp).rotate(if (open) 0f else -90f))
            } else {
                Spacer(Modifier.width(14.dp))
            }
            Text(group.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium,
                maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            if (group.archived) ArchivedTag()
            if (subtotal > 0) {
                Text("· ${rm(subtotal)}", style = MaterialTheme.typography.bodySmall, fontStyle = FontStyle.Italic, color = scheme.onSurfaceVariant, maxLines = 1)
            }
        }
        if (actions.addItem || actions.rename) {
            Box {
                IconButton(onClick = { menu = true }) {
                    Icon(painterResource(R.drawable.ic_more_horizontal), "More for ${group.name}", tint = scheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
                }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    if (actions.addItem) MenuItem("Add item", R.drawable.ic_plus) { menu = false; onAddItem() }
                    if (actions.rename) MenuItem("Rename", R.drawable.ic_pencil) { menu = false; onRename() }
                    if (actions.archive) {
                        MenuItem(if (group.archived) "Unarchive" else "Archive",
                            if (group.archived) R.drawable.ic_archive_restore else R.drawable.ic_archive) { menu = false; onArchive() }
                    }
                    if (actions.delete) {
                        HorizontalDivider()
                        MenuItem("Delete", R.drawable.ic_trash, danger = true) { menu = false; onDelete() }
                    }
                }
            }
        }
    }
}

@Composable
private fun MenuItem(label: String, icon: Int, danger: Boolean = false, onClick: () -> Unit) {
    val tint = if (danger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
    DropdownMenuItem(
        text = { Text(label, color = tint) },
        leadingIcon = { Icon(painterResource(icon), null, tint = tint, modifier = Modifier.size(16.dp)) },
        onClick = onClick,
    )
}

@Composable
private fun ItemRow(item: Category, cycle: CycleRange, grip: Modifier, onOpen: () -> Unit) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget).alpha(if (item.archived) 0.6f else 1f),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Grip(grip, 14)
        Row(
            Modifier.weight(1f).heightIn(min = KiraTheme.touchTarget).clickable(role = Role.Button, onClick = onOpen),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(space.sm),
        ) {
            Text(item.name, style = MaterialTheme.typography.bodyMedium, color = scheme.onSurfaceVariant,
                maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            if (item.archived) ArchivedTag()
            if (item.budget != null) {
                Text("· ${rm(effectiveCatBudget(item, cycle))}", style = MaterialTheme.typography.bodySmall, color = scheme.onSurfaceVariant, maxLines = 1)
            }
        }
    }
}

@Composable
private fun ArchivedTag() {
    Text("ARCHIVED", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Medium, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun Grip(modifier: Modifier, size: Int) {
    Box(modifier.size(width = 28.dp, height = KiraTheme.touchTarget), contentAlignment = Alignment.Center) {
        Icon(painterResource(R.drawable.ic_grip_vertical), "Drag to reorder",
            tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f), modifier = Modifier.size(size.dp))
    }
}

@Composable
private fun EmptyLine(text: String, action: String, onAction: () -> Unit) {
    Row(Modifier.padding(horizontal = KiraTheme.spacing.md, vertical = KiraTheme.spacing.sm), verticalAlignment = Alignment.CenterVertically) {
        Text("$text ", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(
            "$action.",
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.clickable(role = Role.Button, onClick = onAction),
        )
    }
}

@Composable
private fun EmptyState(onAdd: () -> Unit) {
    val space = KiraTheme.spacing
    Column(
        Modifier.fillMaxWidth().padding(vertical = space.xxxl),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(space.lg),
    ) {
        Box(
            Modifier.size(64.dp).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.1f), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(R.drawable.ic_tag), null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(28.dp))
        }
        Text("No categories yet", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
        Text(
            "Categories sort your spending into Needs, Wants, and Savings, and are where budgets are set.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(horizontal = space.xl),
        )
        Button(onClick = onAdd, modifier = Modifier.heightIn(min = KiraTheme.touchTarget)) {
            Icon(painterResource(R.drawable.ic_plus), null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(space.sm))
            Text("Add categories")
        }
    }
}

/**
 * Siblings that can be put in a new order by dragging their grip, as the
 * website's grip handles do. The list shuffles under the finger; the order
 * is saved once, on release, as `sortOrder` 0..n.
 */
@Composable
private fun Reorderable(
    items: List<Category>,
    onReorder: (List<String>) -> Unit,
    row: @Composable (Category, Modifier) -> Unit,
) {
    // One state for the whole life of the list, synced from [items] between
    // drags. Keyed on items, a save's reload made a new state while the
    // running gesture kept writing the old one: the next drag moved nothing
    // on screen and could save a stale order.
    var order by remember { mutableStateOf(items) }
    var dragging by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(items) { if (dragging == null) order = items }
    var offset by remember { mutableFloatStateOf(0f) }
    val heights = remember { mutableStateMapOf<String, Int>() }
    // The gesture outlives the swaps it causes, so it reads these afresh
    // rather than restarting (a restart cancels it without onDragCancel and
    // leaves the row stuck mid-drag).
    val current by rememberUpdatedState(items)
    val save by rememberUpdatedState(onReorder)
    Column {
        for (c in order) key(c.id) {
            val isDragging = dragging == c.id
            val grip = Modifier.pointerInput(c.id) {
                detectDragGestures(
                    onDragStart = { dragging = c.id; offset = 0f },
                    onDragEnd = {
                        dragging = null; offset = 0f
                        if (order.map { it.id } != current.map { it.id }) save(order.map { it.id })
                    },
                    onDragCancel = { dragging = null; offset = 0f; order = current },
                    onDrag = { change, amount ->
                        change.consume()
                        offset += amount.y
                        val i = order.indexOfFirst { it.id == c.id }
                        val down = order.getOrNull(i + 1)
                        val up = order.getOrNull(i - 1)
                        if (down != null && offset > (heights[down.id] ?: 0) / 2f) {
                            offset -= heights[down.id] ?: 0
                            order = order.toMutableList().also { it.add(i + 1, it.removeAt(i)) }
                        } else if (up != null && offset < -(heights[up.id] ?: 0) / 2f) {
                            offset += heights[up.id] ?: 0
                            order = order.toMutableList().also { it.add(i - 1, it.removeAt(i)) }
                        }
                    },
                )
            }
            Column(
                Modifier
                    .onSizeChanged { heights[c.id] = it.height }
                    .offset { IntOffset(0, if (isDragging) offset.roundToInt() else 0) }
                    .alpha(if (isDragging) 0.6f else 1f),
            ) { row(c, grip) }
        }
    }
}

// ── Helpers ────────────────────────────────────────────────────────────────

private val ringgit: NumberFormat = NumberFormat.getNumberInstance(Locale.forLanguageTag("ms-MY")).apply {
    minimumFractionDigits = 2
    maximumFractionDigits = 2
}

/** "RM 1,500.00", the website's `· RM` subtotal format. */
internal fun rm(n: Double): String = "RM ${ringgit.format(n)}"

@Composable
internal fun rootColor(type: String?): Color {
    val colors = KiraTheme.colors
    return when (type) {
        "needs" -> colors.catNeeds
        "wants" -> colors.catWants
        "savings" -> colors.catSavings
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }
}

private fun Modifier.leftRule(color: Color, width: androidx.compose.ui.unit.Dp): Modifier =
    this.then(Modifier.drawBehind { drawRect(color, size = Size(width.toPx(), size.height)) })
