package my.kirapoket.app.ui

import android.os.Build
import android.view.View
import android.view.Window
import android.view.WindowManager
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogWindowProvider

/**
 * Frosted glass for everything that pops up, as iOS draws it, and readable
 * first: the fill is thick enough that what shows through is a soft wash of
 * colour, never text that competes with the popup's own.
 *
 * A dialog, a sheet or a picker is a window of its own, which Haze (it
 * blurs only within one window) cannot see behind. So those ask the system
 * to blur the screen behind their window ([FrostBehind]), and paint a
 * translucent panel ([frostedContainer]) over it. That needs Android 12, and
 * the user can switch it off (battery saver does too); without it the panel
 * is simply solid, as before. The menu and the snackbar live in the app's own
 * window, so they use Haze like the bars do.
 */

/** Whether the system will blur behind a popup's window right now. */
@Composable
fun frostAvailable(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false
    val view = LocalView.current
    val wm = remember(view) { view.context.getSystemService(WindowManager::class.java) }
    var enabled by remember(wm) { mutableStateOf(wm.isCrossWindowBlurEnabled) }
    DisposableEffect(wm) {
        val listener = java.util.function.Consumer<Boolean> { enabled = it }
        wm.addCrossWindowBlurEnabledListener(listener)
        onDispose { wm.removeCrossWindowBlurEnabledListener(listener) }
    }
    return enabled
}

/**
 * A popup panel's fill: translucent over a blurred screen, solid without one.
 * Dark glass needs less fill than light to read, as on the web (popover/90).
 */
@Composable
fun frostedContainer(): Color {
    val surface = MaterialTheme.colorScheme.surfaceContainerHigh
    if (!frostAvailable()) return surface
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    return surface.copy(alpha = if (dark) 0.8f else 0.84f)
}

/** The dim over the screen behind a frosted popup: lighter, since the blur already sets it back. */
@Composable
fun frostedScrim(): Color =
    Color.Black.copy(alpha = if (frostAvailable()) 0.2f else 0.32f)

/**
 * Call inside a dialog's or sheet's content: blurs the screen behind the
 * window it is in. Does nothing where the system cannot blur.
 */
@Composable
fun FrostBehind() {
    val view = LocalView.current
    val available = frostAvailable()
    val radius = with(LocalDensity.current) { 28.dp.roundToPx() }
    DisposableEffect(view, available) {
        if (available && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            dialogWindow(view)?.let { window ->
                window.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
                window.attributes = window.attributes.also {
                    it.blurBehindRadius = radius
                    it.dimAmount = 0.2f
                }
            }
        }
        onDispose { }
    }
}

/** The window a dialog's or sheet's content is drawn in. */
private fun dialogWindow(view: View): Window? {
    var v: Any? = view
    while (v is View) {
        if (v is DialogWindowProvider) return v.window
        v = v.parent
    }
    return null
}
