package my.kirapoket.app.ui

import java.util.Locale

/**
 * Ringgit the way the web writes them (`Intl.NumberFormat("ms-MY")`):
 * RM1,234.50, and -RM12.00 for a negative, sign before the currency.
 *
 * Locale.US for the digits, not the phone's locale: a phone set to a
 * language that groups with dots or spaces would otherwise print a figure
 * the web never shows, and the two are meant to be read side by side.
 */
fun money(amount: Double): String {
    val text = String.format(Locale.US, "RM%,.2f", kotlin.math.abs(amount))
    // "-0.00" is not a figure anyone owes: treat a rounded zero as zero.
    return if (amount < 0 && text != "RM0.00") "-$text" else text
}
