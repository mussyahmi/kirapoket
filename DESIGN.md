# DESIGN.md

Read this before any change someone will see, on web, Android or iOS. It says
what KiraPoket should feel like and the rules that follow from that. Exact
values live elsewhere, so this file never goes out of date with them:

| Question | Where |
|---|---|
| Which feel, which rule | this file |
| Which value (spacing, type size, radius, shadow, colour) | web: the `── Systems ──` block and the tokens in `src/app/globals.css`, generated into `fixtures/tokens.json`; Android: `android/app/src/main/kotlin/my/kirapoket/app/Theme.kt`; iOS: `ios/KiraPoket/UI/Theme.swift` |
| Which arrangement (detail sheet, confirm dialog, button row, empty state) | `docs/ui-patterns.md` |

This file names rules, not values. If a number here ever disagrees with
those files, the files win.

Where this file and a screen disagree, the screen is wrong. If a change
needs to break a rule, change this file first, with the owner's agreement,
in the same commit. Never drift quietly.

---

## Goal

Look and feel like a winner. Follow what users of money apps already
expect, and stand out on one or two things only.

## Genre: quiet, data-led, warm

Chosen on 2026-12-05 from a study of 11 winning finance apps (Copilot,
Monarch, YNAB, Emma, Simplifi, Pocket Clear and others). The study's notes
are kept off the repo, in `~/Desktop/KiraPoket-pesaing/`.

- **Data-led.** Every screen answers one question first, and Home's is
  *how much is left until payday?* One number, then the bar that shows the
  pace. The salary cycle is what KiraPoket has that the others don't, so it
  leads.
- **Quiet.** Calm, flat, one accent. Nothing shouts. People open this app
  when money is tight; the screen should lower the stress, not add to it.
- **Warm.** The rounded Nunito type, the orange, the warm off-white page and
  the kind words. This is what keeps quiet from turning cold and corporate,
  and what keeps it from looking like a copy of Copilot.

### Each screen answers one question first

The answer is the largest, first thing on the screen; everything else
supports it.

| Screen | Its question |
|---|---|
| Home | How much is left until payday? |
| Transactions | Where did my money go? |
| Accounts | How much do I have, and where? |
| Budget | Which category is running out? |
| Categories | How is my money organised? |
| Debts | How much do I still owe, and to whom? |

A new screen states its question before it is designed.

**What KiraPoket is not:**
- Not loud like Pennies or Cash App: no big colour blocks, confetti or mascot.
- Not a dashboard of ten equal charts like Money Lover.
- Not a bank's grey form.

### Where we stand out (keep these)
1. The payday cycle at the centre: every number runs salary day to salary
   day, not the calendar month.
2. Made for Malaysia: RM, local salary days, local habits.
3. Shared money: an expense can be paid with a partner's money, and the app
   says whose.
4. Free, no card, no setup.

### Conventions still missing (adopt when building in these areas)
1. An icon for every category (rule 5).
2. A store screenshot set in the shelf's formula: light mode, the one
   number on top, a short headline in two beats.

---

## Rules

### 1. Numbers

- The one number comes first and is the largest thing on the screen. Every
  other number is smaller, lighter or both.
- Say **left**, not spent: "RM 309 left of RM 400". Spent is the supporting
  fact, not the headline.
- Every budget gets a bar. All proportion bars are the same height (`h-2`).
- Amounts are `RM` with a space and two decimals, right-aligned in lists so
  the decimals line up.
- Amounts appear; they don't count up or roll.
- Every amount uses **tabular figures**, so digits don't jump as they
  change. Nunito's digits are all one width at every weight already (checked
  2026-12-05), so this holds on all three clients without a font feature.
  Keep it true if the font ever changes.

### 2. Colour

- **Orange is the only accent.** It marks the primary action, the current
  tab, the brand. Not decoration.
- **Green means good** (income, under budget). **Red is rare**: over budget,
  delete, an error, and expense amounts (money out, always with its −).
  Amber warns.
- Needs, Wants and Savings keep their own colours (`--cat-*`). These and the
  chart colours are the only other hues.
- **Colour never works alone.** Pair it with a word, a sign (+/−) or an icon,
  so it reads without colour too.
- **Light first.** Design and screenshot in light mode; that is what the
  store shelf sells. Dark must work and must pass the same check.
- Strong colour goes on icons, small accents and number text. **Large
  areas stay neutral**: a card or a soft tint, never a block of strong
  colour.
- In dark mode, cards are always lighter than the page, so they look raised,
  never sunken. Their edge is faint, never a bright white outline.
- No grey text on a coloured background. Pick a shade of that colour.

### 3. Type

- Nunito everywhere, on all three clients.
- Hierarchy comes from **weight and colour** before size: three text colours
  (foreground, muted, faint), two weights (normal, semibold/bold).
- Sizes come from the type scale only. No one-off sizes.
- The main number may be bold at most. Never extra-bold or black.
- Sentence case everywhere. Capitals only for tiny labels, and those get
  extra letter spacing.

### 4. Surfaces and shape

- White cards on a lightly tinted page. A card is a group; if it isn't a
  group it doesn't need a card. If a card needs a scroll of its own, it's
  two cards.
- Flat. Shadows only by elevation (`shadow-e1..e5`), chosen by where the
  thing sits, never by looks. Glass is for the floating bars only.
- Corners by role: buttons, chips, tabs and search fields are pills;
  inputs, selects and inner tiles 16px; cards 24px; dialogs and coloured
  panels 28px; sheet tops 32px. MariSolat's shapes. Never mix square and
  rounded.
- A field that filters a list (the period picker, the filter dates) sits
  with the chips and buttons beside it, so it is a pill too. 16px is for
  fields in a form.
- Cards have 20px of padding, 16px for dense lists. 16px between cards,
  24px between sections.
- Buttons by role: one solid main per screen or sheet, outline secondary,
  plain-text tertiary. Delete is red text until its own confirm, where it
  is the solid red main. In a dialog, two choices stack full width.
- Prefer space or a background change to a border.
- Outline icons, except the bottom bar's tabs: those are solid, as
  MariSolat's, with the same glyphs on all three clients. Selected is
  carried by colour and the label's weight.

### 5. Categories

- **Every category has an icon**, shown in a tinted tile beside its name.
  Eight of the eleven winners do this; it is how a list gets scanned.
- *Status: not built.* Categories have no icon field yet (`src/lib/types.ts`).
  Until it lands on all three clients, rows keep their Needs/Wants/Savings
  dot. Building it is its own piece of work.

### 6. Voice

- The app is **KiraPoket**: one word, capital K and P.
- Private. No comparing with other users, no leaderboards, and no amounts
  shared unless the user chooses to.
- Second person, plain, short. "You have RM 309 left", not "Remaining
  balance: RM 309".
- Kind about money. State the fact and the next step, never blame: "You're
  RM 40 over on Food this cycle", not "Overspent!".
- No em dashes, no exclamation marks except in a rare celebration.
- No emoji in the wording. A designed mark such as ✓ is fine; a smiley or
  🙏 in a sentence is not.
- Errors say what happened and whether anything changed: "Nothing was
  deleted. Check your connection and try again."
- English in the app. Malay where the user's own words are (category names
  they typed) and in Threads posts, which follow their own rules.

### 7. Motion

- Short and quiet: 100 to 300 ms, ease-out. Motion explains a change (a
  sheet rising, a row leaving); it never decorates.
- No bounce, confetti or bursts. A goal reached gets a gentle tick and a
  soft fill, not a celebration.
- The phone's reduce-motion setting turns it off. Only progress spinners
  keep moving.

### 8. Touch and reach

- Every control is at least 44pt (iOS) / 48dp (Android) / 44px under touch
  on web.
- One primary action per screen. Delete is secondary until the confirm
  step, where it becomes the red primary.

### 9. Parity

- Web, Android and iOS must look and behave the same. When they differ,
  **iOS leads, then Android, then web**.
- A visible change lands on Android and iOS together, and on web unless it
  is a web-only surface.
- Allowed differences, and only these:
  - native controls where the platform has its own: date and time pickers,
    switches, the share sheet;
  - icons from each platform's own set (Lucide on web, SF Symbols on iOS,
    Material on Android), picking the closest match;
  - how glass is drawn on each platform.

---

## Before you call it done

- [ ] The screen answers its one question (the table under Genre) first.
- [ ] Only orange as accent; no colour carries meaning alone.
- [ ] Every value is on the scales in `globals.css`; the arrangement matches
      `docs/ui-patterns.md`.
- [ ] The words are second person, kind, no em dashes.
- [ ] Checked in light and dark.
- [ ] Screenshotted and audited against the `refactoring-ui` skill.
- [ ] Reviewed with `/unslop-anything review` (the changed screen); fix what it finds or note why not.
- [ ] Same change on Android and iOS, or a reason it is web-only.
- [ ] Amounts in tabular figures; sentence case; no large block of strong
      colour.
- [ ] Our four ways of standing out are still intact.
- [ ] If it breaks a rule here, this file changed first, with agreement.
