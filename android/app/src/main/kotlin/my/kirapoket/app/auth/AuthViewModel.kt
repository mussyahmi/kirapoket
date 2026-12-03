package my.kirapoket.app.auth

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * Holds the session across configuration changes, and the one piece of state
 * the repository has no business owning: whether a sign-in is in flight.
 *
 * One constructor parameter, and it has to stay that way.
 *
 * `viewModel()` builds this through `AndroidViewModelFactory`, which looks up
 * a constructor taking exactly `Application` by reflection. A second parameter
 * with a default value does not produce one: Kotlin emits the full constructor
 * plus a synthetic bitmask variant, and neither matches. The app compiled
 * happily and then died on launch with "Cannot create an instance of class
 * AuthViewModel". If the repository ever needs injecting, add a
 * `ViewModelProvider.Factory` rather than a defaulted parameter.
 */
class AuthViewModel(application: Application) : AndroidViewModel(application) {

    private val repository = AuthRepository(application)

    /**
     * Starts at [AuthState.Loading] and stays there until Firebase answers,
     * so a returning user sees a splash rather than a login screen that
     * vanishes half a second later.
     */
    val state: StateFlow<AuthState> = repository.state.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = AuthState.Loading,
    )

    private val _busy = MutableStateFlow(false)

    /** True while the account chooser is up or the token is being exchanged. */
    val busy: StateFlow<Boolean> = _busy.asStateFlow()

    private val _error = MutableStateFlow<String?>(null)
    val error: StateFlow<String?> = _error.asStateFlow()

    /** [activityContext] must be an Activity: the chooser is a UI. */
    fun signIn(activityContext: Context) {
        if (_busy.value) return
        _busy.value = true
        _error.value = null

        viewModelScope.launch {
            when (val result = repository.signInWithGoogle(activityContext)) {
                is SignInResult.Success -> Unit // the state flow says so
                // Dismissing the sheet is an answer, not a failure. Saying
                // "sign-in failed" to someone who chose to back out is noise.
                is SignInResult.Cancelled -> Unit
                is SignInResult.NoAccount ->
                    _error.value =
                        "No Google account on this phone. Add one in Settings, " +
                        "then try again."
                is SignInResult.Failed -> _error.value = result.message
            }
            _busy.value = false
        }
    }

    fun signOut() {
        viewModelScope.launch {
            _error.value = null
            repository.signOut()
        }
    }

    fun dismissError() {
        _error.value = null
    }
}
