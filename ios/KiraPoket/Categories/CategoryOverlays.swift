import KiraCore
import SwiftUI

extension View {
    /// An item's sheet, the add and edit form, and the archive and delete
    /// confirms, over Categories and Budget alike. Android's CategoryOverlays.
    func categorySheets(
        detail: Binding<KiraCore.Category?>, form: Binding<CategoryFormRequest?>,
        archive: Binding<KiraCore.Category?>, delete: Binding<KiraCore.Category?>,
        home: HomeModel, uid: String, data: CycleData, cycle: CycleRange, store: CategoryStore,
        onMessage: @escaping (String) -> Void, onOpenTransactions: @escaping (String) -> Void
    ) -> some View {
        modifier(CategorySheetsModifier(
            detail: detail, form: form, archiveTarget: archive, deleteTarget: delete,
            home: home, uid: uid, data: data, cycle: cycle, store: store,
            onMessage: onMessage, onOpenTransactions: onOpenTransactions))
    }
}

/// Writes go straight to Firestore; Home's data is then read again, which is
/// where both screens' categories come from.
private struct CategorySheetsModifier: ViewModifier {
    @Binding var detail: KiraCore.Category?
    @Binding var form: CategoryFormRequest?
    @Binding var archiveTarget: KiraCore.Category?
    @Binding var deleteTarget: KiraCore.Category?
    let home: HomeModel
    let uid: String
    let data: CycleData
    let cycle: CycleRange
    let store: CategoryStore
    let onMessage: (String) -> Void
    let onOpenTransactions: (String) -> Void

    func body(content: Content) -> some View {
        let categories = data.categories
        let byId = Dictionary(categories.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        content
            .sheet(item: $detail) { item in
                let rootType = item.type ?? item.parentId.flatMap { byId[$0] }?.parentId.flatMap { byId[$0] }?.type
                // This cycle's own spending on the item.
                let spent = data.transactions.filter { isOwnExpense($0) && $0.categoryId == item.id }
                    .reduce(0) { $0 + ownShare($1) }
                CategoryItemSheet(
                    item: item, color: categoryRootColor(rootType), cycle: cycle, spent: spent,
                    onTransactions: { detail = nil; onOpenTransactions(item.id) },
                    onEdit: { detail = nil; form = CategoryFormRequest(level: 3, parentId: item.parentId, type: item.type, editing: item) },
                    onArchive: { detail = nil; archiveTarget = item },
                    onDelete: { detail = nil; deleteTarget = item })
            }
            .sheet(item: $form) { request in
                CategoryFormSheet(request: request, cycle: cycle, onCancel: { form = nil }) { typed, type in
                    let outcome: SaveOutcome
                    if let editing = request.editing {
                        outcome = try await store.updateCategory(id: editing.id, fields: categoryEditFields(typed, cycle))
                        await finish(outcome, "Category updated.")
                    } else {
                        outcome = try await store.addCategory(uid: uid, fields: categoryCreateFields(
                            typed, level: request.level, parentId: request.parentId, type: type, cycle))
                        await finish(outcome, "Category created.")
                    }
                    form = nil
                }
            }
            .sheet(item: $archiveTarget) { target in
                ArchiveCategorySheet(target: target, onCancel: { archiveTarget = nil }) {
                    let outcome = try await store.setCategoryArchived(uid: uid, id: target.id, name: target.name, archived: !target.archived)
                    archiveTarget = nil
                    await finish(outcome, target.archived ? "Unarchived \(target.name)." : "Archived \(target.name).")
                }
            }
            .sheet(item: $deleteTarget) { target in
                DeleteCategorySheet(
                    target: target, categories: categories,
                    countLinked: { try await store.countCategoryTransactions(uid: uid, categoryId: target.id) },
                    onViewLinked: { deleteTarget = nil; onOpenTransactions(target.id) },
                    onCancel: { deleteTarget = nil }) {
                    let outcome = try await store.deleteCategory(id: target.id)
                    deleteTarget = nil
                    await finish(outcome, "Category deleted.")
                }
            }
    }

    /// Says what happened, then reads the categories again.
    private func finish(_ outcome: SaveOutcome, _ saved: String) async {
        switch outcome {
        case .saved: onMessage(saved)
        case .queued: onMessage("Saved on this phone. It will sync when you're back online.")
        }
        if let m = await home.refresh(uid: uid) { onMessage(m) }
    }
}
