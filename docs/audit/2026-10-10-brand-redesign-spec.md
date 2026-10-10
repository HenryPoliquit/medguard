# Brand, layout and motion redesign: spec

**Date:** 2026-10-10 · **Type:** design spec · **Status:** design approved by the owner on
2026-10-10 (palette A, logo 1, two-register layout, motion plan); this written spec awaits review.
Visual reference with live demos: https://claude.ai/artifact/G2UzSdq4LYHvki3fvgsvvL.
Findings it answers: [`2026-10-10-improvement-audit.md`](./2026-10-10-improvement-audit.md) §3, §5, §6.

## 1. Goal

Replace the "Apothecary Editorial" palette and the raster logo with a system in which **colour is
a clinical signal first and a brand second**, make the working pages read like an instrument, and
keep motion to what explains a change the pharmacist caused.

Success means: no decorative use of a severity hue anywhere; every text colour clears WCAG AA
(4.5:1) on the surface it sits on; the first finding on `/check` is on the first screen on a
phone; one vector mark is used everywhere, with no CSS filters; nothing animates on a finding.

**Not in this change** (each is tracked elsewhere): the typed-name headline (feedback plan A3),
the display-class rule and the enrichment identity errors (audit L2, CLAUDE.md gotcha), the
security findings (audit §4), the static splash and bundle trimming (audit L12, §7). No API,
schema or severity-value change. No dark mode. No new npm dependency.

## 2. Colour: "Prescription ink"

Derivation: clinical hues are reserved (critical ≈27°, caution ≈62°, compatible ≈155° in OKLCH);
the brand takes the middle of the widest free arc (274°, blue-violet), 113° from the nearest
clinical hue; every role is set by lightness so text clears AA by construction.

### 2.1 Tokens (replace the old set in `medguard.css`, mirror in `plugins/vuetify.js`)

| Token | Value | Role | Contrast |
|---|---|---|---|
| `--surface-page` | `#FAFBFE` | page background | |
| `--surface-panel` | `#F3F4FA` | bench, readout background | |
| `--surface-card` | `#FFFFFF` | cards, inputs | |
| `--rule` | `#D3D5DF` | hairlines, borders | |
| `--ink` | `#1A1E30` | body text, headings | 15.9:1 on page |
| `--ink-muted` | `#5F6272` | secondary text, labels, the disclaimer line | 5.8:1 on page |
| `--brand` | `#3B4598` | links, primary buttons, selected nav, focus fill | 8.2:1 on page; white on it 8.4:1 |
| `--brand-strong` | `#272E74` | hover/pressed brand | |
| `--brand-tint` | `#E7ECFF` | selected rows, "new" tint, reference panels | |
| `--brand-half` | `#8790D6` | right half of the mark only | |
| `--focus` | `#6373E4` | focus ring (3:1 UI rule) | 4.0:1 on page |

Severity tokens (identical in every surface; used **only** for findings):

| Token | Value | Use |
|---|---|---|
| `--sev-critical` | `#9C2623` | critical badge fill (white text 7.7:1), row stripe |
| `--sev-critical-text` | `#9E2D28` | critical text on light surfaces (7.1:1) |
| `--sev-critical-tint` | `#FFEFED` | critical panel background |
| `--sev-caution` | `#F0B550` | caution badge fill (ink text 9.0:1), row stripe |
| `--sev-caution-text` | `#97570D` | caution text, dashed "not graded" badge (5.7:1 on white) |
| `--sev-caution-tint` | `#FFF4E0` | caution panel background |
| `--sev-ok-text` | `#247448` | "no interaction" outlined badge and text (5.3:1 on its tint) |
| `--sev-ok-tint` | `#EAFAEF` | "no interaction" panel |
| `--sev-gap` | `#6A6E80` | "not checkable" hatched badge border; stripes `#E9EAF0` / `#FFFFFF` |

### 2.2 Rules

1. A severity token appears only where the data says so. Every current decorative use of amber
   moves: eyebrows and the "+" between drug names → `--ink-muted`; links, underlines, field
   numbers, slot "filled" bar, footer rule, selection → `--brand` / `--brand-tint`; focus →
   `--focus`; the disclaimer block and the Compare "same class" verdict → `--brand-tint` (neither is
   a warning); duplication panel → `--rule` border (a classification, not a severity); "not
   checkable" → the hatched gap style.
2. Severity is carried three ways: hue, lightness (dark red, light amber, outlined green), and form
   (solid, dashed for "not graded", outlined, hatched). DDInter's Unknown level renders as a dashed
   caution badge labelled "Not graded" (18.6% of rows). Display only: the severity value is still the
   stored one, and `config/severity.js` may read the row's `level`, never derive a severity.
3. No old token name survives (`--paper*`, `--forest*`, `--amber*`, `--moss`, `--crimson`,
   `--tint-*`, `--ink-soft`, `--ink-mute`). A grep in the verification step proves it.

## 3. Logo: split M-shield

Two halves of a shield, held together (two medicines, guarded as a pair); the top edge falls to
the seam and draws the M. Kept from the original MedGuard: the shield. Dropped: gradient, heartbeat
line, raster, ℞.

- Geometry (viewBox `0 0 64 64`): left `M30.5 15.5 L19.5 9.5 L9 13 L9 31 C9 45 18.5 53.5 30.5 58.5 Z`
  in `--brand`; right `M33.5 15.5 L44.5 9.5 L55 13 L55 31 C55 45 45.5 53.5 33.5 58.5 Z` in
  `--brand-half`. Variants: colour, mono (both halves one colour, the 3-unit seam kept), on-ink
  (left `#FAFBFE`, right `--brand-half`).
- Lockup: mark + "MedGuard" in Fraunces, weight 560, `opsz` 144, `SOFT` 40, `WONK` 0. The name is
  never repeated next to a mark that already contains it.
- One component, `components/BrandMark.vue` (inline SVG; props `size`, `variant`, `animate`), used
  by the navbar, footer, Home, Login, Signup and the print header. The ℞ glyph in
  `EditorialEmptyState` becomes the mono mark.
- Files: `public/favicon.svg` plus `favicon-32.png` and `apple-touch-icon.png` (180), rendered from
  the SVG with headless Chrome. `src/assets/images/medguard-logo.svg` (467 KB) is deleted, with the
  three CSS filters that recoloured it.

## 4. Layout: two registers

**Reading pages** (Home, About, Contact, Privacy, Terms) keep the editorial voice: Fraunces
headlines, ≤68ch measure. Home's tilted logo card goes; the hero is the mark and the headline.
The caption "a shield, a pill, a promise" goes.

**Working pages** (Check, My medicines, Ask, Compare results) become an instrument:

- Title at `heading` size (EditorialHeader `size="heading"`), one-line lede.
- `/check` readout order: summary bar (critical count, caution count, "N not graded"), then one
  compact row per pair worst first (badge · pair · DDInter level), classes and notes behind a
  disclosure, then not-checkable, then same-class. Source and disclaimer once, above the rows.
  Same component on My medicines (patient wording unchanged).
- On ≤900 px the summary bar also sits directly under the medicine list, linking to the rows.
- Ask: the answer keeps its paragraphs and lists (`white-space: pre-line`); errors use the error
  strip, not an info icon; today's remaining questions are shown.
- Compare: fix the `.ingredient-label` selector bug; the "same class" verdict uses `--brand-tint`.
- Type: the UI and drug names move to **Atkinson Hyperlegible Next** (400/600/700, Google Fonts),
  designed so similar letters cannot be confused, which matters for look-alike drug names.
  Fraunces stays for reading-page headlines and the wordmark; JetBrains Mono stays for ATC codes.
- The paper grain and the `.paper-bg::before` gradient go: the overlay painted over content
  (audit L1) and belonged to the old look.

## 5. Motion

Tokens: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`; `--dur-fast: 120ms`; `--dur-base: 150ms`;
`--dur-brand: 500ms`; `--dur-tint: 600ms`. No component types its own curve or duration.

| Where | Change |
|---|---|
| Route change (`App.vue`) | drop `mode="out-in"`; enter-only opacity, `--dur-base`, `--ease-out` |
| Login, Signup, About, Contact, Privacy, Terms | remove `.ink-rise` |
| Home | one moment: mark halves meet (±7 px → 0 and fade, `--dur-brand`), wordmark fades 300 ms after 200 ms; once per visit. `.stamp`, `.underline-grow`, the five `delay-*` entrances are deleted |
| Re-check (`/check`, My medicines) | keep the last result on screen, `opacity: .55` over `--dur-fast`, inline "Updating…" (`aria-live="polite"`); rows new since the last check get a "New" chip and a `--brand-tint` background fading over `--dur-tint`. "New" means a pair present now and absent from the previous result on the same page visit; the first check of a visit marks nothing. The chip stays until the next check, so the cue does not depend on the animation. Nothing else in the readout moves |
| Findings | never animated: no stagger, pulse, slide or fade-in |
| Buttons | hover colour only, `--dur-fast`, inside `(hover: hover) and (pointer: fine)`; `:active { transform: scale(0.97) }` over `--dur-fast`; the 1 px hover lift goes |
| Nav underline | `--dur-base`, `--ease-out` |
| Fold arrows | `--dur-base` everywhere |
| Ask, waiting | 3 px indeterminate line under the question (linear, 1.2 s loop) plus a status line |
| Drug-search dropdown, dialogs, drawer | unchanged (Vuetify: instant; 225/125 ms; 200 ms) |
| `prefers-reduced-motion` | replace the global kill switch: remove transforms and the moving line, keep opacity and colour, so "Updating…", the dim and the "New" tint still read |

## 6. Verification

1. `cd medguard; npm run test; npm run lint; npm run build`. Record bundle sizes before and after.
2. A vitest check that reads the tokens from `medguard.css` and asserts the contrast table in §2.1
   (text roles ≥ 4.5:1, focus ≥ 3:1). A palette change that breaks AA fails CI.
3. `grep` proves no old token name, no `filter:` on the mark, no `.ink-rise`/`.stamp`/`.underline-grow`
   and no `mode="out-in"` remain.
4. Screenshots, before and after, of Home, Compare (Panadol vs Ibuprofen), Login, `/check` with the
   real 8-drug sample, My medicines and Ask, at 1440 and 390 px; no horizontal overflow.
5. Reduced motion emulated: no running transform animations; dim and tint still visible.
6. Feel-check by hand: page change, re-check dim and "New" tint, button press, Home moment, at full
   speed and at 0.25× in DevTools.
7. `CLAUDE.md` design paragraph rewritten (it still says to preserve Apothecary Editorial).

## 7. Risks

- **Token rename touches about 17 files.** Do it from the mapping in §2.2 and let step 3's grep
  catch stragglers, including the print stylesheet's `:root` overrides.
- **Implicit Vuetify colours** (`color="primary"`, `type="error"`, `color="warning"` on icons) shift
  with the theme. `warning` must map to `--sev-caution-text`, never to the brand.
- **Font swap changes line lengths.** Check the summary bar, compact rows and the 390 px layout in
  step 4.
