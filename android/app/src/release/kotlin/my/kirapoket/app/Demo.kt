package my.kirapoket.app

import android.content.Intent
import my.kirapoket.app.data.KiraData

/** Release builds have no demo mode: the data is debug-only (src/debug). */
internal fun demoData(@Suppress("UNUSED_PARAMETER") intent: Intent): KiraData? = null
