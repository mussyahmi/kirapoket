package my.kirapoket.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import my.kirapoket.app.auth.AuthState
import my.kirapoket.app.auth.AuthViewModel
import my.kirapoket.app.auth.SignInScreen
import my.kirapoket.core.CycleRange
import my.kirapoket.core.DEFAULT_SALARY_DAY
import my.kirapoket.core.salaryCycleRange
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit

/**
 * Routes on the session, and nothing else.
 *
 * Three states, and the third is the one that matters: until Firebase has
 * said whether a session was restored, this shows a spinner rather than the
 * sign-in screen. Treating "no answer yet" as "signed out" would flash a
 * login screen at someone who is already signed in.
 *
 * There is still no Firestore, so the signed-in screen shows only what
 * `:core` can compute with no data at all. That is the honest amount.
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            KiraPoketTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    val viewModel: AuthViewModel = viewModel()
                    val state by viewModel.state.collectAsStateWithLifecycle()
                    val busy by viewModel.busy.collectAsStateWithLifecycle()
                    val error by viewModel.error.collectAsStateWithLifecycle()

                    when (val session = state) {
                        AuthState.Loading -> SplashScreen()

                        AuthState.SignedOut -> SignInScreen(
                            // The Activity, not the application context:
                            // Credential Manager puts UI on screen.
                            onSignIn = { viewModel.signIn(this@MainActivity) },
                            busy = busy,
                            error = error,
                        )

                        is AuthState.SignedIn -> CycleScreen(
                            salaryDay = DEFAULT_SALARY_DAY,
                            today = LocalDate.now(),
                            signedInAs = session.email
                                ?: session.displayName
                                ?: session.uid,
                            onSignOut = viewModel::signOut,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SplashScreen(modifier: Modifier = Modifier) {
    Box(modifier = modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator()
    }
}

private val longDate: DateTimeFormatter = DateTimeFormatter.ofPattern("d MMM yyyy")

@Composable
fun CycleScreen(
    salaryDay: Int,
    today: LocalDate,
    signedInAs: String,
    onSignOut: () -> Unit,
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

        // Deliberately the account, not a figure. This screen proves the
        // session; there is no Firestore behind it yet and it must not look
        // as though there is.
        Text(
            text = "Signed in as $signedInAs",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        TextButton(onClick = onSignOut) { Text("Sign out") }
    }
}

@Preview(name = "Cycle, light", showBackground = true)
@Composable
private fun CycleScreenPreview() {
    KiraPoketTheme(dark = false) {
        Surface {
            CycleScreen(
                salaryDay = 25,
                today = LocalDate.parse("2026-04-05"),
                signedInAs = "someone@example.com",
                onSignOut = {},
            )
        }
    }
}

@Preview(name = "Cycle, dark", showBackground = true)
@Composable
private fun CycleScreenDarkPreview() {
    KiraPoketTheme(dark = true) {
        Surface {
            CycleScreen(
                salaryDay = 25,
                today = LocalDate.parse("2026-04-05"),
                signedInAs = "someone@example.com",
                onSignOut = {},
            )
        }
    }
}
