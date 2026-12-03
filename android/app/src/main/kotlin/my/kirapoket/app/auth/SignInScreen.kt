package my.kirapoket.app.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import my.kirapoket.app.KiraPoketTheme
import my.kirapoket.app.KiraTheme

/**
 * The way in. One screen, one action.
 *
 * `docs/ui-patterns.md` allows exactly one solid button per screen, so there
 * is one: sign in with Google. There is no second path to offer, because the
 * web client has none either, and two clients with different account models
 * would be two accounts.
 */
@Composable
fun SignInScreen(
    onSignIn: () -> Unit,
    busy: Boolean,
    error: String?,
    modifier: Modifier = Modifier,
) {
    val space = KiraTheme.spacing

    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = space.xl, vertical = space.xxl),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = "KiraPoket",
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.primary,
        )

        // Tight: the tagline belongs to the wordmark above it.
        Spacer(Modifier.height(space.sm))

        Text(
            text = "Duit masuk, duit keluar. Simple.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )

        // Wide: more space around a group than inside it, so the wordmark and
        // its tagline read as one thing and the action as another.
        Spacer(Modifier.height(space.xxl))

        Button(
            onClick = onSignIn,
            enabled = !busy,
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier
                .widthIn(max = 320.dp)
                .fillMaxWidth()
                // Android's 48dp floor, not the web's 44px: a deliberate
                // divergence, recorded in fixtures/tokens.json.
                .heightIn(min = KiraTheme.touchTarget),
        ) {
            if (busy) {
                CircularProgressIndicator(
                    modifier = Modifier.padding(end = space.sm).heightIn(max = 16.dp),
                    strokeWidth = 2.dp,
                    color = MaterialTheme.colorScheme.onPrimary,
                )
            }
            Text(if (busy) "Signing in" else "Continue with Google")
        }

        if (error != null) {
            // Close to the button it is about. An equal gap above and below
            // left it floating between the action and the footnote, belonging
            // to neither.
            Spacer(Modifier.height(space.md))
            Text(
                text = error,
                style = MaterialTheme.typography.bodySmall,
                color = KiraTheme.colors.dangerStrong,
                textAlign = TextAlign.Center,
                modifier = Modifier.widthIn(max = 320.dp),
            )
        }

        Spacer(Modifier.height(space.xxl))

        Text(
            text = "Same account as the website. Your data follows you.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
    }
}

@Preview(name = "Sign in", showBackground = true)
@Composable
private fun SignInPreview() {
    KiraPoketTheme(dark = false) {
        Surface { SignInScreen(onSignIn = {}, busy = false, error = null) }
    }
}

@Preview(name = "Sign in, failed", showBackground = true)
@Composable
private fun SignInErrorPreview() {
    KiraPoketTheme(dark = true) {
        Surface {
            SignInScreen(
                onSignIn = {},
                busy = false,
                error = "No Google account on this phone. Add one in Settings, then try again.",
            )
        }
    }
}
