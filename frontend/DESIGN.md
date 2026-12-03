# Trace: design notes

**Idea:** you can check every answer. Each statement is joined to its source by a line drawn on screen: a bracket beside the statement, a wire down the left margin, and a terminal on the source tab. Everything else stays quiet so that line can stand out.

## Color

There's one accent, amber. It means only "this is the trace": the selected citation, the wire, the highlighted words, and the current state label. Data and chrome use warm neutrals.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F2F0EA` | `#111213` | Page |
| `--surface` | `#F8F7F3` | `#161719` | Specimen card, notices |
| `--raised` | `#FFFFFF` | `#1C1D20` | Passage panel, input |
| `--ink` | `#1B1A17` | `#E7E5DF` | Body text, primary button |
| `--ink-2` | `#44423D` | `#C9C7C0` | Secondary text |
| `--muted` | `#63605A` | `#9B9993` | Labels, metadata (AA on every surface) |
| `--line` | `#DAD6CC` | `#2B2D30` | Hairlines |
| `--line-strong` | `#BDB8AC` | `#43464A` | Rail, unselected tabs, field border |
| `--accent` | `#9A5800` | `#E8A23A` | Accent **text** (5:1 on light bg) |
| `--accent-line` | `#C27A12` | `#E8A23A` | Accent **strokes and fills** (3.7:1, non-text) |
| `--accent-wash` | amber 24% | amber 17% | Highlight behind quoted words |
| `--inverse-bg` / `--inverse-ink` | `#1B1A17` / `#F2F0EA` | `#E7E5DF` / `#111213` | Emergency block only |
| `--data-1/2/3` | `#3E3C37` `#9C978B` `#D2CDC1` | `#D6D3CB` `#7D7A73` `#3A3C40` | Charts: one neutral ramp |

Rules:
- The theme follows the system by default. The toggle saves an override in `localStorage`.
- Text that sits on amber is near-black `#141412` in both themes.
- Emergencies invert the palette instead of introducing red. There are no warning-yellow banners.
- Never use gradients, glows, shadows for depth, or a second accent.

## Type

IBM Plex Sans for reading and IBM Plex Mono for anything machine-like: labels, source numbers, URLs, model names and counts. Both are SIL Open Font License, loaded from Google Fonts.

| Step | Size | Use |
|---|---|---|
| Display | `clamp(32px → 52px)`, 500, −0.025em | Home headline |
| Page title | `clamp(28px → 40px)`, 500, −0.02em | Evaluation, Method |
| 28 | 28px | Emergency title |
| 22 | 22px, 500 | Question in a turn |
| 18 | 18px | Answer text (line height 1.75), section titles, lede |
| 16 | 16px | Body, passages |
| 14 | 14px | Supporting text, buttons, tab titles |
| 12 mono | 12px | Labels, metadata, numbers |

Sentence case everywhere and no all-caps. Mono labels say what something is (`Q01 · 2 sources · 1.2 s`) rather than decorating.

## Spacing

The scale is in 4px steps: `4 8 12 16 20 24 32 40 48 64 80` (`--s-1` … `--s-20`). Side gutters are 16px on phones, 32px from 768px and 48px from 1280px. Every turn has a 28px left margin (`--gutter`) that holds the rail, and text never enters it.

Radii are 4px (`--r-1`) for markers and chips and 6px (`--r-2`) for fields, buttons and panels. Nothing is pill-shaped.

## Components

- **Citation marker:** a 20×20 mono numeral with a 1px border (26px tall on touch screens). Selected means an amber fill with near-black text. It's a real `<button>` with `aria-pressed` and an `aria-label` that names the source.
- **Statement:** when its citation is selected, it gets a 1.5px amber underline and a 2px bracket in the margin.
- **Trace:** an SVG overlay inside the turn, recalculated from element positions on every selection, resize and font load. The route is bracket → down the margin → across just above the tab row → down to the tab. It never crosses text. A second-row tab is reached through the row gap.
- **Source tab:** a top rule only, with no box. Shows `S1`, the title (clamped to 2 lines, full title on hover) and a short URL. Selected means a 2px amber rule.
- **Passage panel:** a raised panel that shows the source number, title, link and quoted passage. The `highlight` substring is wrapped in `<mark>`. Links are offered only for `https` URLs; anything else shows "Link hidden".
- **Notice:** a bordered surface with a mono state label (a 6px square plus a short phrase), a title, plain text and at most one action.
- **Buttons:** primary is solid ink, and there's one per view (Ask). Quiet buttons are outlined. Buttons are never disabled: a countdown shows text until the button can act.
- **Charts:** one neutral ramp plus amber terminals. Hit rate is drawn as wires ending in terminals, the same language as the trace. Every chart has direct labels, a hover or focus tooltip and a table view.

## Motion

Motion only explains how two things are linked.

- When a citation is selected, the bracket draws in 220ms, the wire draws in 560ms, and then the terminal appears.
- While searching, a short amber pulse travels down the rail. It moves more slowly while the server is waking.
- On the Method page, the pipeline wires draw left to right the first time it opens.
- The home specimen steps through each citation once, then stops for good when the visitor interacts with it.

`prefers-reduced-motion` turns all of this off. Lines appear already drawn and nothing loops.

## Voice

Plain, short and specific. No "AI-powered", no hype, no invented numbers. Mock content and evaluation numbers are always labeled "Sample". The page never claims to diagnose: every screen carries the MedlinePlus "not medical advice" note in the footer.

## Accessibility checklist

- Semantic landmarks, a skip link, one `h1` per view, and focus moved to the heading on route change.
- New answers are announced in a polite live region. Emergencies use `role="alert"`.
- Focus is always visible (a 2px amber outline). Everything works by keyboard: Enter asks, Shift+Enter adds a new line.
- All user and server text is inserted with `textContent` and never as HTML.
