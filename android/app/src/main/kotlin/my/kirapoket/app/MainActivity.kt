package my.kirapoket.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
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
import androidx.compose.ui.res.painterResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import my.kirapoket.core.TxType
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.app.expense.AddExpenseScreen
import my.kirapoket.app.expense.AddExpenseViewModel
import my.kirapoket.app.transactions.TransactionsScreen
import my.kirapoket.R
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
 * The signed-in app: Home and Transactions behind a bottom bar (the web's
 * first two destinations), with the expense form over either.
 *
 * Two tabs and a form do not justify a navigation library yet; state does.
 * The form gets a fresh view model each time it opens (keyed on [opened]),
 * so a cancelled half-filled form never comes back.
 */
@Composable
private fun SignedIn(uid: String, signedInAs: String, onSignOut: () -> Unit) {
    val home: HomeViewModel = viewModel()
    val homeState by home.state.collectAsStateWithLifecycle()

    // Keyed on the uid so switching account reloads, and only on the uid so
    // a recomposition does not spend reads re-fetching what is already shown.
    LaunchedEffect(uid) { home.load(uid) }

    var tab by rememberSaveable { mutableStateOf(Tab.HOME) }
    var formOpen by rememberSaveable { mutableStateOf(false) }
    // The id, not the row: an id survives rotation, and the row is looked up
    // again from what Home holds.
    var editingId by rememberSaveable { mutableStateOf<String?>(null) }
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

    if (formOpen && data != null && cycle != null) {
        val before = editingId?.let { id -> data.transactions.firstOrNull { it.id == id } }
        val form: AddExpenseViewModel = viewModel(
            key = "expense-form-$opened",
            factory = viewModelFactory {
                initializer { AddExpenseViewModel(uid = uid, data = data, cycle = cycle, editing = before) }
            },
        )
        val formState by form.form.collectAsStateWithLifecycle()
        LaunchedEffect(formState.outcome) {
            val outcome = formState.outcome ?: return@LaunchedEffect
            formState.saved?.let { after ->
                if (before != null) home.recordEdited(before, after) else home.recordAdded(after)
            }
            notice = when (outcome) {
                is SaveOutcome.Saved -> when {
                    before != null -> "Changes saved."
                    formState.saved?.type == TxType.INCOME -> "Income saved."
                    formState.saved?.type == TxType.TRANSFER -> "Transfer saved."
                    else -> "Expense saved."
                }
                // Said plainly: it is on the phone, not yet on the server, and
                // the website will not show it until it is.
                is SaveOutcome.Queued -> "Saved on this phone. It will sync when you're back online."
            }
            formOpen = false
            editingId = null
        }
        AddExpenseScreen(
            viewModel = form,
            onClose = {
                formOpen = false
                editingId = null
            },
        )
    } else {
        Scaffold(
            snackbarHost = { SnackbarHost(snackbar) },
            floatingActionButton = {
                // The one primary action, on both tabs, once there is
                // something to add it to.
                if (data != null) {
                    ExtendedFloatingActionButton(
                        onClick = {
                            editingId = null
                            opened += 1
                            formOpen = true
                        },
                    ) { Text("Add transaction") }
                }
            },
            bottomBar = {
                NavigationBar {
                    Tab.entries.forEach { t ->
                        NavigationBarItem(
                            selected = tab == t,
                            onClick = { tab = t },
                            icon = { Icon(painterResource(t.icon), contentDescription = null) },
                            label = { Text(t.label) },
                        )
                    }
                }
            },
        ) { padding ->
            // Pull down on either tab to read again from the server: the one
            // way to see what the website or another phone changed. Never
            // automatic: each read is every category again, against a daily
            // quota. Before the first load there is nothing to refresh, and
            // Home's error state has its own Retry.
            PullToRefreshBox(
                isRefreshing = homeState.refreshing,
                onRefresh = { home.refresh(uid) { notice = it } },
                modifier = Modifier.padding(padding),
            ) {
                when {
                    tab == Tab.TRANSACTIONS && data != null && cycle != null -> TransactionsScreen(
                        data = data,
                        cycle = cycle,
                        onEdit = { tx ->
                            editingId = tx.id
                            opened += 1
                            formOpen = true
                        },
                        onDelete = { tx, done ->
                            home.delete(uid, tx) { outcome ->
                                done()
                                notice = when (outcome) {
                                    is SaveOutcome.Saved -> "Transaction deleted."
                                    is SaveOutcome.Queued -> "Deleted on this phone. It will sync when you're back online."
                                    null -> "Could not delete it. Nothing was changed; try again."
                                }
                            }
                        },
                    )
                    // Until Home has loaded, both tabs show Home's own loading
                    // and error states: the list has nothing of its own to show.
                    else -> HomeScreen(
                        state = homeState,
                        signedInAs = signedInAs,
                        onRetry = { home.retry(uid) },
                        onSignOut = onSignOut,
                    )
                }
            }
        }
    }
}

private enum class Tab(val label: String, val icon: Int) {
    HOME("Home", R.drawable.ic_home),
    TRANSACTIONS("Transactions", R.drawable.ic_list),
}

@Composable
private fun SplashScreen(modifier: Modifier = Modifier) {
    Box(modifier = modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator()
    }
}

