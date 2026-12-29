package my.kirapoket.app.account

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import my.kirapoket.R
import my.kirapoket.app.ui.FrostBehind
import my.kirapoket.app.ui.SheetHandle
import my.kirapoket.app.ui.SheetShape
import my.kirapoket.app.ui.frostedContainer
import my.kirapoket.app.ui.frostedScrim

/**
 * MariSolat's account sheet (LembaranAkaun), opened from the photo in the
 * header: who is signed in, the pages in one grouped card of rows, then Sign
 * out as an outlined pill. The same as the web and iPhone.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileSheet(
    look: AccountLook,
    onDismiss: () -> Unit,
    onAccounts: () -> Unit,
    onBudget: () -> Unit,
    onCategories: () -> Unit,
    onSignOut: () -> Unit,
) {
    val scheme = MaterialTheme.colorScheme
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    // Slide down first, then act, as MariSolat's sheet closes.
    val close: (() -> Unit) -> Unit = { then ->
        scope.launch { state.hide() }.invokeOnCompletion { onDismiss(); then() }
    }
    val tint = scheme.onSurface.copy(alpha = 0.06f)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = state,
        containerColor = frostedContainer(),
        scrimColor = frostedScrim(),
        shape = SheetShape,
        dragHandle = { SheetHandle() },
    ) {
        FrostBehind()
        Column(
            Modifier.fillMaxWidth().padding(start = 24.dp, end = 24.dp, top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // A label, not a button.
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(tint).padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                AccountAvatar(look, 40.dp, 16.sp)
                Column(Modifier.weight(1f)) {
                    look.name?.takeIf { it.isNotBlank() }?.let {
                        Text(it, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    look.email?.let {
                        Text(it, style = MaterialTheme.typography.bodyMedium, color = scheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(tint).padding(4.dp)) {
                SheetRow("Accounts", R.drawable.ic_wallet) { close(onAccounts) }
                SheetRow("Budget", R.drawable.ic_chart_column) { close(onBudget) }
                SheetRow("Categories", R.drawable.ic_tag) { close(onCategories) }
            }
            OutlinedButton(
                onClick = { close(onSignOut) },
                modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                border = BorderStroke(1.dp, scheme.primary.copy(alpha = 0.5f)),
                colors = ButtonDefaults.outlinedButtonColors(contentColor = scheme.primary),
            ) {
                Icon(painterResource(R.drawable.ic_log_out), null, Modifier.size(16.dp))
                Text("Sign out", Modifier.padding(start = 8.dp), fontWeight = FontWeight.Medium)
            }
        }
    }
}

/** One row, as MariSolat's BarisLagi: a tinted icon chip, the label, a chevron. */
@Composable
private fun SheetRow(label: String, icon: Int, onClick: () -> Unit) {
    val scheme = MaterialTheme.colorScheme
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(16.dp))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            Modifier.size(36.dp).clip(RoundedCornerShape(12.dp)).background(scheme.primary.copy(alpha = 0.1f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(icon), null, tint = scheme.primary, modifier = Modifier.size(18.dp))
        }
        Text(label, Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
        Icon(
            painterResource(R.drawable.ic_chevron_down),
            null,
            tint = scheme.onSurfaceVariant,
            modifier = Modifier.size(16.dp).rotate(-90f),
        )
    }
}
