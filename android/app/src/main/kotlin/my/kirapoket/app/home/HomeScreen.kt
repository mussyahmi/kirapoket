package my.kirapoket.app.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import my.kirapoket.app.KiraPoketTheme
import my.kirapoket.app.KiraTheme
import my.kirapoket.core.formatRinggit
import my.kirapoket.core.CycleRange
import my.kirapoket.core.DueState
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit

/**
 * The dashboard. Reads nothing and computes nothing: it is handed a
 * [HomeState] that `:core` already worked out.
 */

private val dayMonth: DateTimeFormatter = DateTimeFormatter.ofPattern("d MMM")


@Composable
fun HomeScreen(
    state: HomeState,
    signedInAs: String,
    onRetry: () -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val space = KiraTheme.spacing

    when {
        state.loading -> Box(
            modifier = modifier.fillMaxSize(),
            contentAlignment = Alignment.Center,
        ) { CircularProgressIndicator() }

        state.error != null -> Column(
            modifier = modifier
                .fillMaxSize()
                .padding(space.xl),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = state.error,
                style = MaterialTheme.typography.bodyMedium,
                color = KiraTheme.colors.dangerStrong,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(space.md))
            Button(onClick = onRetry, modifier = Modifier.heightIn(min = KiraTheme.touchTarget)) {
                Text("Try again")
            }
        }

        else -> Column(
            modifier = modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(space.xl),
            verticalArrangement = Arrangement.spacedBy(space.lg),
        ) {
            CycleHeader(state)

            // The one number this screen exists to show, per the detail-sheet
            // rule in docs/ui-patterns.md: one figure, not two competing.
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant,
                ),
            ) {
                Column(Modifier.padding(space.lg)) {
                    Text(
                        text = "SPENT THIS CYCLE",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(space.xs))
                    Text(
                        text = formatRinggit(state.spent),
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }

            Fact("Income", formatRinggit(state.income))
            Fact("Transactions", state.transactionCount.toString())
            if (state.outstanding > 0) {
                Fact("Still due before payday", formatRinggit(state.outstanding), emphasise = true)
            }

            if (state.due.isNotEmpty()) {
                Spacer(Modifier.height(space.xs))
                Text(
                    text = "Bills this cycle",
                    style = MaterialTheme.typography.titleSmall,
                )
                for (bill in state.due) {
                    BillRow(bill.category.name, bill.state, formatRinggit(bill.paid))
                }
            }

            Spacer(Modifier.height(space.lg))
            Text(
                text = "Signed in as $signedInAs",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            TextButton(onClick = onSignOut) { Text("Sign out") }
            // Room for the Add expense button, which floats over the bottom
            // of this column and would otherwise sit on top of Sign out.
            Spacer(Modifier.height(space.xxxl + space.xl))
        }
    }
}

@Composable
private fun CycleHeader(state: HomeState) {
    val cycle = state.cycle ?: return
    val day = ChronoUnit.DAYS.between(cycle.start, LocalDate.now()) + 1
    val length = ChronoUnit.DAYS.between(cycle.start, cycle.end) + 1

    Column {
        Text(
            text = "Cycle gaji",
            style = MaterialTheme.typography.labelLarge,
            color = KiraTheme.colors.info,
        )
        Text(
            text = "${cycle.start.format(dayMonth)} to ${cycle.end.format(dayMonth)}",
            style = MaterialTheme.typography.headlineSmall,
        )
        Text(
            text = if (state.salaryDayIsReal) {
                "Day $day of $length"
            } else {
                // Never present a guessed cycle as the user's own.
                "Day $day of $length, assuming payday on the ${state.salaryDay}th. " +
                    "Set your salary day on the website to fix this."
            },
            style = MaterialTheme.typography.bodySmall,
            color = if (state.salaryDayIsReal) {
                MaterialTheme.colorScheme.onSurfaceVariant
            } else {
                KiraTheme.colors.warningStrong
            },
        )
    }
}

@Composable
private fun Fact(label: String, value: String, emphasise: Boolean = false) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        // Label is supporting content, so it stays muted and the value does not.
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = if (emphasise) FontWeight.SemiBold else FontWeight.Normal,
            color = if (emphasise) {
                KiraTheme.colors.warningStrong
            } else {
                MaterialTheme.colorScheme.onSurface
            },
        )
    }
}

@Composable
private fun BillRow(name: String, dueState: DueState, paid: String) {
    val colors = KiraTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(name, style = MaterialTheme.typography.bodySmall)
        Text(
            // The word, not only a colour: a state told by hue alone is one a
            // colourblind user cannot read.
            text = when (dueState) {
                DueState.PAID -> "Paid"
                DueState.PARTIAL -> "Part paid $paid"
                DueState.DUE -> "Due"
                DueState.OVERDUE -> "Overdue"
            },
            style = MaterialTheme.typography.bodySmall,
            color = when (dueState) {
                DueState.PAID -> colors.successStrong
                DueState.PARTIAL -> colors.warningStrong
                DueState.DUE -> MaterialTheme.colorScheme.onSurfaceVariant
                DueState.OVERDUE -> colors.dangerStrong
            },
        )
    }
}

@Preview(name = "Home, loaded", showBackground = true)
@Composable
private fun HomePreview() {
    KiraPoketTheme(dark = false) {
        Surface {
            HomeScreen(
                state = HomeState(
                    loading = false,
                    cycle = CycleRange(
                        LocalDate.parse("2026-11-25"),
                        LocalDate.parse("2026-12-24"),
                    ),
                    salaryDay = 25,
                    income = 4200.0,
                    spent = 1830.5,
                    transactionCount = 24,
                    outstanding = 540.0,
                ),
                signedInAs = "someone@example.com",
                onRetry = {},
                onSignOut = {},
            )
        }
    }
}

@Preview(name = "Home, no salary day", showBackground = true)
@Composable
private fun HomeNoSalaryDayPreview() {
    KiraPoketTheme(dark = true) {
        Surface {
            HomeScreen(
                state = HomeState(
                    loading = false,
                    cycle = CycleRange(
                        LocalDate.parse("2026-11-25"),
                        LocalDate.parse("2026-12-24"),
                    ),
                    salaryDayIsReal = false,
                    salaryDay = 25,
                ),
                signedInAs = "someone@example.com",
                onRetry = {},
                onSignOut = {},
            )
        }
    }
}
