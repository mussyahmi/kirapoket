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
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.size
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import my.kirapoket.R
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
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/**
 * The dashboard. Reads nothing and computes nothing: it is handed a
 * [HomeState] that `:core` already worked out.
 */

private val dayMonth: DateTimeFormatter = DateTimeFormatter.ofPattern("d MMM")
private val dayMonthYear: DateTimeFormatter = DateTimeFormatter.ofPattern("d MMM yyyy")


@Composable
fun HomeScreen(
    state: HomeState,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    onViewAll: () -> Unit = {},
    onOpenBudget: () -> Unit = {},
    onOpenAccounts: () -> Unit = {},
    onStepCycle: (Int) -> Unit = {},
    /** Hoisted so the glass bars can tell whether anything is under them. */
    scrollState: ScrollState = rememberScrollState(),
    /** Room for the bars that float over this screen, top and bottom. */
    contentPadding: PaddingValues = PaddingValues(),
) {
    val space = KiraTheme.spacing

    when {
        state.loading -> Box(
            modifier = modifier.fillMaxSize().padding(contentPadding),
            contentAlignment = Alignment.Center,
        ) { CircularProgressIndicator() }

        state.error != null -> Column(
            modifier = modifier
                .fillMaxSize()
                .padding(contentPadding)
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
                .verticalScroll(scrollState)
                .padding(contentPadding)
                .padding(space.xl),
            verticalArrangement = Arrangement.spacedBy(space.lg),
        ) {
            CycleHeader(state, onStepCycle)

            // The web's cycle summary: remaining this cycle, and the two
            // figures that produced it.
            SummaryCard(state.figures, state.prevFigures)
            DueCard(state.dueSoon)
            // Budget is not a tab: Home is where the item running out shows.
            if (state.offset == 0) state.budget?.let { BudgetCard(it, onOpenBudget) }
            // Balances are today's, and the newest rows are today's: neither
            // belongs to a past cycle, so the web hides both there.
            if (state.offset == 0) AccountsCard(state.data?.activeAccounts.orEmpty(), onOpenAccounts)
            SpendingCard(state.spending, hasPrev = state.prevFigures != null)
            if (state.offset == 0) state.data?.let { RecentCard(state.recent, it, onViewAll) }
        }
    }
}

/**
 * The web's cycle selector: back while there is anything earlier, the
 * range in the middle, forward once you have gone back.
 */
@Composable
private fun CycleHeader(state: HomeState, onStep: (Int) -> Unit) {
    val cycle = state.cycle ?: return
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    Column(verticalArrangement = Arrangement.spacedBy(KiraTheme.spacing.xs)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            if (state.hasPrevCycle) {
                IconButton(onClick = { onStep(-1) }) {
                    Icon(
                        painterResource(R.drawable.ic_chevron_down),
                        contentDescription = "Previous cycle",
                        modifier = Modifier.size(20.dp).rotate(90f),
                    )
                }
            } else {
                Spacer(Modifier.size(KiraTheme.touchTarget))
            }
            Text(
                text = "${cycle.start.format(dayMonth)} – ${cycle.end.format(dayMonthYear)}",
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                textAlign = TextAlign.Center,
                modifier = Modifier.weight(1f),
            )
            if (state.offset < 0) {
                IconButton(onClick = { onStep(1) }) {
                    Icon(
                        painterResource(R.drawable.ic_chevron_down),
                        contentDescription = "Next cycle",
                        modifier = Modifier.size(20.dp).rotate(-90f),
                    )
                }
            } else {
                Spacer(Modifier.size(KiraTheme.touchTarget))
            }
        }
        if (!state.salaryDayIsReal) {
            // Never present a guessed cycle as the user's own.
            Text(
                text = "Assuming payday on the ${ordinal(state.salaryDay)}. Set your salary day on the website to fix this.",
                style = MaterialTheme.typography.bodySmall,
                color = KiraTheme.colors.warningStrong,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
        } else if (state.offset == 0) {
            Text(
                text = "Day ${cycle.dayNumber(LocalDate.now())} of ${cycle.length}",
                style = MaterialTheme.typography.bodySmall,
                color = muted,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
        }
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
                ),
                onRetry = {},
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
                onRetry = {},
            )
        }
    }
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st: a salary day as it is said aloud. */
private fun ordinal(n: Int): String {
    val suffix = if (n % 100 in 11..13) "th" else when (n % 10) {
        1 -> "st"
        2 -> "nd"
        3 -> "rd"
        else -> "th"
    }
    return "$n$suffix"
}
