import KiraCore
import SwiftUI

/// Why a write did not happen, in the words to show.
enum ForecastFailure: String {
    case notSaved = "Couldn't save your expected income. Nothing was changed. Check your connection and try again."
    /// The line left the list while its sheet was open.
    case changedElsewhere = "This line was changed elsewhere. Close this and try again."
}

/// One expected income line: add when `initial` is nil, else edit and delete.
/// Android's ForecastSheets.kt. Both writes answer nil once saved, which
/// closes the sheet; otherwise it stays up and says why.
struct ForecastLineSheet: View {
    let initial: ForecastItem?
    /// A non-blank name and an amount above zero.
    let onSave: (String, Double) async -> ForecastFailure?
    let onDelete: (() async -> ForecastFailure?)?

    @Environment(\.dismiss) private var dismiss
    @State private var label: String
    @State private var amount: String
    @State private var saving = false
    @State private var failure: ForecastFailure?
    @State private var confirming = false
    private let space = KiraTheme.spacing

    init(initial: ForecastItem?, onSave: @escaping (String, Double) async -> ForecastFailure?,
         onDelete: (() async -> ForecastFailure?)? = nil) {
        self.initial = initial; self.onSave = onSave; self.onDelete = onDelete
        _label = State(initialValue: initial?.label ?? "")
        _amount = State(initialValue: initial.map { plainAmount($0.amount) } ?? "")
    }

    var body: some View {
        let parsed = parseForecastAmount(amount)
        let valid = !label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && parsed != nil
        ScrollView {
            VStack(alignment: .leading, spacing: space.lg) {
                Text(initial != nil ? "Edit expected income" : "Add expected income").font(KiraTheme.font("base", .medium))
                Field("Name") {
                    TextField("e.g. Salary, side income", text: $label).fieldBox()
                }
                Field("Amount (RM)") {
                    TextField("0.00", text: $amount).keyboardType(.decimalPad).fieldBox()
                }
                if let failure {
                    Text(failure.rawValue).font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger"))
                }
                VStack(spacing: space.sm) {
                    SolidButton(label: saving ? "Saving..." : initial != nil ? "Save" : "Add", enabled: !saving && valid) {
                        guard let parsed else { return }
                        saving = true; failure = nil
                        Task {
                            failure = await onSave(label, parsed)
                            if failure == nil { dismiss() }
                            saving = false
                        }
                    }
                    OutlineButton(label: "Cancel") { dismiss() }.disabled(saving)
                }
                // The way out, set apart; solid red only in its own confirm.
                if onDelete != nil {
                    VStack(spacing: space.sm) {
                        Divider()
                        Button { failure = nil; confirming = true } label: {
                            Text("Delete").font(KiraTheme.font("sm", .medium))
                                .foregroundStyle(KiraTheme.color("danger"))
                                .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .disabled(saving)
                    }
                }
            }
            .padding(space.xl)
        }
        .scrollDismissesKeyboard(.interactively)
        .foregroundStyle(KiraTheme.color("foreground"))
        .presentationDetents([.medium, .large])
        .frostedSheet()
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(saving)
        .sheet(isPresented: $confirming) {
            if let initial, let onDelete {
                DeleteForecastSheet(target: initial, onCancel: { confirming = false }) {
                    let failure = await onDelete()
                    // Closes this sheet and the confirm over it.
                    if failure == nil { dismiss() }
                    return failure
                }
            }
        }
    }
}

private struct DeleteForecastSheet: View {
    let target: ForecastItem
    let onCancel: () -> Void
    let onConfirm: () async -> ForecastFailure?
    @State private var deleting = false
    @State private var failure: ForecastFailure?

    var body: some View {
        ConfirmFrame {
            Text("Delete \(target.label)?").font(KiraTheme.font("base", .medium))
            Text("This removes \(formatRinggit(target.amount)) from your expected income.").font(KiraTheme.font("sm"))
            if let failure {
                Text(failure.rawValue).font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger"))
            }
            VStack(spacing: KiraTheme.spacing.sm) {
                SolidButton(label: deleting ? "Deleting..." : "Delete", destructive: true, enabled: !deleting) {
                    deleting = true; failure = nil
                    Task {
                        failure = await onConfirm()
                        deleting = false
                    }
                }
                OutlineButton(label: "Cancel", action: onCancel).disabled(deleting)
            }
            .padding(.top, KiraTheme.spacing.sm)
        }
        .interactiveDismissDisabled(deleting)
    }
}
