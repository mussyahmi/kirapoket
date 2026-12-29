package my.kirapoket.app

import android.content.Context
import androidx.core.content.edit

/**
 * Light or dark, chosen in the app and kept on this phone only, as
 * MariSolat's `gelap` setting is. Not synced: the web keeps its own choice
 * in the browser, and a phone's choice is about that phone's screen.
 *
 * [SYSTEM] (the default, and all there was before) follows the phone. The
 * header's switch sets [LIGHT] or [DARK] explicitly, as MariSolat's does.
 * Home-screen widgets always follow the phone: they are drawn by the
 * launcher, outside this choice.
 */
enum class ThemeChoice(val wire: String) {
    SYSTEM("system"),
    LIGHT("light"),
    DARK("dark"),
}

object ThemeStore {
    private const val FILE = "kira_settings"
    private const val KEY = "theme"

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun read(context: Context): ThemeChoice {
        val wire = prefs(context).getString(KEY, null)
        return ThemeChoice.entries.firstOrNull { it.wire == wire } ?: ThemeChoice.SYSTEM
    }

    fun write(context: Context, choice: ThemeChoice) {
        prefs(context).edit { putString(KEY, choice.wire) }
    }
}
