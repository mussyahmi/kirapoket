# Pill Buttons and Roomier Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give KiraPoket MariSolat's shapes on all three clients: pill controls, 16px fields and tiles, 24px cards, 28px dialogs and panels, 20px card padding.

**Architecture:** Role radii are added once to the web's token source (`src/app/globals.css`), flow into `fixtures/tokens.json` through the existing generator, and Android and iOS read them from that fixture, as they already do for `lg`/`xl`/`2xl`. Each client then switches its shared parts (button, input, select, card, dialog) to the roles, and sweeps the call sites that set a corner of their own.

**Tech Stack:** Next.js + Tailwind 4 (web), Kotlin + Compose (`android/`), SwiftUI (`ios/`), Node test runner, Gradle, XCTest.

**Spec:** `docs/superpowers/specs/2026-12-29-pill-buttons-roomier-cards-design.md` (approved as written, 29 Dec 2026).

## Global Constraints

- Values, exactly: pill = full; `field` 16px; `card` 24px; `panel` 28px; `sheet` 32px. Card padding 20px, 16px for dense lists; 16px between cards; 24px between sections. Phone button height stays 44px.
- Role mapping, used by every sweep:
  - buttons, chips, tabs, segmented controls, search fields → pill
  - inputs, selects, textareas, inner tiles, cells and rows inside a card, menus and dropdown lists → `field` (16)
  - cards → `card` (24)
  - centred dialogs and coloured highlight panels (the Left this cycle hero) → `panel` (28)
  - bottom sheet top corners → `sheet` (32, unchanged)
  - circles, dots, avatars, the bars → unchanged (`full`)
- Never mix square and rounded. No new one-off radii: every corner is a role.
- Nunito, brand orange, number rules and category colours stay as they are.
- Parity: web, Android and iOS land together in one release; precedence iOS > Android > web when they disagree.
- No em dashes in user-facing copy. Never bump, commit, push or deploy without the owner's "okay commit it"; tasks commit locally only.
- One heavy build at a time on this machine (Gradle and xcodebuild never in parallel).

## Review Focus

1. A component that sets its own `rounded-lg`/`rounded-xl` and so skips the role: it stays square next to pills. Each sweep greps for leftovers.
2. Buttons inside a button group or a segmented control: pills must not leave flat inner seams; the group itself becomes the pill.
3. Cards whose children bleed to the edge (the summary hero, image-first cards): their inner corners must follow the new 24px, or a 17px corner shows inside a 24px card.
4. Dense lists (Transactions, Budget rows) must keep 16px padding; only ordinary cards grow to 20px.
5. Dark mode: rounder cards with the faint edge ring must still read as raised, not as outlines.

---

### Task 1: Role radii as tokens, in the fixture

**Files:**
- Modify: `src/app/globals.css` (`@theme inline` radius block and the `── Systems ──` Radius comment)
- Modify: `scripts/gen-token-fixtures.ts:157-163` (parse rem values as well as `calc(var(--radius) * N)`)
- Regenerate: `fixtures/tokens.json` (`npm run fixtures:tokens`)
- Test: `android/core/src/test/kotlin/my/kirapoket/core/TokensFixtureTest.kt`, `ios/KiraCore/Tests/KiraCoreTests/TokensFixtureTests.swift`

**Interfaces:**
- Produces: Tailwind classes `rounded-field`, `rounded-card`, `rounded-panel`, `rounded-sheet`; fixture keys `radius.field = 16`, `radius.card = 24`, `radius.panel = 28`, `radius.sheet = 32`.

- [ ] **Step 1: Write the failing fixture tests.** Kotlin: `` `role radii are MariSolat's` `` asserting `tokens.radius["field"] == 16.0`, `["card"] == 24.0`, `["panel"] == 28.0`, `["sheet"] == 32.0`. Swift: `testRoleRadiiAreMariSolats` with the same four values.
- [ ] **Step 2: Run them, expect FAIL** (`cd android && ./gradlew :core:test`; `cd ios/KiraCore && swift test --filter TokensFixture`): missing keys.
- [ ] **Step 3: Add the tokens** in `@theme inline`: `--radius-field: 1rem; --radius-card: 1.5rem; --radius-panel: 1.75rem; --radius-sheet: 2rem;`. Extend the generator's regex with a `([\d.]+)rem` alternative (value × 16). Rewrite the Systems Radius comment as the role table from Global Constraints. Run `npm run fixtures:tokens`.
- [ ] **Step 4: Run both fixture tests and `npm test`, expect PASS.**
- [ ] **Step 5: Commit** `feat(tokens): role radii field/card/panel/sheet`.

### Task 2: Web

**Files:**
- Modify: `src/components/ui/button.tsx` (base and every size: `rounded-lg` → `rounded-full`), `input.tsx`, `select.tsx`, `textarea.tsx` if present (`rounded-lg` → `rounded-field`; select's popup list → `rounded-field`), `card.tsx` (`rounded-xl` → `rounded-card`, inner `rounded-t-xl`/`rounded-b-xl` → `-card`, `py-4`/`px-4`/`p-4` → 5, `size=sm` keeps 4), `dialog.tsx` (centred popup `rounded-xl` → `rounded-panel`; sheet stays 32), `dropdown-menu.tsx`/`popover.tsx` if present (→ `rounded-field`), the summary hero in `src/components/dashboard/CycleSummaryCard.tsx`.
- Sweep: every remaining `rounded-lg|rounded-xl|rounded-2xl` under `src/` mapped by the Global Constraints table.
- Modify: `DESIGN.md` §4 (the spec's "Proposed DESIGN.md §4 text", verbatim), `docs/ui-patterns.md` (dialog two-button stack).

- [ ] **Step 1: Shared parts.** Switch the components above to the roles. Dense lists (Transactions rows, Budget rows) that use `Card` get `size="sm"` or an explicit `p-4` so they keep 16px.
- [ ] **Step 2: Sweep.** `grep -rn "rounded-\(lg\|xl\|2xl\)" src` and map each hit; record any hit left unchanged with a one-line reason in the commit message.
- [ ] **Step 3: Verify.** `npx tsc --noEmit`, `npm test`, `npm run build` all pass; `grep -rn "rounded-\(lg\|xl\|2xl\)" src` returns only the hits recorded in Step 2. Screenshot Home, Transactions, Budget, Debts, Accounts, Categories, Settings and a dialog in light and dark (dev server, a throwaway signed-out page rendering the shared parts if sign-in blocks a page) and audit against refactoring-ui.
- [ ] **Step 4: DESIGN.md and ui-patterns.md** updated.
- [ ] **Step 5: Commit** `feat(web): pill controls, 16px fields, 24px cards, 28px dialogs, 20px card padding`.

### Task 3: Android

**Files:**
- Modify: `android/app/src/main/kotlin/my/kirapoket/app/Theme.kt:194-199` (shapes: small → `field`, medium → `card`, large → `panel`; a `Pill` shape constant for buttons), `ui/KiraCard.kt` (`card` radius, padding 20dp, a dense variant at 16dp), the shared button composables (Material `Button`/`OutlinedButton` shape via theme or one `kiraButton` wrapper).
- Sweep: the 30 `RoundedCornerShape(` call sites under `android/app/src/main/kotlin`, mapped by the Global Constraints table; the sheet's 32dp `SheetShape` stays.

- [ ] **Step 1: Theme shapes and KiraCard** read the new fixture roles (`tokens.radiusDp("field")` etc.).
- [ ] **Step 2: Buttons and chips** to `CircleShape`/pill; segmented controls as one pill.
- [ ] **Step 3: Sweep** the call sites; dense lists use the dense KiraCard.
- [ ] **Step 4: Verify.** `cd android && ./gradlew build` passes (compile, lint, tests). Screenshot every tab and page on the Infinix in light and dark if connected (`adb shell cmd uimode night no`, then `night yes` to restore); else note it as unseen.
- [ ] **Step 5: Commit** `feat(android): MariSolat shapes and card padding`.

### Task 4: iOS

**Files:**
- Modify: `ios/KiraPoket/UI/Theme.swift:35-42` (`cardRadius` → `radius("card")`; add `fieldRadius`, `panelRadius`), `UI/KiraCard.swift` (radius, padding 20, dense variant 16), button styles and chips (Capsule), `UI/Toast.swift` if it uses `xl`.
- Sweep: the 30 `cornerRadius:` call sites under `ios/KiraPoket`, mapped by the Global Constraints table.

- [ ] **Step 1: Theme radii and KiraCard.**
- [ ] **Step 2: Buttons, chips, segmented controls** to `Capsule()`.
- [ ] **Step 3: Sweep** the call sites.
- [ ] **Step 4: Verify.** `export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer; cd ios && xcodegen generate && (cd KiraCore && swift test)`, then a simulator build; screenshot Home, Transactions, Debts, Budget, Accounts, Categories and the profile sheet in demo mode (`-KiraDemo`), light and dark.
- [ ] **Step 5: Commit** `feat(ios): MariSolat shapes and card padding`.

### Task 5: Release check

- [ ] Light and dark screenshots from all three side by side for Home and one dialog; any mismatch is fixed in the client that lags (precedence iOS > Android > web).
- [ ] Hand to the owner for "okay commit it" (release skill: What's new line, version for the day, push, deploy).
