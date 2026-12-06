package my.kirapoket.app.widget

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import androidx.glance.appwidget.updateAll
import java.time.LocalDate
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import my.kirapoket.core.CycleRange

/**
 * The widget's only source: a few values Home writes once it has the current
 * cycle's figures. The widget never reads Firestore. Every read there counts
 * against a daily quota this project has hit before, and a widget that
 * signed in on its own would be a second session to keep honest.
 */
object WidgetStore {
    private const val FILE = "kira_widget"
    private const val LEFT = "left"
    private const val START = "start"
    private const val END = "end"
    private const val WRITTEN_AT = "writtenAt"

    private fun prefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun read(context: Context): WidgetSnapshot? = prefs(context).toSnapshot()

    /**
     * The snapshot now and after every change, so a widget already on screen
     * redraws when Home writes. Glance only recomposes a running session when
     * something it observes changes; a plain read would keep the old figure.
     */
    fun changes(context: Context): Flow<WidgetSnapshot?> = callbackFlow {
        val prefs = prefs(context)
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { p, _ -> trySend(p.toSnapshot()) }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        trySend(prefs.toSnapshot())
        awaitClose { prefs.unregisterOnSharedPreferenceChangeListener(listener) }
    }

    /** Saves [snapshot] and redraws every KiraPoket widget. */
    suspend fun write(context: Context, snapshot: WidgetSnapshot) {
        prefs(context).edit {
            // As a string: SharedPreferences has no double, and a float
            // would lose cents on a five-figure amount.
            putString(LEFT, snapshot.left.toString())
            putString(START, snapshot.cycle.start.toString())
            putString(END, snapshot.cycle.end.toString())
            putLong(WRITTEN_AT, snapshot.writtenAt)
        }
        LeftWidget().updateAll(context)
    }

    /** On sign-out: the next person to hold this phone sees no figures. */
    suspend fun clear(context: Context) {
        if (!prefs(context).contains(LEFT)) return
        prefs(context).edit { clear() }
        LeftWidget().updateAll(context)
    }

    private fun SharedPreferences.toSnapshot(): WidgetSnapshot? {
        val left = getString(LEFT, null)?.toDoubleOrNull() ?: return null
        val start = getString(START, null) ?: return null
        val end = getString(END, null) ?: return null
        return runCatching {
            WidgetSnapshot(
                left = left,
                cycle = CycleRange(LocalDate.parse(start), LocalDate.parse(end)),
                writtenAt = getLong(WRITTEN_AT, 0L),
            )
        }.getOrNull()
    }
}
