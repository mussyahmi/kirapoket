package my.kirapoket.app.budget

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import java.math.BigDecimal
import my.kirapoket.app.KiraTheme
import my.kirapoket.app.categories.Buttons
import my.kirapoket.app.categories.ConfirmFrame
import my.kirapoket.app.categories.Field
import my.kirapoket.app.categories.Title
import my.kirapoket.app.ui.SheetHandle
import my.kirapoket.app.ui.SheetShape
import my.kirapoket.app.ui.FrostBehind
import my.kirapoket.app.ui.frostedContainer
import my.kirapoket.app.ui.frostedScrim
import my.kirapoket.core.ForecastItem
import my.kirapoket.core.formatRinggit
import my.kirapoket.core.parseForecastAmount

/**
 * One expected income line's sheet: add when [initial] is null, else edit.
 * [onSave] gets a trimmed, non-blank name and an amount above zero. The
 * caller keeps the sheet up while [saving] and passes [error] if it failed.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ForecastLineSheet(
    initial: ForecastItem?,
    onSave: (label: String, amount: Double) -> Unit,
    onDelete: (() -> Unit)?,
    onDismiss: () -> Unit,
    saving: Boolean = false,
    error: String? = null,
) {
    val space = KiraTheme.spacing
    var label by remember { mutableStateOf(initial?.label.orEmpty()) }
    var amount by remember {
        mutableStateOf(initial?.let { BigDecimal.valueOf(it.amount).stripTrailingZeros().toPlainString() }.orEmpty())
    }
    val parsed = parseForecastAmount(amount)
    // Read by the sheet's own dismiss handling, which outlives a recomposition.
    val busy by rememberUpdatedState(saving)

    ModalBottomSheet(
        onDismissRequest = { if (!busy) onDismiss() },
        // A swipe would otherwise hide the sheet mid-save and lose its error.
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = { !busy }),
        containerColor = frostedContainer(),
        scrimColor = frostedScrim(),
        shape = SheetShape,
        dragHandle = { SheetHandle() },
    ) {
        FrostBehind()
        Column(
            Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = space.xl)
                .padding(bottom = space.xl),
            verticalArrangement = Arrangement.spacedBy(space.lg),
        ) {
            Title(if (initial != null) "Edit expected income" else "Add expected income")
            Field("Name") {
                OutlinedTextField(
                    value = label,
                    onValueChange = { label = it },
                    placeholder = { Text("e.g. Salary, side income") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Field("Amount (RM)") {
                OutlinedTextField(
                    value = amount,
                    onValueChange = { amount = it },
                    placeholder = { Text("0.00") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = KiraTheme.colors.danger) }
            Column(verticalArrangement = Arrangement.spacedBy(space.sm)) {
                Button(
                    enabled = !saving && label.isNotBlank() && parsed != null,
                    onClick = { parsed?.let { onSave(label.trim(), it) } },
                    modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
                ) { Text(if (saving) "Saving..." else if (initial != null) "Save" else "Add") }
                OutlinedButton(
                    onClick = onDismiss,
                    enabled = !saving,
                    modifier = Modifier.fillMaxWidth().heightIn(min = KiraTheme.touchTarget),
                ) { Text("Cancel") }
            }
            // The way out, set apart; solid red only in its own confirm.
            if (onDelete != null) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    HorizontalDivider()
                    TextButton(
                        onClick = onDelete,
                        enabled = !saving,
                        colors = ButtonDefaults.textButtonColors(contentColor = KiraTheme.colors.danger),
                        modifier = Modifier.padding(top = space.sm).heightIn(min = KiraTheme.touchTarget),
                    ) { Text("Delete") }
                }
            }
        }
    }
}

@Composable
internal fun DeleteForecastDialog(
    target: ForecastItem,
    saving: Boolean,
    error: String?,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    ConfirmFrame(onDismiss = { if (!saving) onDismiss() }) {
        Title("Delete ${target.label}?")
        Text("This removes ${formatRinggit(target.amount)} from your expected income.", style = MaterialTheme.typography.bodyMedium)
        error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = KiraTheme.colors.danger) }
        Buttons(
            action = if (saving) "Deleting..." else "Delete",
            enabled = !saving,
            destructive = true,
            onAction = onConfirm,
            cancel = "Cancel",
            onCancel = onDismiss,
            cancelEnabled = !saving,
        )
    }
}
