package my.kirapoket.app.categories

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import my.kirapoket.app.data.CategoryStore
import my.kirapoket.app.data.CycleData
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.core.Category
import my.kirapoket.core.CycleRange
import my.kirapoket.core.categoryCreateFields
import my.kirapoket.core.categoryEditFields
import my.kirapoket.core.isOwnExpense
import my.kirapoket.core.ownShare

/** What is open over a page of categories: Categories and Budget share these. */
@Stable
internal class CategoryOverlayState {
    var detail by mutableStateOf<Category?>(null)
    var form by mutableStateOf<FormRequest?>(null)
    var archiveTarget by mutableStateOf<Category?>(null)
    var deleteTarget by mutableStateOf<Category?>(null)
}

@Composable
internal fun rememberCategoryOverlays() = remember { CategoryOverlayState() }

/** The item sheet, the add/edit form and the two confirms, with their writes. */
@Composable
internal fun CategoryOverlays(
    state: CategoryOverlayState,
    uid: String,
    data: CycleData,
    cycle: CycleRange,
    repository: CategoryStore,
    /** A write finished: say [message] and read the data again. */
    onSaved: (message: String) -> Unit,
    onOpenTransactions: (categoryId: String) -> Unit,
) {
    val categories = data.categories
    fun report(outcome: SaveOutcome, saved: String) = onSaved(
        when (outcome) {
            is SaveOutcome.Saved -> saved
            is SaveOutcome.Queued -> "Saved on this phone. It will sync when you're back online."
        },
    )

    state.detail?.let { item ->
        val byId = categories.associateBy { it.id }
        val rootType = item.type ?: item.parentId?.let { byId[it] }?.parentId?.let { byId[it] }?.type
        // This cycle's own spending on the item.
        val spent = data.transactions.filter { isOwnExpense(it) && it.categoryId == item.id }.sumOf { ownShare(it) }
        ItemSheet(
            item = item,
            color = rootColor(rootType),
            cycle = cycle,
            spent = spent,
            onTransactions = { state.detail = null; onOpenTransactions(item.id) },
            onEdit = {
                state.detail = null
                state.form = FormRequest(level = 3, parentId = item.parentId, type = item.type, editing = item)
            },
            onArchive = { state.detail = null; state.archiveTarget = item },
            onDelete = { state.detail = null; state.deleteTarget = item },
            onDismiss = { state.detail = null },
        )
    }

    state.form?.let { req ->
        CategoryFormSheet(
            request = req,
            cycle = cycle,
            onDismiss = { state.form = null },
            onSave = { typed, level, type ->
                val editing = req.editing
                if (editing != null) {
                    report(repository.updateCategory(editing.id, categoryEditFields(typed, cycle)), "Category updated.")
                } else {
                    report(repository.addCategory(uid, categoryCreateFields(typed, level, req.parentId, type, cycle)), "Category created.")
                }
                state.form = null
            },
        )
    }

    state.archiveTarget?.let { target ->
        ArchiveDialog(
            target = target,
            onConfirm = {
                report(repository.setCategoryArchived(uid, target.id, target.name, !target.archived),
                    if (target.archived) "Unarchived ${target.name}." else "Archived ${target.name}.")
                state.archiveTarget = null
            },
            onDismiss = { state.archiveTarget = null },
        )
    }

    state.deleteTarget?.let { target ->
        DeleteCategoryDialog(
            target = target,
            categories = categories,
            countLinked = { repository.countCategoryTransactions(uid, target.id) },
            onViewLinked = { state.deleteTarget = null; onOpenTransactions(target.id) },
            onConfirm = {
                report(repository.deleteCategory(target.id), "Category deleted.")
                state.deleteTarget = null
            },
            onDismiss = { state.deleteTarget = null },
        )
    }
}
