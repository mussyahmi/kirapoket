# Pill buttons and roomier cards (MariSolat batch 3+4)

Status: draft for the owner's approval, 29 Dec 2026. Nothing is built.

## Why

MariSolat is the UI/UX reference on all three clients. Its controls are
pills and its cards are rounder and roomier; KiraPoket's are square-ish
(`lg`, 12px) and tight (16px padding). Side by side, the two apps read as
different families, which the owner has noticed on the dialogs, the profile
sheet and the bars. The top bar, sheet, bottom bar, wash and the two
feedback/coffee dialogs already match. This is the rest of the shape.

## What changes

### Corners (DESIGN.md §4, "Corners by role")

| Element | Now | Proposed (MariSolat's) |
|---|---|---|
| Buttons, chips, tabs, segmented controls, search fields | `lg`, 12px | **Full pill** |
| Inputs and selects (text fields, dropdowns, the amount field) | `lg`, 12px | **16px** |
| Inner tiles (the Income / Expenses tiles, rows inside a card) | `lg`, 12px | **16px** |
| Cards | `xl`, ~17px | **24px** |
| Centred dialogs, coloured highlight panels (the Left this cycle hero) | `2xl`, ~22px | **28px** |
| Bottom sheet top corners | 32px | 32px (already MariSolat's) |
| Menus and dropdown lists | `lg`, 12px | 16px |

"Never mix square and rounded" stays.

### Room (DESIGN.md §4, new line)

| | Now | Proposed (MariSolat's) |
|---|---|---|
| Card padding | 16px | **20px**; 16px kept for dense rows (transaction and budget lists) |
| Gap between cards | 16px | 16px (unchanged) |
| Gap between sections | 16 to 24px | **24px** |
| Main button height on phones | 44px | 44px (unchanged; the touch floor) |

### Buttons (DESIGN.md §4, new table, MariSolat's roles)

| Role | Look | How many |
|---|---|---|
| Main | Solid brand orange | One per screen or sheet |
| Secondary | Outline, brand-coloured border | Any |
| Tertiary | Plain text | Any |
| Delete, in a list or sheet | Red text, not solid | One |
| Delete, inside its own confirm | Solid red | One |

Two-button choices in a dialog stack full width, main on top, as the
Give feedback dialog now does.

## Proposed DESIGN.md §4 text

Replace the "Corners by role" line with:

> - Corners by role: buttons, chips, tabs and search fields are pills;
>   inputs, selects and inner tiles 16px; cards 24px; dialogs and coloured
>   panels 28px; sheet tops 32px. MariSolat's shapes. Never mix square and
>   rounded.
> - Cards have 20px of padding, 16px for dense lists. 16px between cards,
>   24px between sections.
> - Buttons by role: one solid main per screen or sheet, outline secondary,
>   plain-text tertiary. Delete is red text until its own confirm, where it
>   is the solid red main. In a dialog, two choices stack full width.

## How it lands

- **Tokens first, one place per client**, so most of it is a value change:
  - Web: `--radius` stays 12px for anything not named; new role tokens
    (`rounded-control` pill, `rounded-field` 16, `rounded-card` 24,
    `rounded-panel` 28) in the `── Systems ──` block, then `Button`,
    `Input`, `Select`, `Card` and `DialogContent` switched to them.
    About 144 `rounded-lg` and 77 `rounded-xl` uses get checked; most are
    inside those components or inherit from them.
  - Android: `Theme.kt` shapes and `KiraCard`; buttons through one
    shared shape.
  - iOS: `KiraTheme` radii, `KiraCard`, and the button styles.
  - `fixtures/tokens.json` gains the new radii so Android and iOS are
    tested against the same numbers.
- **One release, all three clients together**, after screenshots of every
  page in light and dark on each.
- `docs/ui-patterns.md` updated for the dialog button stack.

## What stays KiraPoket's own

- Nunito, not MariSolat's Plus Jakarta and Fraunces.
- The brand orange; no per-row icon colours (colour stays for money and
  categories).
- Number rules, category colours, voice.

## Open questions for the owner

1. **Inputs at 16px or pills too?** MariSolat keeps text fields at 16px
   and only search fields as pills. Recommended: follow MariSolat.
2. **Roomier cards on Home too?** 20px padding makes the Home summary
   about 8px taller. Recommended: yes; dense lists keep 16px.
3. **All at once, or buttons first?** Recommended: all at once, because
   pill buttons inside 17px cards look mismatched for a release.
