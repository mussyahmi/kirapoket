package my.kirapoket.app.auth

import android.content.Context
import android.util.Log
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import my.kirapoket.R

/**
 * Signing in, and knowing who is signed in.
 *
 * Two systems, deliberately kept apart. Credential Manager is Android's
 * account chooser: it produces a Google ID token and nothing else. Firebase
 * Auth is the session: it exchanges that token for a Firebase user whose uid
 * is the same uid the web client writes under. Neither knows about the other,
 * and this class is the only place they meet.
 *
 * Credential Manager rather than the old Google Sign-In: that API is retired,
 * and this one also surfaces passkeys and saved passwords if those are ever
 * wanted.
 */

/** What the UI is allowed to know about a session. */
sealed interface AuthState {
    /**
     * Firebase has not reported in yet. The view model starts here; the
     * repository's flow never emits it. Shows a splash, not a sign-in button.
     */
    data object Loading : AuthState

    data object SignedOut : AuthState

    data class SignedIn(
        val uid: String,
        val email: String?,
        val displayName: String?,
        val photoUrl: String?,
    ) : AuthState
}

/** Why a sign-in did not happen, in terms the UI can act on. */
sealed interface SignInResult {
    data object Success : SignInResult

    /** The person dismissed the sheet. Not an error; say nothing. */
    data object Cancelled : SignInResult

    /**
     * No Google account on the device, or none the chooser would offer.
     * The fix is in Android settings, not in this app, so the message has to
     * say that rather than offering a retry that will fail the same way.
     */
    data object NoAccount : SignInResult

    data class Failed(val message: String, val cause: Throwable? = null) : SignInResult
}

class AuthRepository(
    private val context: Context,
    private val auth: FirebaseAuth = FirebaseAuth.getInstance(),
    private val credentialManager: CredentialManager = CredentialManager.create(context),
) {

    /**
     * The current session, re-emitted whenever Firebase changes its mind.
     *
     * This flow only ever emits [AuthState.SignedIn] or
     * [AuthState.SignedOut]; [AuthState.Loading] is the state before it has
     * emitted anything at all, which is the view model's starting value. The
     * distinction matters because a UI that treats "no answer yet" as
     * "signed out" flashes the login screen at someone who is already signed
     * in, which is the most common way this goes wrong.
     */
    val state: Flow<AuthState> = callbackFlow {
        val listener = FirebaseAuth.AuthStateListener { firebaseAuth ->
            trySend(firebaseAuth.currentUser.toAuthState())
        }
        auth.addAuthStateListener(listener)
        awaitClose { auth.removeAuthStateListener(listener) }
    }

    val currentUid: String?
        get() = auth.currentUser?.uid

    /**
     * Shows the account chooser and signs in with whatever comes back.
     *
     * [activityContext] must be an Activity: Credential Manager puts UI on
     * screen and cannot do that from an application context.
     */
    suspend fun signInWithGoogle(activityContext: Context): SignInResult {
        val googleIdOption = GetGoogleIdOption.Builder()
            // false, so the chooser offers every Google account on the device
            // rather than only ones that have used this app before. On a first
            // run, filtering to authorized accounts shows an empty sheet.
            .setFilterByAuthorizedAccounts(false)
            // The web client id (OAuth client_type 3), not the Android one.
            // Firebase validates the token against this audience, and an
            // Android client id here fails with a confusing "invalid token".
            .setServerClientId(context.getString(R.string.default_web_client_id))
            .build()

        val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleIdOption)
            .build()

        val credential = try {
            credentialManager.getCredential(activityContext, request).credential
        } catch (e: GetCredentialCancellationException) {
            return SignInResult.Cancelled
        } catch (e: NoCredentialException) {
            return SignInResult.NoAccount
        } catch (e: GetCredentialException) {
            return SignInResult.Failed(
                "Could not open the Google account chooser.",
                e,
            )
        }

        if (
            credential !is CustomCredential ||
            credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
        ) {
            return SignInResult.Failed(
                "The account chooser returned something that is not a Google account.",
            )
        }

        val idToken = try {
            GoogleIdTokenCredential.createFrom(credential.data).idToken
        } catch (e: Exception) {
            return SignInResult.Failed("That Google account could not be read.", e)
        }

        return try {
            auth.signInWithCredential(GoogleAuthProvider.getCredential(idToken, null)).await()
            SignInResult.Success
        } catch (e: Exception) {
            SignInResult.Failed("Signed in to Google, but not to KiraPoket.", e)
        }
    }

    /**
     * Signs out of Firebase and clears Credential Manager's state.
     *
     * Both, not just the first. Leaving the credential state behind means the
     * next sign-in silently reuses the same account with no chooser, which
     * looks like the sign-out did not work.
     */
    suspend fun signOut() {
        auth.signOut()
        try {
            credentialManager.clearCredentialState(ClearCredentialStateRequest())
        } catch (e: ClearCredentialException) {
            // Swallowed on purpose, and only this exception. Firebase has
            // already signed out, so the user is out either way; failing the
            // whole sign-out because the credential provider sulked would
            // leave them looking at a signed-in screen they asked to leave.
            Log.w(TAG, "Could not clear the saved credential state", e)
        }
    }
}

private const val TAG = "KiraAuth"

private fun FirebaseUser?.toAuthState(): AuthState =
    if (this == null) {
        AuthState.SignedOut
    } else {
        // Google's entry is refreshed at every sign-in; the Firebase profile
        // was copied once at sign-up, so a changed Google photo only shows
        // through the provider, as MariSolat reads it.
        providerData.firstOrNull { it.providerId == "google.com" }.let { google ->
            AuthState.SignedIn(
                uid = uid,
                email = email,
                displayName = google?.displayName?.takeIf { it.isNotBlank() } ?: displayName,
                photoUrl = (google?.photoUrl ?: photoUrl)?.toString(),
            )
        }
    }
