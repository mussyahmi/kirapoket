package my.kirapoket.app.ui

import android.provider.Settings
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext

/**
 * DESIGN.md, Motion: short and quiet (250 ms, ease-out, no bounce), and off
 * when the phone's "Remove animations" setting asks for it, which Android
 * stores as an animator duration scale of zero. iOS's `KiraTheme.quick` and
 * the web's `duration-300` are the same rule.
 */
@Composable
fun <T> kiraMotion(
    /** 250 by default; the header's glass fades over the web's 300, as MariSolat's does. */
    durationMillis: Int = 250,
): AnimationSpec<T> {
    val context = LocalContext.current
    val reduce = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    return if (reduce) snap() else tween(durationMillis = durationMillis, easing = LinearOutSlowInEasing)
}
