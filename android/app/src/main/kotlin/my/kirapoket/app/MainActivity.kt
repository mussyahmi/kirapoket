package my.kirapoket.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import my.kirapoket.core.DEFAULT_SALARY_DAY
import my.kirapoket.core.CycleRange
import my.kirapoket.core.salaryCycleRange
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit

/**
 * The first screen, and deliberately the smallest honest one: which salary
 * cycle today falls in, computed by `:core`.
 *
 * There is no Firestore yet and no sign-in, so there is no real data to show
 * and nothing here pretends otherwise. What it does prove is the wiring that
 * matters: the Android app asks `:core` the same question the web client asks
 * `cycle.ts`, and `:core` is held to the web client's own fixtures.
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            KiraPoketTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    CycleScreen(
                        salaryDay = DEFAULT_SALARY_DAY,
                        today = LocalDate.now(),
                    )
                }
            }
        }
    }
}

private val longDate: DateTimeFormatter = DateTimeFormatter.ofPattern("d MMM yyyy")

@Composable
fun CycleScreen(
    salaryDay: Int,
    today: LocalDate,
    modifier: Modifier = Modifier,
) {
    val cycle: CycleRange = salaryCycleRange(salaryDay, today)
    val dayOfCycle = ChronoUnit.DAYS.between(cycle.start, today) + 1
    val length = ChronoUnit.DAYS.between(cycle.start, cycle.end) + 1

    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = "Cycle gaji",
            style = MaterialTheme.typography.labelLarge,
            color = KiraTheme.colors.info,
        )
        Text(
            text = "${cycle.start.format(longDate)} to ${cycle.end.format(longDate)}",
            style = MaterialTheme.typography.headlineSmall,
        )
        Text(
            text = "Day $dayOfCycle of $length, on salary day $salaryDay",
            style = MaterialTheme.typography.bodyMedium,
            textAlign = TextAlign.Start,
        )
    }
}

@Preview(name = "Light", showBackground = true)
@Composable
private fun CycleScreenPreview() {
    KiraPoketTheme(dark = false) {
        Surface { CycleScreen(salaryDay = 25, today = LocalDate.parse("2026-04-05")) }
    }
}

@Preview(name = "Dark", showBackground = true)
@Composable
private fun CycleScreenDarkPreview() {
    KiraPoketTheme(dark = true) {
        Surface { CycleScreen(salaryDay = 25, today = LocalDate.parse("2026-04-05")) }
    }
}
