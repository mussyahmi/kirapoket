package my.kirapoket.app.ui

import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.unit.IntOffset
import kotlin.math.roundToInt

/**
 * Siblings that can be put in a new order by dragging their grip, as the
 * website's grip handles do. The list shuffles under the finger; the order
 * is saved once, on release, as `sortOrder` 0..n.
 */
@Composable
internal fun <T> Reorderable(
    items: List<T>,
    idOf: (T) -> String,
    onReorder: (List<String>) -> Unit,
    row: @Composable (T, Modifier) -> Unit,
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
        for (c in order) key(idOf(c)) {
            val isDragging = dragging == idOf(c)
            val grip = Modifier.pointerInput(idOf(c)) {
                detectDragGestures(
                    onDragStart = { dragging = idOf(c); offset = 0f },
                    onDragEnd = {
                        dragging = null; offset = 0f
                        if (order.map { idOf(it) } != current.map { idOf(it) }) save(order.map { idOf(it) })
                    },
                    onDragCancel = { dragging = null; offset = 0f; order = current },
                    onDrag = { change, amount ->
                        change.consume()
                        offset += amount.y
                        val i = order.indexOfFirst { idOf(it) == idOf(c) }
                        val down = order.getOrNull(i + 1)
                        val up = order.getOrNull(i - 1)
                        if (down != null && offset > (heights[idOf(down)] ?: 0) / 2f) {
                            offset -= heights[idOf(down)] ?: 0
                            order = order.toMutableList().also { it.add(i + 1, it.removeAt(i)) }
                        } else if (up != null && offset < -(heights[idOf(up)] ?: 0) / 2f) {
                            offset += heights[idOf(up)] ?: 0
                            order = order.toMutableList().also { it.add(i - 1, it.removeAt(i)) }
                        }
                    },
                )
            }
            Column(
                Modifier
                    .onSizeChanged { heights[idOf(c)] = it.height }
                    .offset { IntOffset(0, if (isDragging) offset.roundToInt() else 0) }
                    .alpha(if (isDragging) 0.6f else 1f),
            ) { row(c, grip) }
        }
    }
}
