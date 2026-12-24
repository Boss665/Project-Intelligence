# Design

The student app, the admin panel and the main website share one look: **a night sky, moonlight silver, and one warm lamplight signal.** Every colour lives as a token in `src/app/globals.css`; components only ever use the token names (`bg-panel`, `text-muted`, `bg-accent` and so on).

## The one rule

**Lamplight gold means "you can press this" or "this is live".** Nothing else in the app is gold.

| Gold is used for | Not gold |
| --- | --- |
| Primary buttons (Send, Approve, Apply, Sign in) | Disabled buttons: they turn grey |
| The current page's icon and the bar beside it in both sidebars | Headings, cards, borders, decoration |
| Switches that are on, the New chat icon | Links in body text |
| Usage meters and the "AI is writing" dots | Plan cards, even the one you can upgrade to |
| "Active" status tags | The tick in a picker is the only small exception: it marks the current choice |

If gold starts appearing in more places, it stops meaning anything. The dusk violet (`dusk`) is atmosphere only: sky glows, avatars. It never marks an action.

## Colours

| Token | Value | Job |
| --- | --- | --- |
| `canvas` | `oklch(0.14 0.024 275)` | Page background (night sky) |
| `panel` | `oklch(0.168 0.026 274)` | Sidebars, cards |
| `raised` | `oklch(0.205 0.028 273)` | Composer, menus, New chat |
| `hover` / `selected` | `0.245` / `0.29` lightness | Hover rows; current page, picked segment, your chat bubbles |
| `line` | `oklch(0.27 0.026 274)` | Card and row borders |
| `line-strong` | `oklch(0.5 0.024 270)` | Control borders (3:1 against the panel) |
| `silver` / `silver-dim` | `oklch(0.86 …)` / `oklch(0.58 …)` | Ticks, neutral tags, hover borders, section labels |
| `ink` / `muted` | `oklch(0.96 …)` / `oklch(0.74 …)` | Main text / secondary text (7:1 or better on every surface) |
| `accent` | `oklch(0.84 0.145 80)` | The lamplight signal; text on it is `on-accent` |
| `accent-soft` / `accent-ink` | | "Good" tags, feature icons on the website |
| `dusk` / `dusk-deep` | `oklch(0.42 0.13 292)` / `oklch(0.26 0.09 285)` | The horizon glow and avatars. Atmosphere only |
| `world` / `tactical` | teal `182` / coral `32` | The Worldbuilder and Tactical Simulator lights. On the main website, and teal on Worldbuilder itself (see below) |
| `info`, `warn`, `danger` | `-bg` and `-ink` pairs | Status only |
| `danger` | `oklch(0.75 0.14 24)` | Red text for short error notes, and meters past 90% |

A meter turns red (`danger`) once it passes 90%, so it can't be mistaken for the gold fill.

## Type

- **Inter** for everything you read and click: 15px body, 13px labels.
- **Archivo**, set wide (`font-stretch: 118%`), for headings via the `font-display` class. The website hero goes wider (122%).
- **JetBrains Mono** for small uppercase labels (the `eyebrow` class: "Study tools", "Admin", "Coming soon") and for web addresses.
- Numbers in tables, stats and meters use tabular figures so columns line up.

## Signature details

- **The Nightfall mark** (`BrandMark` in `src/components/brand.tsx`): a sun half-set below the horizon on a dusk tile, with one star. It also marks the AI's replies in chat. Pass `accent` to recolour the sun for another product. Inside a hovered link or button the sun peeks up and the star flares; with the `mark-rise` class (the home welcome) the sun rises once as the page opens.
- **Site icons**: `favicon.ico` (16, 32, 48), `icon.png` (192) and `apple-icon.png` (180) in `src/app`, all made from `brand/nightfall-icon-1024.png`. Search results show `icon.png` and the favicon. The proxy leaves these paths alone, so every host (the main website included) serves them.
- **Night sky** (`NightSky` in `src/components/night-sky.tsx`): seeded stars over a dusk glow and a lamplit horizon, about one star in four twinkling on its own beat. Used on the sign-in panel and the website hero.
- **Shooting stars** (`ShootingStars` in `src/components/shooting-stars.tsx`): now and then a streak of starlight crosses the sky. On the website hero, the sign-in panel and the home welcome. Starlight is white, never gold.
- **Admin sky** (`AdminSky` in `src/components/admin/admin-sky.tsx`, colours in `.admin-sky*`): the admin panel's backdrop, where night falls as you scroll. At the top of a page the violet dusk afterglow still arcs overhead, with a breath of lamplight in the corner, and only the bright stars are out. Scroll down and the afterglow lingers, then drains away; moonlight cools the zenith, the faint stars come out and the Milky Way rises across the sky, with soft uneven clouds and a dark rift of dust. The ground stays near-black the whole way. The stars drift up at two depths, six of them sparkle with the four-point star of the Nightfall mark (`.sky-sparkle`), and a shooting star crosses only every 16 to 38 seconds. It runs on GSAP ScrollTrigger (`scrub`), re-measures when a page grows as its data loads, and returns to dusk when you change page. With reduced motion the colours still change with the page, but nothing moves.
- **Horizon rule** (`.horizon-rule`): the gold-to-violet line under every page header.
- **Surfaces** (`.surface`): panels with a faint moonlit top edge. **Glass** (`.glass`): sidebars and bars, slightly see-through over the sky.
- **Ruler meters.** `ProgressBar` draws the fill over a silver ruler scale: a tick every tenth and a longer one at the middle (`.ruler-ticks`).
- **Gold caret and text selection**, silver scrollbars, and a night-blue address bar on phones (`themeColor`).

## The main website

`src/app/site` is the page for the main domain (see "Main website" in README.md). It uses the same tokens, plus:

- A **warp starfield** (`src/components/site/warp-field.tsx`): the stars stream past at lightspeed for the first moment, then slow to a drift. Moving the mouse steers the heading. **Jump to lightspeed** (under the product board) and **Back to the stars** (in the footer) punch it back up to lightspeed. It pauses off-screen and stays still for people who turn on reduced motion.
- The **hero headline** rises word by word out of masks (`.word-mask` > `.word-rise`, numbered with `--w`), and a comet streaks under "lightspeed" as the warp settles. The sign-in panel's headline uses the same reveal.
- A **constellation** (`Constellation` in `src/components/site/motion.tsx`) joins the three products beside "Three tools, one night sky." It draws itself as you scroll; each star links to its product.
- The **Study sample chat** (`src/components/site/study-preview.tsx`) plays out when it scrolls into view: the question, the typing dots, then the working one step at a time, with a spark on the answer. "Play again" replays it.
- The **product maps** (`ArtStage`) come alive when their card scrolls into view (contours draw in; units deploy onto the hex map) and tilt toward a mouse pointer. The card frame stays still.
- Section headings stand on their own: no small label above them.
- **Product art** drawn from code (`src/components/site/product-art.tsx`): a contour map for Worldbuilder and a hex map under a radar sweep for Tactical Simulator.
- Each product shows its own address. A filled light means live; a ring means coming soon.

## Worldbuilder

`src/app/world-app` shares everything above. What's its own:

- **Teal is ink, never a signal.** `world` marks the brand's sun, page-type icons, coastlines, timeline marks and the underline of a wiki link. Gold still means "press this" or "this is live": on the map it outlines the shape you've picked or are drawing.
- **The chart backdrop** (`ChartSky` in `src/components/world/chart-sky.tsx`, `.chart-*` in `globals.css`): contour lines of an invented country over a thin survey grid, with a few stars. The lines are worked out from a fixed seed on the server, so no script runs. The land drifts over two minutes while a patch of moonlight crosses it, brightening the lines under it. Lines stay at 13% strength (30% in the moonlight) so text reads over them. A screen with a `data-still` element (the map and the timeline) stops the drift and dims it, and it never moves with reduced motion.
- **Links.** A solid teal underline goes to a page; a dashed grey one is a page not written yet, and pressing it starts one.
- **The map** draws names and signs at one size whatever the zoom. Each coast has three soft waterlines, as on an engraved chart, and land drawn over land joins into one shape. Region tints are the product lights, dusk and silver.
- **Its own icons** (`src/components/world/icons.tsx`): page categories, the six tabs and the 32 icons people can give a category of their own are one drawn family, 24px with a 1.6 stroke and a single small detail each. Lucide stays for controls (add, close, undo). Add to the family rather than mixing in another set.
- **Atlas plates** (`MiniMap`): a world is shown by its own map, small, in a double-ruled frame like a plate in an atlas. A world without a map gets dashed hills.
- **Literata** (`font-prose`) is for the person's own writing: articles, premises, chapters, and words in the dictionary. Never for controls or help text.
- **Lightspeed's mark** (`LightspeedMark`) is a star with three streaks. It appears where Lightspeed speaks and nowhere else.
- **Writing is a quiet page**: one column of about 68 characters, no box round it, with tools beside it. Misspelt words get a thin wavy coral line, never while they're still being typed. On a narrow screen the tools are a sheet from the bottom.
- **One bar at the top, no sidebar**: the wiki's own index needs that side of the screen.

## Phones

- On Worldbuilder the tabs move to a second row, the timeline becomes a list from top to bottom, and the map can be read and marked with landmarks but not drawn on. Sketching a scene works by finger.

- The student sidebar becomes a top bar with a slide-in menu; the admin sidebar becomes a row of tabs that scrolls so the current tab is always in view.
- The sign-in pages drop the night-sky panel and show the brand above the form.
- **Tables stack into rows on phones** so no value or button is hidden off-screen. Add `stack-table` to the `<table>` (and move any `min-w-[…]` behind `md:`), then mark the cells: `stack-title` on the row's name, `data-label="…"` on each value, `stack-actions` on the buttons cell.
- Usage stats sit two per row on phones and four per row on wide screens.

## Picking a school level

Use `LevelPicker` (in `src/components/ui/level-picker.tsx`) wherever a level is chosen. It shows Primary, Secondary and JC; picking one reveals that stage's levels (P1–P6, Sec 1–5, JC 1–2) on one line of equal-width buttons. It starts on the student's saved level.

## Shape, depth and motion

- Corners: 12px for controls and rows, 16px for cards, 24–28px for website product cards, full round for the composer, pickers and tags.
- Depth comes from the night steps, a faint top highlight on surfaces, and real offset shadows on menus, dialogs and the composer. The only glows are the soft gold under primary buttons and the dusk light in the sky.
- Transitions run 150 to 200ms. Buttons press down 1px. Page headers and welcome content rise in once (`.rise-in`, staggered with `--i`). Icons in starter cards and tool links tip and grow a little on hover.
- **GSAP** (with ScrollTrigger and `@gsap/react`) runs the website's scroll and sequence work. Import it from `src/lib/motion.ts`, which registers the plugins, and only use it inside `useGSAP` with a `scope`. Wrap animations in `gsap.matchMedia()` with `(prefers-reduced-motion: no-preference)`, and render everything complete on the server so the page reads fine without script. Simple entrances stay in CSS.
- Looping animation is limited to the typing dots, twinkling and shooting stars, the website's starfield, radar sweep and live light. All of it stops for people who turn on reduced motion, and the website's jump button hides.
- The student app stays calm: the welcome screen is the only place with shooting stars and the sunrise, and nothing moves while you work.
