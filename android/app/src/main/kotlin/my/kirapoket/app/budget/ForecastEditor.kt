package my.kirapoket.app.budget

import android.util.Log
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import my.kirapoket.R
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.categories.Grip
import my.kirapoket.app.data.ProfileStore
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.app.ui.Reorderable
import my.kirapoket.app.ui.rowPress
import my.kirapoket.core.ForecastItem
import my.kirapoket.core.addForecast
import my.kirapoket.core.deleteForecast
import my.kirapoket.core.formatRinggit
import my.kirapoket.core.moveForecast
import my.kirapoket.core.updateForecast

/** Ids as the website makes them, the time in milliseconds, never the same one twice. */
internal fun idSource(): () -> String {
    var next = System.currentTimeMillis()
    return { (next++).toString() }
}

private const val SAVE_FAILED =
    "Couldn't save your expected income. Nothing was changed. Check your connection and try again."
private const val CHANGED_ELSEWHERE = "This line was changed elsewhere. Close this and try again."
private const val QUEUED = "Saved on this phone. It will sync when you're back online."

/** The line sheet that is open: a new line when [initial] is null. */
internal data class OpenLine(val initial: ForecastItem?)

/**
 * What the Expected tab has open, and its writes. One write at a time: each
 * sends the whole list, so a second started from the old list would undo the
 * first.
 */
@Stable
internal class ForecastEditor(private val scope: CoroutineScope) {
    var open by mutableStateOf<OpenLine?>(null)
        private set
    var deleting by mutableStateOf<ForecastItem?>(null)
    var saving by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set

    /** Bumped to redraw the list in its saved order after a refused drag. */
    var revision by mutableIntStateOf(0)
        private set

    fun show(line: ForecastItem?) {
        if (saving) return
        error = null
        open = OpenLine(line)
    }

    fun close() {
        error = null
        open = null
        deleting = null
    }

    fun askDelete(line: ForecastItem) {
        error = null
        deleting = line
    }

    fun cancelDelete() {
        error = null
        deleting = null
    }

    /** [onDone] runs only once the server has [next], or this phone has queued it. */
    fun save(
        store: ProfileStore,
        uid: String,
        next: List<ForecastItem>,
        onDone: (SaveOutcome) -> Unit,
        onFailed: () -> Unit = { error = SAVE_FAILED },
    ) {
        if (saving) return
        saving = true
        error = null
        scope.launch {
            // Leaving the page must not drop the result of a write already sent.
            withContext(NonCancellable) {
                try {
                    onDone(store.saveForecastIncome(uid, next))
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    Log.w("KiraBudget", "Expected income save failed", e)
                    onFailed()
                } finally {
                    saving = false
                }
            }
        }
    }

    /** The line being saved or deleted left the list while its sheet was open. */
    fun fail() {
        error = CHANGED_ELSEWHERE
    }

    /** The grips' new order, applied to [lines] one move at a time. */
    fun reorder(
        store: ProfileStore,
        uid: String,
        lines: List<ForecastItem>,
        ids: List<String>,
        onSaved: (List<ForecastItem>) -> Unit,
        onNotice: (String) -> Unit,
        onChanged: () -> Unit,
    ) {
        if (saving) {
            revision++
            return
        }
        var next = lines
        ids.forEachIndexed { to, id -> next = moveForecast(next, next.indexOfFirst { it.id == id }, to) }
        save(
            store, uid, next,
            onDone = {
                onChanged()
                onSaved(next)
                if (it is SaveOutcome.Queued) onNotice(QUEUED)
            },
            onFailed = {
                revision++
                onNotice("Couldn't save the new order. Try again.")
            },
        )
    }
}

@Composable
internal fun rememberForecastEditor(): ForecastEditor {
    val scope = rememberCoroutineScope()
    return remember { ForecastEditor(scope) }
}

/** The Expected tab's lines: tap to edit, the grip to reorder, then the add row. */
@Composable
internal fun ExpectedIncome(
    lines: List<ForecastItem>,
    editor: ForecastEditor,
    onReorder: (ids: List<String>) -> Unit,
) {
    val space = KiraTheme.spacing
    val scheme = MaterialTheme.colorScheme
    Column {
        if (lines.isEmpty()) {
            Text(
                "Add the income you expect this cycle, so you can plan before it arrives.",
                style = MaterialTheme.typography.bodySmall,
                color = scheme.onSurfaceVariant,
            )
        }
        key(editor.revision) {
            Reorderable(items = lines, idOf = { it.id }, onReorder = onReorder) { line, grip ->
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Grip(grip, 14)
                    Row(
                        Modifier
                            .weight(1f)
                            .heightIn(min = KiraTheme.touchTarget)
                            .rowPress(role = Role.Button, onClickLabel = "Edit ${line.label}") { editor.show(line) },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(space.sm),
                    ) {
                        Text(line.label, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                        Text(formatRinggit(line.amount), style = MaterialTheme.typography.bodyMedium, color = scheme.onSurfaceVariant)
                    }
                }
            }
        }
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = KiraTheme.touchTarget)
                .rowPress(role = Role.Button) { editor.show(null) },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(space.sm),
        ) {
            Icon(painterResource(R.drawable.ic_plus), null, tint = scheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
            Text("Add expected income", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = scheme.onSurfaceVariant)
        }
    }
}

/** The line sheet and the delete confirm over the page. */
@Composable
internal fun ForecastOverlays(
    editor: ForecastEditor,
    store: ProfileStore,
    uid: String,
    lines: List<ForecastItem>,
    newId: () -> String,
    onSaved: (List<ForecastItem>) -> Unit,
    onNotice: (String) -> Unit,
    onChanged: () -> Unit,
) {
    fun write(next: List<ForecastItem>, said: String) = editor.save(store, uid, next, onDone = {
        onChanged()
        onSaved(next)
        editor.close()
        onNotice(if (it is SaveOutcome.Queued) QUEUED else said)
    })

    // A refresh can change the list while a sheet is up; writing then would
    // change nothing and still say it had.
    fun writeIfListed(id: String, next: List<ForecastItem>, said: String) =
        if (lines.any { it.id == id }) write(next, said) else editor.fail()

    editor.open?.let { open ->
        val line = open.initial
        ForecastLineSheet(
            initial = line,
            onSave = { label, amount ->
                if (line == null) write(addForecast(lines, label, amount, newId()), "Expected income added.")
                else writeIfListed(line.id, updateForecast(lines, line.id, label, amount), "Expected income updated.")
            },
            onDelete = line?.let { { editor.askDelete(it) } },
            onDismiss = editor::close,
            saving = editor.saving,
            // While the confirm is up, a failure belongs to it.
            error = editor.error.takeIf { editor.deleting == null },
        )
    }

    editor.deleting?.let { target ->
        DeleteForecastDialog(
            target = target,
            saving = editor.saving,
            error = editor.error,
            onConfirm = { writeIfListed(target.id, deleteForecast(lines, target.id), "Expected income deleted.") },
            onDismiss = editor::cancelDelete,
        )
    }
}
