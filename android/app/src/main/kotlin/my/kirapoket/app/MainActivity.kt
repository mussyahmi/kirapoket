package my.kirapoket.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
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

                        is AuthState.SignedIn -> {
                            val home: HomeViewModel = viewModel()
                            val homeState by home.state.collectAsStateWithLifecycle()

                            // Keyed on the uid so switching account reloads,
                            // and only on the uid so a recomposition does not
                            // spend reads re-fetching what is already shown.
                            LaunchedEffect(session.uid) { home.load(session.uid) }

                            HomeScreen(
                                state = homeState,
                                signedInAs = session.email
                                    ?: session.displayName
                                    ?: session.uid,
                                onRetry = { home.retry(session.uid) },
                                onSignOut = viewModel::signOut,
                            )
                        }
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

