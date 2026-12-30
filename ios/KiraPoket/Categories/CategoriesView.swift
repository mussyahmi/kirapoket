import KiraCore
import SwiftUI

/// The website's Categories page (`src/app/(app)/categories/page.tsx`), all of
/// it, as Android's CategoriesScreen: the Needs / Wants / Savings tree with
/// budget subtotals, an item's detail sheet, add and edit, archive, delete
/// with the website's refusals, and reordering by the grip. What is allowed
/// and what a save writes come from KiraCore's CategoryRules, held to the same
/// fixture as the website, so a save here writes the document the website would.
///
/// Writes go straight to Firestore; Home's data is then read again, which is
/// where this screen's categories come from.
struct CategoriesView: View {
    let home: HomeModel
    let uid: String
    let store: CategoryStore
    let onMessage: (String) -> Void
    /// An item's Transactions, all time, as the website's `/transactions?category=`.
    let onOpenTransactions: (String) -> Void
    /// The "‹ Home" link above the title.
    var back: BackLink?

    @State private var showArchived = false
    // Roots open by default, groups closed, as on the website.
    @State private var closedRoots: Set<String> = []
    @State private var openGroups: Set<String> = []
    @State private var detail: KiraCore.Category?
    @State private var form: CategoryFormRequest?
    @State private var archiveTarget: KiraCore.Category?
    @State private var deleteTarget: KiraCore.Category?
    private let space = KiraTheme.spacing

    var body: some View {
        if let data = home.state.data, let cycle = home.state.cycle {
            page(data, cycle)
        } else {
            HomeView(model: home, uid: uid, onMessage: onMessage)
        }
    }

    private func page(_ data: CycleData, _ cycle: CycleRange) -> some View {
        let categories = data.categories
        let subtotals = categorySubtotals(categories, cycle)
        let order = ["needs": 0, "wants": 1, "savings": 2]
        let roots = categories.filter { $0.level == 1 }.sorted { (order[$0.type ?? ""] ?? 9) < (order[$1.type ?? ""] ?? 9) }
        func childrenOf(_ parentId: String, _ level: Int) -> [KiraCore.Category] {
            categories.filter { $0.level == level && $0.parentId == parentId && (showArchived || !$0.archived) }
                .sorted { ($0.sortOrder ?? 0) < ($1.sortOrder ?? 0) }
        }
        // This cycle's own spending per item, for the detail sheet.
        var spentByItem: [String: Double] = [:]
        for tx in data.transactions where isOwnExpense(tx) {
            if let id = tx.categoryId { spentByItem[id, default: 0] += ownShare(tx) }
        }
        let byId = Dictionary(categories.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })

        return KiraScroll {
            VStack(alignment: .leading, spacing: space.md) {
                PageTitle("Categories", back: back)
                if roots.isEmpty {
                    EmptyCategories { form = CategoryFormRequest(level: 1, parentId: nil, type: "needs") }
                }
                ForEach(roots) { root in
                    let groups = childrenOf(root.id, 2)
                    let color = categoryRootColor(root.type)
                    RootCard(root: root, subtotal: subtotals[root.id] ?? 0, open: !closedRoots.contains(root.id),
                             onToggle: { withAnimation(KiraTheme.quick) { closedRoots.formSymmetricDifference([root.id]) } },
                             onAdd: { form = CategoryFormRequest(level: 2, parentId: root.id, type: root.type) }) {
                        let allArchived = groups.isEmpty && categories.contains { $0.level == 2 && $0.parentId == root.id && $0.archived }
                        if allArchived {
                            EmptyLine(text: "Everything here is archived.", action: "Show archived") { showArchived = true }
                        } else if groups.isEmpty {
                            EmptyLine(text: "No subcategories.", action: "Add one") {
                                form = CategoryFormRequest(level: 2, parentId: root.id, type: root.type)
                            }
                        }
                        Reorderable(items: groups, onReorder: reorder) { group, grip in
                            let items = childrenOf(group.id, 3)
                            let isOpen = openGroups.contains(group.id)
                            GroupRow(group: group, color: color, subtotal: subtotals[group.id] ?? 0,
                                     hasItems: !items.isEmpty, open: isOpen, grip: grip,
                                     onToggle: { withAnimation(KiraTheme.quick) { openGroups.formSymmetricDifference([group.id]) } },
                                     onAddItem: { form = CategoryFormRequest(level: 3, parentId: group.id, type: root.type) },
                                     onRename: { form = CategoryFormRequest(level: 2, parentId: group.parentId, type: group.type, editing: group) },
                                     onArchive: { archiveTarget = group },
                                     onDelete: { deleteTarget = group })
                            if isOpen && !items.isEmpty {
                                Reorderable(items: items, gripSize: { _ in 14 }, onReorder: reorder) { item, itemGrip in
                                    ItemRow(item: item, cycle: cycle, grip: itemGrip) { detail = item }
                                }
                                .padding(.leading, space.md)
                                .overlay(alignment: .leading) { color.opacity(0.4).frame(width: 2) }
                                .padding(.leading, 30)
                            }
                        }
                    }
                }
                // Last, the least-used control, and only once something is archived.
                if categories.contains(where: \.archived) {
                    Button { withAnimation(KiraTheme.quick) { showArchived.toggle() } } label: {
                        Label(showArchived ? "Hide archived" : "Show archived", systemImage: "archivebox")
                            .font(KiraTheme.font("sm", .medium)).muted()
                            .frame(minHeight: KiraTheme.touchTarget)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, space.lg)
            .padding(.top, space.sm)
            .padding(.bottom, space.xl)
            .opacity(home.state.refreshing ? 0.6 : 1)
        }
        .foregroundStyle(KiraTheme.color("foreground"))
        .background(KiraTheme.color("background").ignoresSafeArea())
        .refreshable { if let m = await home.refresh(uid: uid) { onMessage(m) } }
        .sheet(item: $detail) { item in
            let rootType = item.type ?? item.parentId.flatMap { byId[$0] }?.parentId.flatMap { byId[$0] }?.type
            CategoryItemSheet(
                item: item, color: categoryRootColor(rootType), cycle: cycle, spent: spentByItem[item.id] ?? 0,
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
        #if DEBUG
        .task {
            // The screen tour: an item's sheet, the edit form, the delete check.
            let items = categories.filter { $0.level == 3 && $0.budget != nil }
            if CommandLine.arguments.contains("-KiraCategoryItem") { detail = items.first }
            if CommandLine.arguments.contains("-KiraCategoryEdit"), let item = items.first {
                form = CategoryFormRequest(level: 3, parentId: item.parentId, type: item.type, editing: item)
            }
            if CommandLine.arguments.contains("-KiraCategoryDelete") { deleteTarget = items.first }
        }
        #endif
    }

    /// Says what happened, then reads the categories again.
    private func finish(_ outcome: SaveOutcome, _ saved: String) async {
        switch outcome {
        case .saved: onMessage(saved)
        case .queued: onMessage("Saved on this phone. It will sync when you're back online.")
        }
        if let m = await home.refresh(uid: uid) { onMessage(m) }
    }

    private func reorder(_ ids: [String]) {
        Task {
            do {
                _ = try await store.reorderCategories(ids)
                if let m = await home.refresh(uid: uid) { onMessage(m) }
            } catch {
                onMessage("Couldn't save the new order. Try again.")
            }
        }
    }
}

/// What the add/edit sheet is for: where the category goes, or which one it edits.
struct CategoryFormRequest: Identifiable {
    let level: Int
    let parentId: String?
    let type: String?
    var editing: KiraCore.Category? = nil
    var id: String { editing.map { "edit-\($0.id)" } ?? "add-\(level)-\(parentId ?? "")" }
}

/// needs, wants, savings: the web's l1Color, the neutral dot otherwise.
func categoryRootColor(_ type: String?) -> Color {
    switch type {
    case "needs": KiraTheme.color("cat-needs")
    case "wants": KiraTheme.color("cat-wants")
    case "savings": KiraTheme.color("cat-savings")
    default: KiraTheme.color("muted-foreground")
    }
}

// ── The tree ───────────────────────────────────────────────────────────────

private struct RootCard<Content: View>: View {
    let root: KiraCore.Category
    let subtotal: Double
    let open: Bool
    let onToggle: () -> Void
    let onAdd: () -> Void
    @ViewBuilder var content: Content
    private let space = KiraTheme.spacing

    var body: some View {
        let color = categoryRootColor(root.type)
        KiraCard(padding: 0) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 0) {
                    Button(action: onToggle) {
                        HStack(spacing: space.sm) {
                            Image(systemName: "chevron.down").font(.system(size: 12, weight: .semibold)).muted()
                                .rotationEffect(.degrees(open ? 0 : -90))
                            // The website's pill: the root's name in caps on its tint.
                            Text(root.name.uppercased()).font(KiraTheme.font("xs", .semibold)).tracking(0.4)
                                .foregroundStyle(color)
                                .padding(.horizontal, space.sm).padding(.vertical, 2)
                                .background(color.opacity(0.14), in: Capsule())
                            if subtotal > 0 {
                                Text("· \(formatRinggit(subtotal))").font(KiraTheme.font("xs")).italic().muted()
                            }
                            Spacer(minLength: 0)
                        }
                        .frame(minHeight: KiraTheme.touchTarget)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(open ? "Collapse \(root.name)" : "Expand \(root.name)")
                    Button(action: onAdd) {
                        Image(systemName: "plus").font(.system(size: 14, weight: .medium)).muted()
                            .frame(width: KiraTheme.touchTarget, height: KiraTheme.touchTarget)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Add subcategory to \(root.name)")
                }
                .padding(.leading, space.lg).padding(.trailing, space.xs)
                .frame(minHeight: 52)
                if open {
                    Divider().overlay(KiraTheme.color("foreground").opacity(0.08))
                    VStack(alignment: .leading, spacing: 0) { content }
                        .padding(space.xs)
                }
            }
        }
    }
}

private struct GroupRow: View {
    let group: KiraCore.Category
    let color: Color
    let subtotal: Double
    let hasItems: Bool
    let open: Bool
    let grip: Grip
    let onToggle: () -> Void
    let onAddItem: () -> Void
    let onRename: () -> Void
    let onArchive: () -> Void
    let onDelete: () -> Void
    private let space = KiraTheme.spacing

    var body: some View {
        let actions = categoryActions(group)
        HStack(spacing: 0) {
            grip
            Button(action: onToggle) {
                HStack(spacing: space.sm) {
                    Circle().fill(color).frame(width: 6, height: 6)
                    Image(systemName: "chevron.down").font(.system(size: 11, weight: .semibold)).muted()
                        .rotationEffect(.degrees(open ? 0 : -90))
                        .opacity(hasItems ? 1 : 0)
                    Text(group.name).font(KiraTheme.font("sm", .medium)).lineLimit(1)
                    if group.archived { ArchivedTag() }
                    if subtotal > 0 {
                        Text("· \(formatRinggit(subtotal))").font(KiraTheme.font("xs")).italic().muted().lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }
                .frame(minHeight: KiraTheme.touchTarget)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if actions.addItem || actions.rename {
                Menu {
                    if actions.addItem { Button("Add item", systemImage: "plus", action: onAddItem) }
                    if actions.rename { Button("Rename", systemImage: "pencil", action: onRename) }
                    if actions.archive {
                        Button(group.archived ? "Unarchive" : "Archive",
                               systemImage: group.archived ? "arrow.uturn.backward" : "archivebox", action: onArchive)
                    }
                    if actions.delete {
                        Divider()
                        Button("Delete", systemImage: "trash", role: .destructive, action: onDelete)
                    }
                } label: {
                    Image(systemName: "ellipsis").font(.system(size: 14, weight: .medium)).muted()
                        .frame(width: KiraTheme.touchTarget, height: KiraTheme.touchTarget)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("More for \(group.name)")
            }
        }
        .opacity(group.archived ? 0.6 : 1)
    }
}

private struct ItemRow: View {
    let item: KiraCore.Category
    let cycle: CycleRange
    let grip: Grip
    let onOpen: () -> Void
    private let space = KiraTheme.spacing

    var body: some View {
        HStack(spacing: 0) {
            grip
            Button(action: onOpen) {
                HStack(spacing: space.sm) {
                    Text(item.name).font(KiraTheme.font("sm")).muted().lineLimit(1)
                    if item.archived { ArchivedTag() }
                    if item.budget != nil {
                        Text("· \(formatRinggit(effectiveCatBudget(item, cycle)))").font(KiraTheme.font("xs")).muted().lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }
                .frame(minHeight: KiraTheme.touchTarget)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .opacity(item.archived ? 0.6 : 1)
    }
}

private struct ArchivedTag: View {
    var body: some View {
        Text("ARCHIVED").font(KiraTheme.font("xs", .medium)).tracking(0.4).muted()
    }
}

private struct EmptyLine: View {
    let text: String
    let action: String
    let onAction: () -> Void

    var body: some View {
        HStack(spacing: 4) {
            Text(text).muted()
            Button("\(action).", action: onAction).fontWeight(.medium).buttonStyle(.plain)
        }
        .font(KiraTheme.font("xs"))
        .padding(.horizontal, KiraTheme.spacing.md)
        .frame(minHeight: KiraTheme.touchTarget)
    }
}

private struct EmptyCategories: View {
    let onAdd: () -> Void
    private let space = KiraTheme.spacing

    var body: some View {
        VStack(spacing: space.lg) {
            Image(systemName: "tag").font(.system(size: 26, weight: .medium))
                .foregroundStyle(KiraTheme.color("primary"))
                .frame(width: 64, height: 64)
                .background(KiraTheme.color("primary").opacity(0.1), in: Circle())
            Text("No categories yet").font(KiraTheme.font("base", .semibold))
            Text("Categories sort your spending into Needs, Wants, and Savings, and are where budgets are set.")
                .font(KiraTheme.font("sm")).muted().multilineTextAlignment(.center)
                .padding(.horizontal, space.xl)
            Button(action: onAdd) {
                Label("Add categories", systemImage: "plus").font(KiraTheme.font("sm", .semibold))
                    .foregroundStyle(KiraTheme.color("primary-foreground"))
                    .padding(.horizontal, space.lg)
                    .frame(minHeight: KiraTheme.touchTarget)
            }
            .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).tint(KiraTheme.color("primary"))
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, space.xxxl)
    }
}

// ── Reordering ─────────────────────────────────────────────────────────────

/// The grip a row is dragged by: drawn 28pt wide, the full row tall.
struct Grip: View {
    let size: CGFloat
    let gesture: AnyGesture<Void>

    var body: some View {
        Image(systemName: "line.3.horizontal").font(.system(size: size - 2, weight: .medium))
            .foregroundStyle(KiraTheme.color("muted-foreground").opacity(0.7))
            .frame(width: 28, height: KiraTheme.touchTarget)
            .contentShape(Rectangle())
            .highPriorityGesture(gesture)
            .accessibilityLabel("Drag to reorder")
    }
}

/// Siblings that can be put in a new order by dragging their grip, as the
/// website's grip handles do and Android's Reorderable. The list shuffles
/// under the finger; the order is saved once, on release, as `sortOrder` 0..n.
struct Reorderable<Item: Identifiable & Equatable, Row: View>: View where Item.ID == String {
    let items: [Item]
    var gripSize: (Item) -> CGFloat = { _ in 16 }
    let onReorder: ([String]) -> Void
    @ViewBuilder let row: (Item, Grip) -> Row

    @State private var order: [Item]?
    @State private var dragging: String?
    @State private var offset: CGFloat = 0
    /// How far the rows have moved under the finger since the drag began.
    @State private var shifted: CGFloat = 0
    @State private var heights: [String: CGFloat] = [:]

    var body: some View {
        let shown = order ?? items
        VStack(alignment: .leading, spacing: 0) {
            ForEach(shown) { c in
                VStack(alignment: .leading, spacing: 0) {
                    row(c, Grip(size: gripSize(c), gesture: drag(c.id)))
                }
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { heights[c.id] = $0 }
                .offset(y: dragging == c.id ? offset : 0)
                .opacity(dragging == c.id ? 0.6 : 1)
                .zIndex(dragging == c.id ? 1 : 0)
            }
        }
        // A new list from the server replaces whatever was dragged.
        .onChange(of: items.map(\.id)) { order = nil }
    }

    private func drag(_ id: String) -> AnyGesture<Void> {
        AnyGesture(DragGesture(minimumDistance: 2, coordinateSpace: .global)
            .onChanged { value in
                if dragging == nil { dragging = id; shifted = 0; order = order ?? items }
                guard var list = order, let i = list.firstIndex(where: { $0.id == id }) else { return }
                offset = value.translation.height - shifted
                if i + 1 < list.count, offset > (heights[list[i + 1].id] ?? 0) / 2 {
                    shifted += heights[list[i + 1].id] ?? 0
                    list.swapAt(i, i + 1)
                } else if i > 0, offset < -(heights[list[i - 1].id] ?? 0) / 2 {
                    shifted -= heights[list[i - 1].id] ?? 0
                    list.swapAt(i, i - 1)
                }
                offset = value.translation.height - shifted
                order = list
            }
            .onEnded { _ in
                dragging = nil; offset = 0; shifted = 0
                if let list = order, list.map(\.id) != items.map(\.id) { onReorder(list.map(\.id)) }
            }
            .map { _ in })
    }
}
