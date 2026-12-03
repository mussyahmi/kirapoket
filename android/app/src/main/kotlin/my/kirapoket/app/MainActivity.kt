package my.kirapoket.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.app.expense.AddExpenseScreen
import my.kirapoket.app.expense.AddExpenseViewModel
import my.kirapoket.app.auth.AuthState
import my.kirapoket.app.auth.AuthViewModel
import my.kirapoket.app.auth.SignInScreen
import my.kirapoket.app.home.HomeScreen
import my.kirapoket.app.home.HomeViewModel

/**
 * Routes on the session, and nothing else.
 *
 * Three states, and the third is the one that matters: until Firebase has
 * said whether a session was restored, this shows a spinner rather than the
 * sign-in screen. Treating "no answer yet" as "signed out" would flash a
 * login screen at someone who is already signed in.
 *
 * Once signed in it hands off to the dashboard, which reads the user's real
 * data and computes every figure through `:core`.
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

                        is AuthState.SignedIn -> SignedIn(
                            uid = session.uid,
                            signedInAs = session.email ?: session.displayName ?: session.uid,
                            onSignOut = viewModel::signOut,
                        )
                    }
                }
            }
        }
    }
}

/**
 * The signed-in app: the dashboard, and the add-expense form over it.
 *
 * Two screens do not justify a navigation library yet; a flag does. The form
 * gets a fresh view model each time it opens (keyed on [opened]), so a
 * cancelled half-filled form never comes back.
 */
@Composable
private fun SignedIn(uid: String, signedInAs: String, onSignOut: () -> Unit) {
    val home: HomeViewModel = viewModel()
    val homeState by home.state.collectAsStateWithLifecycle()

    // Keyed on the uid so switching account reloads, and only on the uid so
    // a recomposition does not spend reads re-fetching what is already shown.
    LaunchedEffect(uid) { home.load(uid) }

    var adding by rememberSaveable { mutableStateOf(false) }
    var opened by rememberSaveable { mutableIntStateOf(0) }
    val snackbar = remember { SnackbarHostState() }
    var notice by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(notice) {
        notice?.let {
            snackbar.showSnackbar(it)
            notice = null
        }
    }

    val data = homeState.data
    val cycle = homeState.cycle

    if (adding && data != null && cycle != null) {
        val form: AddExpenseViewModel = viewModel(
            key = "add-expense-$opened",
            factory = viewModelFactory {
                initializer { AddExpenseViewModel(uid = uid, data = data, cycle = cycle) }
            },
        )
        val formState by form.form.collectAsStateWithLifecycle()
        LaunchedEffect(formState.outcome) {
            val outcome = formState.outcome ?: return@LaunchedEffect
            formState.saved?.let(home::recordSaved)
            notice = when (outcome) {
                is SaveOutcome.Saved -> "Expense saved."
                // Said plainly: it is on the phone, not yet on the server, and
                // the website will not show it until it is.
                is SaveOutcome.Queued -> "Saved on this phone. It will sync when you're back online."
            }
            adding = false
        }
        AddExpenseScreen(viewModel = form, onClose = { adding = false })
    } else {
        Scaffold(
            snackbarHost = { SnackbarHost(snackbar) },
            floatingActionButton = {
                // The one primary action on the dashboard, and only once there
                // is something to add it to.
                if (data != null) {
                    ExtendedFloatingActionButton(
                        onClick = {
                            opened += 1
                            adding = true
                        },
                    ) { Text("Add expense") }
                }
            },
        ) { padding ->
            HomeScreen(
                state = homeState,
                signedInAs = signedInAs,
                onRetry = { home.retry(uid) },
                onSignOut = onSignOut,
                modifier = Modifier.padding(padding),
            )
        }
    }
}

@Composable
private fun SplashScreen(modifier: Modifier = Modifier) {
    Box(modifier = modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator()
    }
}

