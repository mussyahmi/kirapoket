# Categories on the phones: design

Date: 2026-12-11. Status: approach chosen by the owner (option 1, everything in
one release); this document awaits approval. All-time category list decided 2026-12-11.

## Intent

The owner's rule: the phone apps tally with the website and have whatever it
has, editing included. "View only, editing stays on the website" is not
parity. The website's Categories page is the one screen the phones lack
entirely, so Android and iPhone get the whole of it: the tree and every action
on it.

## Goals

The website's `/categories` page (`src/app/(app)/categories/page.tsx`) on
Android and iPhone, the same behaviour, in one release:

1. **The tree.** Needs, Wants, Savings cards in that order. Each card's header
   carries its pill and its budget subtotal (`· RM x.xx`, hidden at 0) and
   folds open and shut, open by default. Under it, subcategories (level 2) in
   `sortOrder`, each with its dot, a chevron when it has items, its name, an
   "Archived" tag when archived, and its subtotal. A subcategory opens to show
   its items (level 3), closed by default: name, "Archived" tag, budget for
   this cycle (`effectiveCatBudget`).
2. **Item detail sheet.** Tapping an item opens the detail sheet the website
   shows: the identity tile, the detail rows (Left / Over by / Spent with the
   meter, the budget "of", the per-day line, due day, note, links), then
   Transactions (primary) and Edit (secondary), and below a line Archive or
   Unarchive and Delete as tertiary text. Transactions opens the phone
   Transactions screen showing that category's transactions from **all time**,
   as the website's `/transactions?category=<id>` does (owner's decision,
   2026-12-11). The phones today hold only this cycle and the last, so this
   needs a new query (`userId` + `categoryId`, newest first) on both phones, a
   mode on the Transactions screen that says it is showing all time for one
   category and clears back to the normal list, and a composite index
   (`transactions`: `userId`, `categoryId`, `date` desc) in
   `firestore.indexes.json`, deployed with the release.
3. **Subcategory menu.** Add item (not under Money Lent), and for any
   subcategory but Debt Repayment and Money Lent: Rename, Archive/Unarchive,
   Delete.
4. **Add on a card header.** The `+` on each Needs/Wants/Savings header adds a
   subcategory under it.
5. **Add and edit form.** Name for every level. Items also get the budget
   (Whole cycle / Per day, with the weekday picker and its Every day, Weekdays,
   Weekends presets and its cycle total), due day (1 to 31), note, and links
   (add, edit, remove). The same validation and messages as the website:
   name required; budget a number 0 or more; due day 1 to 31; per day needs at
   least one day. The same payload: per-day saves `budgetWeekdays` sorted and
   `budgetDays` counted for this cycle; clearing a field deletes it; editing
   clears `budgetSelectedDates`. Level-1 names cannot be changed.
6. **Archive and unarchive** with the website's confirm sheet and copy,
   including "Everything inside it goes too." for a subcategory. Writes an
   `activities` entry, `category_archive`, as the website does.
7. **Delete** with the website's confirm sheet. Blocked, with the website's
   wording, for the two system subcategories, a subcategory with items in it,
   and an item with transactions linked; a blocked item offers "View linked
   transactions", which opens the same all-time list.
8. **Reorder** subcategories within their card and items within their
   subcategory by dragging (long-press on the phones), saved as `sortOrder`
   0..n across the siblings.
9. **Show archived.** Offered last on the screen, only when something is
   archived; archived rows are hidden until it is on. A card whose every
   subcategory is archived says "Everything here is archived. Show archived."
   A card with none at all says "No subcategories. Add one."
10. **Empty state.** No categories: the website's icon, "No categories yet",
    its line, and Add categories.
11. **Way in.** The profile menu, beside Accounts and Budget, on both phones.

## Shared rules first (one source, three clients)

The rules that decide what is allowed move out of the page into
`src/lib/categoryRules.ts`, with cases in `fixtures/money.json` read by the web
tests, `android/core` and `ios/KiraCore`:

- `PROTECTED_GROUPS` (Debt Repayment, Money Lent) and `AUTO_ITEM_GROUPS`
  (Money Lent), and `canAddItem`, `canRename`, `canArchive`, `canDelete` per
  category.
- `deleteBlockReason(target, categories, linkedTxCount)`, returning the
  website's exact sentence or none.
- `categorySubtotals`: group subtotal = sum of its active items'
  `effectiveCatBudget`; card subtotal = sum of its active groups' subtotals.
- `validateCategoryForm` and `categoryPayload`: the form's checks and the
  fields written, so a phone save and a website save of the same form write
  the same document.

The website page is changed to call these, with no visible change.

## Calls I made (correct any)

- **Linked-transaction count comes from Firestore, on all three clients.** The
  website counts only the transactions it has loaded (the newest 500), so an
  item used only in older transactions can be deleted. The phones load only
  the cycle, so they could not use the website's way at all. All three run a
  count query (`userId` and `categoryId`) when the delete sheet opens. This
  fixes the website quietly.
- **The phone Category model grows** `note`, `links`, `color`, `archived` (the
  phones now carry archived as a separate set of ids) and the repositories
  gain add, update (with field deletes), delete, reorder and archive, each
  refreshing the loaded data after it saves.
- **No headline.** DESIGN.md says Categories answers "How is my money
  organised?", but the website has no headline yet. Adding one is a design
  change for all three clients and is left for later, not mixed into a parity
  release.
- **Empty state copies the website's.** The phones never seed the default
  categories (the website does on sign-in; the phones' expense form says "Add
  them on the website first"), so the empty state is rare. Seeding on the
  phones is a separate sign-up parity gap, noted for later.
- **`color` is carried but not edited.** The website writes it back unchanged
  and has no control for it; the phones do the same.
- **Native controls** for the sheets, the menu and dragging, following each
  phone's existing screens (Debts and Budget), as the parity rule allows.

## Non-goals

- Editing on the phone Budget and Accounts screens. That is the next parity
  gap, a separate piece of work.
- Category icons (design batch 4).
- Adding level-1 categories outside the empty state. The website does not
  offer it either.

## Anti-goals

- A phone save that writes a different document from the website's for the
  same form.
- Deleting something the website would refuse to delete.
- Real data in screenshots: demo account only.

## Constraints

- Every change lands on Android and iPhone in the same pass, with
  `src/lib`, `android/core` and `ios/KiraCore` held to the same fixtures
  (CLAUDE.md).
- DESIGN.md and docs/ui-patterns.md for every screen. Each screen is
  screenshotted in light and dark and audited before it is called done.
- Writes are tested on the demo account only.
- Firestore rules: categories are already written by the website. The new
  index ships with `firebase deploy --only hosting,firestore`; the delete
  check's count query uses the same fields.

## Left to the builder

The layout inside the native sheets, how dragging is done on each phone, the
loading and error states (following the Budget and Accounts screens), and the
order of the work.
