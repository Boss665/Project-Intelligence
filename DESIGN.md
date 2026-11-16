# Design

The student app and admin panel share one look: **midnight black, silver, and one green signal.** Every colour lives as a token in `src/app/globals.css`; components only ever use the token names (`bg-panel`, `text-muted`, `bg-accent` and so on).

## The one rule

**Green means "you can press this" or "this is live".** Nothing else is green.

| Green is used for | Not green |
| --- | --- |
| Primary buttons (Send, Approve, Apply, Switch to Pro) | Disabled buttons: they turn grey |
| The current page's icon in both sidebars | Headings, cards, borders, decoration |
| Switches that are on | Links in body text |
| Usage meters and the "AI is writing" dots | Plan cards, even the one you can upgrade to |
| "Active" status tags | The tick in a picker is the only small exception: it marks the current choice |

If green starts appearing in more places, it stops meaning anything.

## Colours

| Token | Value | Job |
| --- | --- | --- |
| `canvas` | `oklch(0.145 0.014 268)` | Page background (midnight black) |
| `panel` | `oklch(0.172 0.015 268)` | Sidebars, cards |
| `raised` | `oklch(0.205 0.016 268)` | Composer, menus, New chat |
| `hover` / `selected` | `0.245` / `0.29` lightness | Hover rows; current page, picked segment, your chat bubbles |
| `line` | `oklch(0.265 0.014 268)` | Card and row borders |
| `line-strong` | `oklch(0.5 0.012 262)` | Control borders (3:1 against the panel) |
| `silver` / `silver-dim` | `oklch(0.84 …)` / `oklch(0.56 …)` | Brand mark, avatar, ticks, neutral tags, hover borders |
| `ink` / `muted` | `oklch(0.955 …)` / `oklch(0.72 …)` | Main text / secondary text (7:1 or better on every surface) |
| `accent` | `oklch(0.82 0.185 152)` | The green signal; text on it is `on-accent` (11.7:1) |
| `accent-soft` / `accent-ink` | | "Good" tags, the syllabus drop zone while dragging |
| `info`, `warn`, `danger` | `-bg` and `-ink` pairs | Status only; all pairs 9:1 or better |
| `danger` | `oklch(0.74 0.14 24)` | Red text for short error notes ("That code has expired"), 7.8:1 |

A meter turns amber (`warn-ink`) once it passes 90%.

## Type

- **Inter** for everything you read and click: 15px body, 13px labels.
- **Archivo**, set wide (`font-stretch: 118%`), for headings via the `font-display` class. The brand name uses it slightly narrower so it fits.
- Numbers in tables, stats and meters use tabular figures so columns line up.

## Signature details

- **Steel-ruler meters.** `ProgressBar` draws a green bar over a silver ruler scale: a tick every tenth and a longer one at the middle (`.ruler-ticks`).
- **Silver brand mark.** A small brushed-metal tile with one green spark (`.brand-mark`). Replace it with a real logo when you have one.
- **Green caret and text selection**, silver scrollbars, and a midnight address bar on phones (`themeColor`).

## Phones

- The student sidebar becomes a top bar with a slide-in menu; the admin sidebar becomes a row of tabs that scrolls so the current tab is always in view.
- **Tables stack into rows on phones** so no value or button is hidden off-screen. Add `stack-table` to the `<table>` (and move any `min-w-[…]` behind `md:`), then mark the cells: `stack-title` on the row's name, `data-label="…"` on each value, `stack-actions` on the buttons cell. Used on Users, Promo codes and the Usage tables.
- Usage stats sit two per row on phones and four per row on wide screens.

## Picking a school level

Use `LevelPicker` (in `src/components/ui/level-picker.tsx`) wherever a level is chosen. It shows Primary, Secondary and JC; picking one reveals that stage's levels (P1–P6, Sec 1–5, JC 1–2) on one line of equal-width buttons. It starts on the student's saved level.

## Shape, depth and motion

- Corners: 10px for controls, 12px for rows, 16px for cards, full round for the composer, pickers and tags.
- Depth comes from the black steps, plus a faint top highlight on cards and real offset shadows on menus, dialogs and the composer. No glows.
- Transitions run 150 to 200ms. Buttons press down 1px. The only looping animation is the three typing dots, and it stops for people who turn on reduced motion.
