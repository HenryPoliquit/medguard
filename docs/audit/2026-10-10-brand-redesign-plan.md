# Brand, layout and motion redesign: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace "Apothecary Editorial" with the approved "Prescription ink" system: colour that signals findings only, one vector mark, working pages that read as an instrument, and motion only where it explains a change the pharmacist caused.

**Architecture:** Tokens live once in `src/assets/medguard.css` (mirrored in the Vuetify theme) and a vitest reads that file to enforce WCAG AA. Severity *display* stays in `src/config/severity.js`, which may read DDInter's `level` for a "Not graded" label and never derives a severity. One readout component (`InteractionReadout`) serves `/check` and My medicines. It gains a summary bar, compact rows, re-check continuity and a complete print sheet. The old palette is kept alive while components migrate. Task 6 deletes it, and a grep proves nothing survives.

**Tech Stack:** Vue 3.5, Vuetify 3.8, Pinia 3, Vite 6, vitest 3 + @vue/test-utils + jsdom 25, headless Chrome for favicons and screenshots.

**Spec:** [`docs/audit/2026-10-10-brand-redesign-spec.md`](./2026-10-10-brand-redesign-spec.md). Findings it answers: [`2026-10-10-improvement-audit.md`](./2026-10-10-improvement-audit.md) L1, L4 (Ask only), L5–L9, M1–M8.

## Before Task 1

- **Commit the work already pending.** That covers generic-first search, least-privilege roles and the rebuild, the model switch, the audit docs and the lockfiles. Commit it on `feature/generic-first-search` first, grouped as the owner decides. This plan's commits name their files explicitly, but Task 8 edits `CLAUDE.md`, which already carries uncommitted changes.
- Then branch: `git switch -c feature/prescription-ink`.
- **Paths used below.**
  - `REPO="D:/Other Projects/Pharmacy"`.
  - `SP="C:/Users/PERSONAL/AppData/Local/Temp/claude/D--Other-Projects-Pharmacy/41053e91-9f97-4583-8ad3-2b996557e785/scratchpad"` is the session scratchpad. It holds the screenshot driver `scripts/cdp.mjs` and the screenshot plans `scripts/plan1.json`, `plan2.json` and `plan3.json`.
- Commands are Git Bash. Run each `npm` command from the package directory it names.

## Global Constraints

- No API, schema or severity-value change. No dark mode. No new npm dependency.
- A severity token appears only where the data says so. No decorative use of a severity hue anywhere.
- Every text colour clears WCAG AA (4.5:1) on the surface it sits on. Focus ring and control borders clear 3:1.
- No old token name survives: `--paper*`, `--forest*`, `--amber*`, `--moss`, `--crimson`, `--tint-*`, `--ink-soft`, `--ink-mute`.
- Motion tokens only:
  - `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`
  - `--dur-fast: 120ms`
  - `--dur-base: 150ms`
  - `--dur-brand: 500ms`
  - `--dur-tint: 600ms`

  No component types its own curve or duration. The one exception is the Ask waiting line, which the spec fixes at linear 1.2 s. Findings are never animated: no stagger, pulse, slide or fade-in. The re-check "New" tint is the single allowed colour change.
- Fonts:
  - **Atkinson Hyperlegible Next** 400/600/700 for the UI and drug names.
  - **Fraunces** for reading-page headlines and the wordmark. The wordmark is set at weight 560 with `opsz` 144, `SOFT` 40 and `WONK` 0.
  - **JetBrains Mono** for ATC codes and DDInter levels.
- The mark's geometry, verbatim (viewBox `0 0 64 64`):
  - Left half: `M30.5 15.5 L19.5 9.5 L9 13 L9 31 C9 45 18.5 53.5 30.5 58.5 Z`
  - Right half: `M33.5 15.5 L44.5 9.5 L55 13 L55 31 C55 45 45.5 53.5 33.5 58.5 Z`
- `config/severity.js` may read a row's `level` for display. It never derives a severity.
- The three negatives stay distinct: no interaction found, not in the reference data, and not checkable. The existing `InteractionReadout` tests about them must keep passing unchanged in meaning.
- Vuetify `warning` maps to `#97570D` (`--sev-caution-text`), never to the brand.
- Copy is British English.
- Never run anything that reaches Gemini. The Ask page is exercised with injected state only.
- Touch only the local `medguard` database. Screenshots inject state, and the API may run.
- Commits name their files (`git add <paths>`, never `-A`) and carry **no** `Co-Authored-By` or other attribution line.
- Temporary files go in `$SP`, never in the repo.

## Review Focus

The spec implies these five conditions, but no test written straight from the spec would exercise them. Each now has a check in the task that owns the code.

1. **A phone (390 px) with long names.** Example: "Acetylsalicylic acid + Amiodarone" beside a NOT GRADED badge. The expected behaviour is no horizontal scroll: the row wraps.
   - Task 3 gives the pair `overflow-wrap: anywhere` and lets the row head wrap.
   - Task 8 asserts `docWidth <= viewport` for every screenshot.
2. **Printing a check that has folded cautions and collapsed rows.** The expected behaviour is a sheet with every pair and its classes on it.
   - A closed `<details>` prints closed in Chrome. This was measured: the existing fold has never printed its cautions.
   - Task 4 opens every `<details>` on `beforeprint` and tests it.
3. **Keyboard use of the new row disclosure.** Tab reaches each row. Enter or Space opens it, and the `--focus` ring is visible.
   - Task 1 adds `summary` to the focus-visible selector.
   - Task 8 checks it by hand.
4. **A re-check must not mislead.** The first result marks nothing as New. Removing a medicine marks nothing. The patient page must never show a new list beside the old list's findings, which would flash a false "No interaction recorded" for one request.
   - Task 3 tests `freshPairs`.
   - Task 4 tests the first-result rule.
   - Task 5 tests the medications store's update order.
5. **Reduced motion.** Nothing moves: no spinner, no sliding line, no mark halves. "Updating…", the dim and the New tint must still be visible.
   - Task 7 writes the rule.
   - Task 8 checks it in Chrome with reduced motion emulated.

## Choices this plan makes where the spec is silent

The owner should see these before execution.

- **Tokens the spec implies but does not name.** These values are measured, and all are asserted in `tokens.test.js`.
  - `--on-ink-muted: #B4B8CC` (8.4:1 on ink) for secondary text on the footer and the sign-in panel. The spec reserves `--brand-half` for the mark only, so dark surfaces get no accent colour.
  - `--error: #9E2D28` and `--error-tint: #FFEFED` for failed requests. They are the same colour as the critical text, under a different name: a failure is not a finding.
  - `--sev-gap-stripe: #E9EAF0` for the hatch.
  - `--rule-strong: #8A8FA3` (3.1:1) for borders that outline a control.
- **Compare's "Same medicine" verdict moves off green.** Green is "no interaction". "Same medicine" and "Same class" both use `--brand-tint`, and the `=` / `≈` glyph and label tell them apart. "Different" uses `--surface-panel`.
- **Compare's page header keeps display size**, because it is the public entry page. Its results area follows the working register.
- **`--ink` rules and borders stay** (navbar, page rules, `.paper-card`). Only the panels inside the readout move to `--rule` hairlines.
- **The Home moment is skipped entirely under reduced motion.** The spec keeps opacity under reduced motion for the cues that carry meaning, and a brand flourish is not one of them.
- **Order within a severity follows DDInter's own level:** Moderate, then Minor, then Not graded. This is display order only.
- **The phone summary under the slots shows only when there are interactions to count.**
- **"First finding on the first screen of a phone" holds where the pharmacist is working, not from the top of the page.** The spec puts the counts directly under the medicine list. With two or three medicines that is on the first screen. With eight, the slots alone fill it, and the counts sit right under the slot being typed into. This plan follows the spec's layout. Moving the counts above the list would meet the criterion literally, but would separate the answer from the input that changed it.
- **Smaller changes:**
  - The empty-state stamp loses its tilt.
  - The unused global `.v-chip` rule is deleted. Nothing in `src` renders `<v-chip>`, and the rule carries old tokens.
  - The Vuetify theme is renamed `medguard`.
  - CSS `font-weight: 500` renders as 400, because only 400/600/700 are loaded.

## File map

| File | Change | Task |
|---|---|---|
| `medguard/src/assets/medguard.css` | tokens, global rules (1); `.brand-word` (2); severity badges (3); print (4); delete old palette (6); motion and reduced motion (7) | 1–7 |
| `medguard/src/assets/tokens.test.js` | **new**: WCAG check of the token file | 1 |
| `medguard/src/plugins/vuetify.js` | theme | 1 |
| `medguard/index.html` | fonts (1), icons (2) | 1, 2 |
| `medguard/src/App.vue` | drop `paper-bg` (1), route transition (7) | 1, 7 |
| `medguard/src/components/BrandMark.vue` + `.test.js` | **new**: the mark | 2 |
| `medguard/public/favicon.svg`, `favicon-32.png`, `apple-touch-icon.png` | **new**; delete `favicon.png` | 2 |
| `medguard/src/assets/images/medguard-logo.svg` | **delete** | 2 |
| `NavBar.vue`, `AppFooter.vue`, `LoginView.vue`, `SignupView.vue`, `HomeView.vue` (+ **new** `HomeView.test.js`), `EditorialEmptyState.vue` | the mark, plus every token in these files | 2 |
| `medguard/src/config/severity.js` + `.test.js` | tone, Not graded, level order, pair identity | 3 |
| `medguard/src/components/SeverityCounts.vue` | **new**: the counts line | 3 |
| `medguard/src/components/SeverityBlock.vue` + **new** `.test.js` | compact row | 3 |
| `medguard/src/components/InteractionReadout.vue` + `.test.js` | summary bar, rows, continuity, print | 4 |
| `medguard/src/stores/store.js` + `.test.js` | `hasResult`; medications update order | 5 |
| `InteractionsView.vue`, `DashboardView.vue`, `ChatView.vue` (+ **new** `.test.js`), `CompareView.vue` | working pages | 5 |
| `EditorialHeader.vue`, `ReferenceNote.vue`, `MedicineSlot.vue`, `AboutView.vue`, `ContactView.vue` | last token migrations | 6 |
| `AboutView.vue`, `ContactView.vue`, `PrivacyView.vue`, `TermsView.vue` | drop `.ink-rise` | 7 |
| `CLAUDE.md`, `docs/audit/2026-10-10-improvement-audit.md` | design paragraph, gotchas, status | 8 |

---

### Task 1: Palette tokens, contrast test, theme and fonts

**Files:**
- Create: `medguard/src/assets/tokens.test.js`
- Modify: `medguard/src/assets/medguard.css`
- Modify: `medguard/src/plugins/vuetify.js:31-50`
- Modify: `medguard/index.html:9`
- Modify: `medguard/src/App.vue:4`

**Interfaces:**
- Produces:
  - Custom properties:
    - Surfaces and rules: `--surface-page`, `--surface-panel`, `--surface-card`, `--rule`, `--rule-strong`.
    - Text: `--ink`, `--ink-muted`, `--on-ink-muted`.
    - Brand: `--brand`, `--brand-strong`, `--brand-tint`, `--brand-half`, `--focus`.
    - Failure: `--error`, `--error-tint`.
    - Severity: `--sev-critical`, `--sev-critical-text`, `--sev-critical-tint`, `--sev-caution`, `--sev-caution-text`, `--sev-caution-tint`, `--sev-ok-text`, `--sev-ok-tint`, `--sev-gap`, `--sev-gap-stripe`.
    - Motion: `--ease-out`, `--dur-fast`, `--dur-base`, `--dur-brand`, `--dur-tint`.
  - `--font-body` is Atkinson Hyperlegible Next.
  - The final `.btn-ink` and `.btn-ghost` rules.
  - Vuetify theme `medguard`.
  - The old palette names stay defined until Task 6.

- [ ] **Step 1: Record the baseline before anything changes**

```bash
cd "$REPO/medguard" && npm run build 2>&1 | grep -E "dist/" > "$SP/bundle-before.txt"; cat "$SP/bundle-before.txt"
```

Start the API and the dev server in the background. Neither one calls a model.
- API: `cd "$REPO/medguard-api" && npm start`
- Dev server: `cd "$REPO/medguard" && npm run dev`

Then build the review plan that both the before and after screenshots use.

```bash
node -e '
const fs = require("fs"); const sp = process.argv[1];
const read = (f) => JSON.parse(fs.readFileSync(sp + "/scripts/" + f, "utf8"));
const p2 = read("plan2.json").filter((s) => s.name !== "ask-desktop"); // its answer string is broken
const ask = read("plan3.json").find((s) => s.name === "ask-desktop");
const dash = p2.find((s) => s.name === "dashboard-desktop");
const mobile = (s) => ({ ...s, name: s.name.replace("-desktop", "-mobile"), width: 390, height: 844, mobile: true });
const all = [...read("plan1.json"), ...p2, ask, mobile(dash), mobile(ask)].map((s) => s.after
  ? { ...s, after: s.after.replace("st.unpublished=d.unpublished;", "st.unpublished=d.unpublished;st.hasResult=true;") }
  : s);
fs.writeFileSync(sp + "/scripts/plan-review.json", JSON.stringify(all, null, 1));
console.log(all.map((s) => s.name).join(" "));
' "$SP"
node "$SP/scripts/cdp.mjs" "$SP/shots-before" "$SP/scripts/plan-review.json"
```

Expected: the names print, and then one line per shot ends in a JSON report. `$SP/shots-before/` holds about 16 PNGs. Setting `hasResult` is harmless before Task 5 adds it.

- [ ] **Step 2: Write the failing contrast test**

Create `medguard/src/assets/tokens.test.js`:

```js
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The palette's accessibility promise, checked against the file that ships it. A token
// edit that drops a text role below WCAG AA (4.5:1), or the focus ring or a control
// border below 3:1, fails here rather than in front of a pharmacist.
const css = readFileSync(new URL('./medguard.css', import.meta.url), 'utf8')
const root = css.match(/:root\s*{([^}]*)}/)[1]
const tokens = Object.fromEntries(
  [...root.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map(([, name, hex]) => [name, hex]),
)

function luminance(hex) {
  const channel = (i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// [foreground, background]: every text role on every surface it is set on.
const TEXT = [
  ['ink', 'surface-page'], ['ink', 'surface-panel'], ['ink', 'surface-card'],
  ['ink-muted', 'surface-page'], ['ink-muted', 'surface-panel'], ['ink-muted', 'surface-card'],
  ['ink-muted', 'brand-tint'], ['ink-muted', 'sev-ok-tint'], ['ink-muted', 'sev-caution-tint'],
  ['brand', 'surface-page'], ['brand', 'surface-card'], ['brand', 'brand-tint'],
  ['brand-strong', 'brand-tint'],
  ['surface-card', 'brand'], ['surface-card', 'brand-strong'],
  ['surface-card', 'sev-critical'],
  ['sev-critical-text', 'surface-card'], ['sev-critical-text', 'sev-critical-tint'],
  ['ink', 'sev-caution'], ['ink', 'sev-caution-tint'], ['sev-caution-text', 'surface-card'],
  ['sev-ok-text', 'surface-card'], ['sev-ok-text', 'sev-ok-tint'],
  ['ink', 'sev-gap-stripe'],
  ['error', 'surface-card'], ['error', 'error-tint'],
  ['surface-page', 'ink'], ['on-ink-muted', 'ink'],
]

// Not text: the focus ring, and borders that outline a control (WCAG 1.4.11).
const UI = [
  ['focus', 'surface-page'], ['focus', 'surface-card'],
  ['rule-strong', 'surface-page'], ['rule-strong', 'surface-card'],
  ['sev-gap', 'surface-card'],
]

describe('palette contrast', () => {
  it('measures contrast the way WCAG does', () => {
    expect(ratio('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
  })

  it.each(TEXT)('--%s on --%s reads at 4.5:1 or better', (fg, bg) => {
    expect(tokens[fg], fg).toBeDefined()
    expect(tokens[bg], bg).toBeDefined()
    expect(ratio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(4.5)
  })

  it.each(UI)('--%s on --%s stands out at 3:1 or better', (fg, bg) => {
    expect(tokens[fg], fg).toBeDefined()
    expect(tokens[bg], bg).toBeDefined()
    expect(ratio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(3)
  })
})
```

- [ ] **Step 3: Run it and watch it fail**

Run: `cd "$REPO/medguard" && npx vitest run src/assets/tokens.test.js`
Expected: the WCAG sanity test passes, and the others FAIL with `surface-page: expected undefined to be defined` (and siblings).

- [ ] **Step 4: Replace the `:root` block**

In `medguard/src/assets/medguard.css`, replace lines 1–46: the header comment and the whole `:root { … }`. Use:

```css
/* ============================================================
   MedGuard — "Prescription ink" design system
   Colour is a clinical signal first and a brand second.
   Spec: docs/audit/2026-10-10-brand-redesign-spec.md
   ============================================================ */

:root {
  /* ---------- Surfaces ---------- */
  --surface-page:  #FAFBFE;
  --surface-panel: #F3F4FA;
  --surface-card:  #FFFFFF;
  --rule:          #D3D5DF;
  /* 3:1 on page and card: the borders that outline a control. */
  --rule-strong:   #8A8FA3;

  /* ---------- Text ---------- */
  --ink:           #1A1E30;
  --ink-muted:     #5F6272;
  /* Secondary text on an --ink surface: the footer and the sign-in panel. */
  --on-ink-muted:  #B4B8CC;

  /* ---------- Brand ----------
     Blue-violet, from the widest arc of the hue circle no clinical colour uses, so the
     brand can never be read as a finding. */
  --brand:         #3B4598;
  --brand-strong:  #272E74;
  --brand-tint:    #E7ECFF;
  /* The right half of the mark, and nothing else. */
  --brand-half:    #8790D6;
  --focus:         #6373E4;

  /* ---------- Failure ----------
     A request that did not work. The same red as critical text under another name,
     because a failure is never a finding. */
  --error:         #9E2D28;
  --error-tint:    #FFEFED;

  /* ---------- Severity: findings only ----------
     Used where the data says so and nowhere else. Each is also carried by a label and a
     form (solid, dashed, outlined, hatched), never by colour alone. */
  --sev-critical:      #9C2623;
  --sev-critical-text: #9E2D28;
  --sev-critical-tint: #FFEFED;
  --sev-caution:       #F0B550;
  --sev-caution-text:  #97570D;
  --sev-caution-tint:  #FFF4E0;
  --sev-ok-text:       #247448;
  --sev-ok-tint:       #EAFAEF;
  --sev-gap:           #6A6E80;
  --sev-gap-stripe:    #E9EAF0;

  /* Old palette. Components still read these until Task 6 of the redesign plan migrates
     the last of them; Task 6 deletes this block and a grep proves nothing survives. */
  --paper:        #F4EFE6;
  --paper-warm:   #FBF7EE;
  --paper-deep:   #E8DFCF;
  --ink-soft:     #4A4338;
  --ink-mute:     #8A8276;
  --forest:       #1F3A2E;
  --forest-soft:  #2E5240;
  --amber:        #C8732A;
  --amber-soft:   #E5A05B;
  --crimson:      #8B2A2A;
  --moss:         #3F6B4A;
  --tint-moss:    #EEF3EC;
  --tint-amber:   #FBF1E2;
  --tint-crimson: #F6E5E2;

  /* Type families — change a face here, not in fifty scoped blocks. */
  --font-display: 'Fraunces', 'Times New Roman', serif;
  --font-body:    'Atkinson Hyperlegible Next', system-ui, sans-serif;
  --font-mono:    'JetBrains Mono', ui-monospace, monospace;

  /* Type scale — one documented ladder, used across every view instead of
     re-picking clamp() values per component. */
  --step-display: clamp(2.4rem, 6vw, 4.4rem);
  --step-title:   clamp(1.8rem, 3.6vw, 2.6rem);
  --step-lead:    clamp(1.4rem, 3vw, 2rem);
  --step-heading: 1.65rem;
  --step-body:    1rem;
  --step-small:   0.82rem;
  --step-mono:    0.72rem;

  /* Elevation, in the ink's own hue. */
  --shadow-soft: 0 2px 4px rgba(26, 30, 48, 0.04), 0 10px 26px rgba(26, 30, 48, 0.07);
  --shadow-lift: 0 4px 8px rgba(26, 30, 48, 0.06), 0 18px 40px rgba(26, 30, 48, 0.10);

  /* Motion: one curve, four durations. No component types its own. */
  --ease-out:  cubic-bezier(0.23, 1, 0.32, 1);
  --dur-fast:  120ms;
  --dur-base:  150ms;
  --dur-brand: 500ms;
  --dur-tint:  600ms;
}
```

- [ ] **Step 5: Run the test and watch it pass**

Run: `npx vitest run src/assets/tokens.test.js`
Expected: PASS, 34 tests.

- [ ] **Step 6: Move the global rules to the new tokens**

In `medguard/src/assets/medguard.css`, make these edits.

(a) Focus. `summary` joins the list, because Task 3 makes every interaction row a disclosure:

```css
:where(a, button, input, textarea, select, summary, [tabindex]):focus-visible,
.v-btn:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
```

(b) Type system. Replace the `.v-application, body { … }` rule. The Inter Tight feature settings and the negative tracking go, because Atkinson is spaced for legibility:

```css
.v-application,
body {
  font-family: var(--font-body) !important;
  color: var(--ink);
  background: var(--surface-page);
}
```

(c) `.label-eyebrow`: `color: var(--ink-mute);` → `color: var(--ink-muted);`. `.mono-line`: `color: var(--ink-soft);` → `color: var(--ink-muted);`.

(d) Delete the whole `/* ---------- Paper backdrop with grain ---------- */` section: the `.paper-bg` and `.paper-bg::before` rules. That overlay painted over content (audit L1).

(e) Buttons. Keep the `.v-btn { … }` rule and replace everything from `.btn-ink {` through the `.btn-ghost:hover` line with:

```css
/* Primary action. Named for the ink fill it had before the palette changed; renaming the
   class would touch every view for no change in behaviour. The transitions are !important
   because Vuetify's own .v-btn transition loads after this file. */
.btn-ink {
  background: var(--brand) !important;
  color: var(--surface-card) !important;
  border: 1px solid var(--brand);
  transition: background-color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out) !important;
}
.btn-ghost {
  background: transparent !important;
  color: var(--brand) !important;
  border: 1px solid var(--brand) !important;
  transition: background-color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out) !important;
}
/* Hover only where the pointer can hover: on a touch screen it sticks after the tap.
   The press is for everyone. */
@media (hover: hover) and (pointer: fine) {
  .btn-ink:hover { background: var(--brand-strong) !important; }
  .btn-ghost:hover { background: var(--brand-tint) !important; }
}
.btn-ink:active,
.btn-ghost:active { transform: scale(0.97); }
```

(f) `.editorial-input .v-label`: `color: var(--ink-mute) !important;` → `color: var(--ink-muted) !important;`. `.field-label`: `color: var(--ink-soft);` → `color: var(--ink-muted);`.

(g) Replace the `.error-strip` comment and rule, and the `.warn-strip` comment and rule, with:

```css
/* A request that failed. --error, never a severity colour: a failure is not a finding.
   Pair with .mono-line for the meta typography. */
.error-strip {
  border: 1px solid var(--error);
  background: var(--error-tint);
  color: var(--error);
  padding: 10px 14px;
  font-size: 0.8rem;
}

/* A result that was NOT looked up, which is not a failure: a name the reference data
   does not contain, or a chat answer with no lookup behind it. The caution colours carry
   the state; the text stays --ink so it reads. */
.warn-strip {
  border: 1px solid var(--sev-caution);
  border-left: 3px solid var(--sev-caution-text);
  background: var(--sev-caution-tint);
  color: var(--ink);
  padding: 10px 14px;
  font-size: 0.8rem;
}
```

(h) `.paper-card`: `background: var(--paper-warm);` → `background: var(--surface-card);`.

(i) Delete the `/* ---------- Chips ---------- */` section (the `.v-chip { … }` rule). No `<v-chip>` exists in `src`. Confirm with `grep -rn "v-chip" src --include=*.vue`, which should print nothing.

(j) Selection: `::selection { background: var(--amber); color: var(--paper-warm); }` → `::selection { background: var(--brand-tint); color: var(--ink); }`.

(k) Prose:
- In `.editorial-prose p, .editorial-prose li`: `color: var(--ink-soft);` → `color: var(--ink-muted);`.
- `.editorial-prose li::marker { color: var(--amber); }` → `.editorial-prose li::marker { color: var(--brand); }`.
- In `.editorial-prose a`: `color: var(--amber);` → `color: var(--brand);`, and `border-bottom: 1px solid var(--amber);` → `border-bottom: 1px solid var(--brand);`.
- In `.editorial-prose .prose-note`: `color: var(--ink-mute);` → `color: var(--ink-muted);`.

(l) Print: `:root { --paper: #fff; --paper-warm: #fff; }` → `:root { --surface-page: #fff; --surface-panel: #fff; --surface-card: #fff; }`.

- [ ] **Step 7: Mirror the palette in the Vuetify theme**

In `medguard/src/plugins/vuetify.js`, replace the `theme: { … }` block with:

```js
  theme: {
    defaultTheme: 'medguard',
    themes: {
      // Mirrors the tokens in src/assets/medguard.css; change the two together.
      medguard: {
        dark: false,
        colors: {
          primary:         '#3B4598', // --brand
          secondary:       '#F3F4FA', // --surface-panel
          background:      '#FAFBFE', // --surface-page
          surface:         '#FFFFFF', // --surface-card
          'on-surface':    '#1A1E30', // --ink
          'on-background': '#1A1E30', // --ink
          error:           '#9E2D28', // --error: v-alert type="error" is a failed request
          info:            '#3B4598', // --brand: information is not a severity
          success:         '#247448', // --sev-ok-text
          warning:         '#97570D', // --sev-caution-text, never the brand
        },
      },
    },
  },
```

- [ ] **Step 8: Load Atkinson Hyperlegible Next**

In `medguard/index.html`, replace line 9 (the Google Fonts `<link>`) with:

```html
    <link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;600;700&family=Fraunces:opsz,wght,SOFT,WONK@9..144,300..900,0..100,0..1&family=JetBrains+Mono:wght@300;400;500;700&display=swap" rel="stylesheet">
```

This URL was verified on 2026-10-10: it returns `@font-face` rules for weights 400, 600 and 700.

- [ ] **Step 9: Drop the grain class from the app shell**

In `medguard/src/App.vue`, change `<v-main class="paper-bg">` to `<v-main>`.

- [ ] **Step 10: Verify**

Run:
```bash
cd "$REPO/medguard" && npm run test && npm run lint && npm run build
grep -nE -- "var\(--(paper|forest|amber|moss|crimson|tint-|ink-soft|ink-mute)\b" src/assets/medguard.css
```
Expected:
- All tests pass, lint is clean and the build succeeds.
- The grep prints only the `.severity-block` rules, which Task 3 replaces, and `.underline-grow`, which Task 7 deletes.

- [ ] **Step 11: Commit**

```bash
cd "$REPO" && git add medguard/src/assets/medguard.css medguard/src/assets/tokens.test.js medguard/src/plugins/vuetify.js medguard/index.html medguard/src/App.vue
git commit -m "Prescription ink palette: tokens, contrast test, theme, Atkinson Hyperlegible Next"
```

---

### Task 2: The mark, everywhere

**Files:**
- Create: `medguard/src/components/BrandMark.vue`, `medguard/src/components/BrandMark.test.js`, `medguard/src/views/HomeView.test.js`
- Create: `medguard/public/favicon.svg`, `medguard/public/favicon-32.png`, `medguard/public/apple-touch-icon.png`
- Delete: `medguard/public/favicon.png`, `medguard/src/assets/images/medguard-logo.svg`
- Modify: `medguard/index.html:5`, `medguard/src/assets/medguard.css` (add `.brand-word`)
- Modify: `NavBar.vue`, `AppFooter.vue`, `LoginView.vue`, `SignupView.vue`, `HomeView.vue` (whole file), `EditorialEmptyState.vue` (whole file)

**Interfaces:**
- Consumes: Task 1 tokens.
- Produces:
  - `BrandMark` props: `size: Number|String = 32` (a number is pixels; a string such as `'0.8em'` is passed through), `variant: 'colour'|'mono'|'on-ink' = 'colour'`, `animate: Boolean = false`.
  - The root `<svg class="brand-mark">` is always `aria-hidden`.
  - Global class `.brand-word` for the wordmark.
  - `EditorialEmptyState` no longer takes `glyph`.

- [ ] **Step 1: Write the failing mark test**

Create `medguard/src/components/BrandMark.test.js`:

```js
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import BrandMark from './BrandMark.vue'

describe('BrandMark', () => {
  it('draws the two halves of the shield, hidden from assistive technology', () => {
    // Decorative: everywhere it appears, "MedGuard" is also written in text.
    const svg = mount(BrandMark).find('svg')
    expect(svg.findAll('path')).toHaveLength(2)
    expect(svg.attributes('aria-hidden')).toBe('true')
  })

  it('takes a variant and a size in pixels or ems', () => {
    const svg = mount(BrandMark, { props: { variant: 'on-ink', size: '0.8em' } }).find('svg')
    expect(svg.classes()).toContain('brand-mark--on-ink')
    expect(svg.attributes('width')).toBe('0.8em')
  })

  it('animates only when the caller asks', () => {
    expect(mount(BrandMark).classes()).not.toContain('is-animated')
    expect(mount(BrandMark, { props: { animate: true } }).classes()).toContain('is-animated')
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/components/BrandMark.test.js`
Expected: FAIL, `Failed to resolve import "./BrandMark.vue"`.

- [ ] **Step 3: Write the mark**

Create `medguard/src/components/BrandMark.vue`:

```vue
<template>
  <svg
    class="brand-mark"
    :class="[`brand-mark--${variant}`, { 'is-animated': animate }]"
    :width="size"
    :height="size"
    viewBox="0 0 64 64"
    aria-hidden="true"
    focusable="false"
  >
    <path class="half half--left" d="M30.5 15.5 L19.5 9.5 L9 13 L9 31 C9 45 18.5 53.5 30.5 58.5 Z" />
    <path class="half half--right" d="M33.5 15.5 L44.5 9.5 L55 13 L55 31 C55 45 45.5 53.5 33.5 58.5 Z" />
  </svg>
</template>

<script setup>
// The MedGuard mark: two halves of a shield held together, two medicines guarded as a
// pair. The top edges fall to the seam and draw the M. Always decorative: every place it
// appears also says "MedGuard" in text.
defineProps({
  // A number is pixels; a string such as "0.8em" sizes it with the surrounding type.
  size: { type: [Number, String], default: 32 },
  // 'colour' on light surfaces, 'on-ink' on the dark footer and sign-in panel, 'mono' to
  // take the surrounding text colour.
  variant: { type: String, default: 'colour' },
  // Home only, once per visit; the caller decides. The halves meet.
  animate: { type: Boolean, default: false },
})
</script>

<style scoped>
.brand-mark { display: block; flex: none; }
.brand-mark--colour .half--left { fill: var(--brand); }
.brand-mark--colour .half--right { fill: var(--brand-half); }
.brand-mark--on-ink .half--left { fill: var(--surface-page); }
.brand-mark--on-ink .half--right { fill: var(--brand-half); }
.brand-mark--mono .half { fill: currentColor; }

.brand-mark.is-animated .half { animation: var(--dur-brand) var(--ease-out) both; }
.brand-mark.is-animated .half--left { animation-name: half-meet-left; }
.brand-mark.is-animated .half--right { animation-name: half-meet-right; }
@keyframes half-meet-left { from { opacity: 0; transform: translateX(-7px); } }
@keyframes half-meet-right { from { opacity: 0; transform: translateX(7px); } }
</style>
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx vitest run src/components/BrandMark.test.js`
Expected: PASS, 3 tests.

- [ ] **Step 5: Add the wordmark class**

In `medguard/src/assets/medguard.css`, directly after the `.data-token { … }` rule, add:

```css
/* ---------- Wordmark ----------
   "MedGuard" beside the mark. One setting, so the lockup reads the same everywhere. */
.brand-word {
  font-family: var(--font-display);
  font-weight: 560;
  font-variation-settings: "opsz" 144, "SOFT" 40, "WONK" 0;
  letter-spacing: -0.02em;
  line-height: 1;
}
```

- [ ] **Step 6: Favicons**

Create `medguard/public/favicon.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <path fill="#3B4598" d="M30.5 15.5 L19.5 9.5 L9 13 L9 31 C9 45 18.5 53.5 30.5 58.5 Z"/>
  <path fill="#8790D6" d="M33.5 15.5 L44.5 9.5 L55 13 L55 31 C55 45 45.5 53.5 33.5 58.5 Z"/>
</svg>
```

Render the two PNGs. The commands were verified on this machine on 2026-10-10:

```bash
F="$SP/favicons"; mkdir -p "$F"; cp "$REPO/medguard/public/favicon.svg" "$F/mark.svg"
printf '%s' '<!doctype html><style>html,body{margin:0;background:transparent}img{display:block;width:32px;height:32px}</style><img src="mark.svg">' > "$F/f32.html"
printf '%s' '<!doctype html><style>html,body{margin:0;background:#FAFBFE}img{display:block;width:132px;height:132px;margin:24px}</style><img src="mark.svg">' > "$F/f180.html"
CH="/c/Program Files/Google/Chrome/Application/chrome.exe"; UD="$(cygpath -w "$F/profile")"
"$CH" --headless=new --disable-gpu --user-data-dir="$UD" --hide-scrollbars --default-background-color=00000000 --window-size=32,32 --screenshot="$(cygpath -w "$REPO/medguard/public/favicon-32.png")" "file:///$(cygpath -m "$F/f32.html")"
"$CH" --headless=new --disable-gpu --user-data-dir="$UD" --hide-scrollbars --window-size=180,180 --screenshot="$(cygpath -w "$REPO/medguard/public/apple-touch-icon.png")" "file:///$(cygpath -m "$F/f180.html")"
python -c "from PIL import Image; [print(f, Image.open(f).size, Image.open(f).mode) for f in ['$REPO/medguard/public/favicon-32.png', '$REPO/medguard/public/apple-touch-icon.png']]"
```

Expected:
- `(32, 32) RGBA` and `(180, 180) RGB`. Chrome also prints a harmless `external_registry_loader_win` error line.
- Open `apple-touch-icon.png`: the two halves sit centred on a pale field.

In `medguard/index.html`, replace line 5 (`<link rel="icon" href="/favicon.png">`) with:

```html
    <link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

Then: `cd "$REPO" && git rm medguard/public/favicon.png`.

- [ ] **Step 7: Navbar**

In `medguard/src/components/NavBar.vue`:

Template. Replace the router-link's two spans:

```vue
    <router-link to="/" class="d-flex align-center text-decoration-none nav-mark">
      <BrandMark :size="34" />
      <span class="ms-3 brand-word nav-title">{{ site.name }}</span>
    </router-link>
```

Script: add `import BrandMark from '@/components/BrandMark.vue'` after the `site` import.

Replace the whole `<style scoped>` block with:

```css
<style scoped>
.nav-bar {
  border-bottom: 1px solid var(--ink);
  backdrop-filter: blur(4px);
  background-color: rgba(250, 251, 254, 0.85) !important; /* --surface-page */
}
.nav-mark { color: var(--ink); }
.nav-title { font-size: 1.5rem; }
.nav-links { gap: 30px; }
.nav-link {
  font-family: var(--font-body);
  font-size: 0.95rem;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--ink);
  text-decoration: none;
  background: none;
  border: none;
  cursor: pointer;
  display: inline-flex;
  align-items: baseline;
  padding: 6px 0;
  position: relative;
}
.nav-link::after {
  content: "";
  position: absolute;
  left: 0; bottom: 0; height: 1px; width: 100%;
  background: var(--brand);
  transform: scaleX(0);
  transform-origin: right;
  transition: transform var(--dur-base) var(--ease-out);
}
.nav-link:hover::after { transform: scaleX(1); transform-origin: left; }
.nav-link.router-link-active { color: var(--brand); }
.nav-link.router-link-active::after { transform: scaleX(1); }
</style>
```

- [ ] **Step 8: Footer**

In `medguard/src/components/AppFooter.vue`:

Template. Replace `<div class="font-display footer-mark">{{ site.name }}</div>` with:

```vue
        <div class="footer-brand">
          <BrandMark :size="30" variant="on-ink" />
          <span class="brand-word footer-mark">{{ site.name }}</span>
        </div>
```

Script: add `import BrandMark from '@/components/BrandMark.vue'`.

Replace the whole `<style scoped>` block with:

```css
<style scoped>
.footer-shell {
  border-top: 3px solid var(--brand);
  background-color: var(--ink) !important;
  color: var(--surface-page);
  flex-direction: column;
  align-items: stretch !important;
}
.footer-shell .label-eyebrow { color: var(--on-ink-muted); }
.footer-row {
  display: grid;
  grid-template-columns: 1.4fr 1fr 1fr 1.2fr;
  gap: 32px;
  width: 100%;
}
@media (max-width: 860px) {
  .footer-row { grid-template-columns: 1fr 1fr; gap: 28px; }
}
@media (max-width: 520px) {
  .footer-row { grid-template-columns: 1fr; gap: 24px; }
}
.footer-brand { display: flex; align-items: center; gap: 12px; }
.footer-mark { font-size: 1.8rem; color: var(--surface-page); }
.mono-line {
  font-family: var(--font-body);
  font-size: 0.82rem;
  color: var(--on-ink-muted);
  letter-spacing: 0.01em;
}
.footer-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
.footer-link {
  font-family: var(--font-body);
  font-size: 0.9rem;
  color: var(--on-ink-muted);
  text-decoration: none;
  border-bottom: 1px solid transparent;
  transition: border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);
}
.footer-link:hover { color: var(--surface-page); border-bottom-color: var(--surface-page); }
.footer-email {
  color: var(--surface-page);
  text-decoration: none;
  border-bottom: 1px solid rgba(250, 251, 254, 0.3);
}
.footer-email:hover { border-bottom-color: var(--surface-page); }
.footer-icon {
  width: 36px; height: 36px;
  border: 1px solid rgba(250, 251, 254, 0.35);
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--on-ink-muted);
  transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out),
    border-color var(--dur-fast) var(--ease-out);
}
.footer-icon:hover { background: var(--surface-page); color: var(--ink); border-color: var(--surface-page); }
.footer-rule {
  border-top: 1px solid rgba(250, 251, 254, 0.2);
  margin-top: 24px;
  width: 100%;
}
.footer-bottom {
  display: flex; justify-content: space-between; margin-top: 14px; width: 100%;
  gap: 16px; flex-wrap: wrap;
}
</style>
```

- [ ] **Step 9: Sign-in and sign-up panels**

Apply every row of this table to **both** `medguard/src/views/LoginView.vue` and `medguard/src/views/SignupView.vue`. The two share one shell. A row whose selector does not exist in a file does not apply to it.

| Where | Find | Replace |
|---|---|---|
| template | `<div class="login-card ink-rise">` | `<div class="login-card">` |
| template | `<img :src="medguardLogo" alt="MedGuard" class="aside-logo" />` | `<BrandMark :size="88" variant="on-ink" class="aside-logo" />` |
| template | `<div class="font-display aside-name">MedGuard</div>` | `<div class="brand-word aside-name">MedGuard</div>` |
| script | `import medguardLogo from '@/assets/images/medguard-logo.svg'` | `import BrandMark from '@/components/BrandMark.vue'` |
| `.login-card` | `background: var(--paper-warm);` | `background: var(--surface-card);` |
| `.login-aside` | `color: var(--paper-warm);` | `color: var(--surface-page);` |
| `.login-aside` | `rgba(244,239,230,0.05)` (both) | `rgba(250,251,254,0.05)` |
| `.aside-top` (and `.aside-bottom`) | `color: var(--paper-deep);` | `color: var(--on-ink-muted);` |
| `.aside-top .label-eyebrow…` | `color: var(--amber);` | `color: var(--on-ink-muted);` |
| `.aside-logo { … }` | the whole rule (width, filter, opacity, margin) | `.aside-logo { margin: 0 auto 18px; }` |
| `.aside-name { … }` | the whole rule | `.aside-name { font-size: 3rem; color: var(--surface-page); }` |
| `.aside-sub` | `color: var(--amber-soft);` | `color: var(--on-ink-muted);` |
| `.aside-quote` | `rgba(244,239,230,0.25)` | `rgba(250,251,254,0.25)` |
| `.quote-text` | `color: var(--paper-deep);` | `color: var(--on-ink-muted);` |
| `.quote-mark` | `color: var(--amber);` | `color: var(--surface-page);` |
| `.form-title em` | `color: var(--amber);` | `color: var(--brand);` |
| `.form-sub` | `color: var(--ink-soft);` | `color: var(--ink-muted);` |
| `.reveal` | `color: var(--forest);` | `color: var(--brand);` |
| `.error-note` | `var(--crimson)` | `var(--error)` |
| `.alt-divider-text` (Login) | `color: var(--ink-soft);` | `color: var(--ink-muted);` |
| `.consent-note` (Signup) | `color: var(--ink-soft);` | `color: var(--ink-muted);` |
| `.form-link` | `color: var(--amber);` and `border-bottom: 1px solid var(--amber);` | `color: var(--brand);` and `border-bottom: 1px solid var(--brand);` |

- [ ] **Step 10: Write the failing Home test**

Create `medguard/src/views/HomeView.test.js`:

```js
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'

vi.mock('@/util/firebase', () => ({ auth: {}, googleProvider: {} }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn(), signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(), signOut: vi.fn(),
}))
vi.mock('@/util/api', () => ({ api: {} }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import HomeView from './HomeView.vue'

const open = () => mount(HomeView, { global: { plugins: [createPinia()], stubs: { 'v-btn': true } } })

describe('Home', () => {
  it('plays the mark once per visit, not on every return to the page', () => {
    expect(open().find('.brand-mark').classes()).toContain('is-animated')
    expect(open().find('.brand-mark').classes()).not.toContain('is-animated')
  })

  it('names the product in text beside the mark', () => {
    expect(open().find('h1').text()).toBe('MedGuard')
  })
})
```

Run: `npx vitest run src/views/HomeView.test.js`
Expected: FAIL, `.brand-mark` not found.

- [ ] **Step 11: Rewrite Home**

Replace `medguard/src/views/HomeView.vue` entirely with:

```vue
<template>
  <div class="editorial-container">
    <!-- Masthead: the mark and the name. The one moment of motion on the site. -->
    <header class="masthead">
      <div class="masthead-kicker label-eyebrow">Drug-interaction reference</div>

      <h1 class="masthead-title">
        <BrandMark size="0.78em" :animate="playMoment" />
        <span class="brand-word masthead-word" :class="{ 'is-animated': playMoment }">MedGuard</span>
      </h1>

      <div class="masthead-rule"></div>

      <p class="masthead-tagline">
        A quiet, careful instrument for those who dispense.<br />
        Drug-interaction lookups, brand and generic resolution, and grounded enquiry,
        kept like specimens and read like a journal.
      </p>
    </header>

    <!-- Premise -->
    <section class="hero">
      <div class="label-eyebrow mb-3">Premise</div>
      <p class="hero-lead">
        MedGuard is the careful pharmacist's second set of eyes.
        Built for clinics, retail counters, and after-hours dispensing: quiet enough
        to disappear, precise enough to catch what mustn't be missed.
      </p>

      <div class="hero-cta-row mt-8">
        <v-btn class="btn-ink" size="x-large" @click="handleGetStarted">
          {{ authStore.isAuthenticated ? 'Open the checker →' : 'Sign in to begin →' }}
        </v-btn>
        <span class="hero-cta-meta">
          <span class="dot"></span>{{ authStore.isAuthenticated ? 'Authenticated' : 'Restricted access' }}
        </span>
      </div>
    </section>

    <!-- Three columns of editorial features -->
    <section class="columns">
      <article v-for="col in columns" :key="col.title" class="column">
        <div class="column-head">
          <span class="label-eyebrow">{{ col.tag }}</span>
        </div>
        <h2 class="column-title">{{ col.title }}</h2>
        <p class="column-body">{{ col.body }}</p>
        <div class="column-foot mono-line">{{ col.foot }}</div>
      </article>
    </section>
  </div>
</template>

<script>
// Module scope, so it survives navigation and resets on reload: the mark's moment plays
// once per visit, not every time Home is shown again.
let momentPlayed = false
</script>

<script setup>
import { onDeactivated, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/store'
import BrandMark from '@/components/BrandMark.vue'

const authStore = useAuthStore()
const router = useRouter()

// Home is kept alive, and a kept-alive page's CSS animations replay when it is shown
// again, so the class goes as soon as the visitor leaves.
const playMoment = ref(!momentPlayed)
momentPlayed = true
onDeactivated(() => {
  playMoment.value = false
})

const columns = [
  {
    tag: 'On interactions',
    title: 'The pairs that matter.',
    body: 'Add the medicines in hand and MedGuard cross-references them against published data, surfacing the contraindications, toxicities, and quiet incompatibilities a busy counter might miss.',
    foot: 'Cross-checked · Ranked · Cautious',
  },
  {
    tag: 'On names',
    title: 'One medicine, every name.',
    body: 'Brand or generic, MedGuard resolves them to the same record. Panadol and paracetamol, Advil and ibuprofen, all land on the interaction that counts, with the drug\'s class alongside.',
    foot: 'Brand · Generic · Class',
  },
  {
    tag: 'On evidence',
    title: 'Severity, never guessed.',
    body: 'Every severity is a fixed lookup against published DDInter data, read back unchanged, never a figure a model invented. A returned value can always be traced to its source.',
    foot: 'Fixed · Sourced · Auditable',
  },
]

function handleGetStarted() {
  router.push(authStore.isAuthenticated ? '/check' : '/login')
}
</script>

<style scoped>
/* Masthead */
.masthead { text-align: center; padding-bottom: 32px; }
.masthead-kicker { display: block; margin-bottom: 24px; }
.masthead-title {
  display: inline-flex;
  align-items: center;
  gap: 0.16em;
  font-size: clamp(3rem, 10vw, 7.5rem);
  color: var(--ink);
  margin: 0;
}
/* The name settles while the halves meet, and finishes with them. */
.masthead-word.is-animated {
  animation: word-in calc(var(--dur-brand) * 0.6) var(--ease-out) calc(var(--dur-brand) * 0.4) both;
}
@keyframes word-in { from { opacity: 0; } }
.masthead-rule {
  width: 80%; max-width: 720px;
  height: 1px; background: var(--ink);
  margin: 36px auto 24px;
  position: relative;
}
.masthead-rule::before, .masthead-rule::after {
  content: "✦"; position: absolute; top: -10px;
  color: var(--ink-muted); font-size: 0.9rem;
}
.masthead-rule::before { left: -4px; }
.masthead-rule::after  { right: -4px; }
.masthead-tagline {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 1.15rem;
  color: var(--ink-muted);
  max-width: 640px;
  margin: 0 auto;
  line-height: 1.6;
}

/* Premise */
.hero {
  margin-top: 80px;
  padding-top: 48px;
  border-top: 1px solid var(--ink);
}
.hero-lead {
  font-family: var(--font-display);
  font-size: clamp(1.5rem, 3vw, 2.2rem);
  line-height: 1.3;
  color: var(--ink);
  letter-spacing: -0.015em;
  margin: 0;
  max-width: 38ch;
}
.hero-cta-row { display: flex; align-items: center; gap: 24px; flex-wrap: wrap; }
.hero-cta-meta {
  font-family: var(--font-body);
  font-size: 0.8rem;
  color: var(--ink-muted);
  letter-spacing: 0;
  display: inline-flex; align-items: center; gap: 8px;
}
.hero-cta-meta .dot {
  width: 7px; height: 7px; background: var(--brand); border-radius: 50%;
  box-shadow: 0 0 0 3px var(--brand-tint);
}

/* Columns */
.columns {
  margin-top: 80px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0;
  border-top: 1px solid var(--ink);
  border-bottom: 1px solid var(--ink);
}
@media (max-width: 900px) { .columns { grid-template-columns: 1fr; } }
.column {
  padding: 36px 32px;
  border-right: 1px solid var(--rule);
  position: relative;
  transition: background var(--dur-fast) var(--ease-out);
}
.column:hover { background: var(--surface-card); }
.column:last-child { border-right: none; }
@media (max-width: 900px) {
  .column { border-right: none; border-bottom: 1px solid var(--rule); }
  .column:last-child { border-bottom: none; }
}
.column-head {
  display: flex; flex-direction: column; align-items: flex-start; gap: 12px;
  margin-bottom: 18px;
}
.column-head::before {
  content: "";
  width: 28px; height: 3px;
  background: var(--brand);
}
.column-title {
  font-family: var(--font-display);
  font-size: 1.65rem;
  font-weight: 450;
  letter-spacing: -0.02em;
  line-height: 1.1;
  margin: 0 0 14px;
  color: var(--ink);
}
.column-body {
  font-size: 0.96rem;
  line-height: 1.6;
  color: var(--ink-muted);
  margin-bottom: 18px;
}
.column-foot {
  border-top: 1px solid var(--rule);
  padding-top: 12px;
}

/* Closing */
.closing-row {
  display: flex; justify-content: space-between;
  margin-top: 32px;
}
</style>
```

Run: `npx vitest run src/views/HomeView.test.js`. Expected: PASS, 2 tests.

- [ ] **Step 12: The empty state takes the mono mark**

Replace `medguard/src/components/EditorialEmptyState.vue` entirely with:

```vue
<template>
  <div class="readout-empty">
    <div class="readout-stamp">{{ stamp }}</div>
    <BrandMark variant="mono" :size="56" class="readout-mark" />
    <p class="readout-text"><slot /></p>
  </div>
</template>

<script setup>
// The "waiting specimen tray" placeholder shared by the checker, Compare and My medicines
// readouts. `stamp` is the corner label; the default slot carries the prompt text (may
// include <em> emphasis).
import BrandMark from '@/components/BrandMark.vue'

defineProps({
  stamp: { type: String, required: true },
})
</script>

<style scoped>
.readout-empty {
  border: 1px dashed var(--rule-strong);
  background: var(--surface-card);
  padding: 48px 32px;
  text-align: center;
  min-height: 280px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  position: relative;
}
@media (max-width: 900px) { .readout-empty { min-height: 200px; padding: 36px 24px; } }
.readout-stamp {
  position: absolute;
  top: 18px; left: 18px;
  font-family: var(--font-body);
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted);
  border: 1px solid var(--rule);
  padding: 3px 9px;
}
.readout-mark { color: var(--rule-strong); }
.readout-text {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 1.05rem;
  line-height: 1.5;
  color: var(--ink-muted);
  max-width: 40ch;
  margin: 0;
}
.readout-text :deep(em) { color: var(--brand); font-style: italic; }
</style>
```

- [ ] **Step 13: Delete the raster logo and prove nothing points at it**

```bash
cd "$REPO" && git rm medguard/src/assets/images/medguard-logo.svg
cd medguard && grep -rnE "℞|medguard-logo|favicon\.png|glyph=" src index.html public; grep -rnE "(^|[^-])filter:" src
```

Expected: both greps print nothing. The only `filter` left is `backdrop-filter` in `NavBar.vue`.

- [ ] **Step 14: Verify and commit**

Run: `npm run test && npm run lint && npm run build`. Expected: all pass. The build no longer emits a `medguard-logo-*.svg` asset.

```bash
cd "$REPO" && git add medguard/src/components/BrandMark.vue medguard/src/components/BrandMark.test.js medguard/src/views/HomeView.test.js medguard/public/favicon.svg medguard/public/favicon-32.png medguard/public/apple-touch-icon.png medguard/index.html medguard/src/assets/medguard.css medguard/src/components/NavBar.vue medguard/src/components/AppFooter.vue medguard/src/views/LoginView.vue medguard/src/views/SignupView.vue medguard/src/views/HomeView.vue medguard/src/components/EditorialEmptyState.vue
git commit -m "Draw the split M-shield mark and use it everywhere"
```

(The two `git rm` deletions are already staged.)

---

### Task 3: Severity display: Not graded, compact rows, counts

**Files:**
- Modify: `medguard/src/config/severity.js` (whole file), `medguard/src/config/severity.test.js`
- Create: `medguard/src/components/SeverityCounts.vue`, `medguard/src/components/SeverityBlock.test.js`
- Modify: `medguard/src/components/SeverityBlock.vue` (whole file)
- Modify: `medguard/src/assets/medguard.css` (replace `.severity-block` with badges; print list)

**Interfaces:**
- Consumes: Task 1 tokens and motion tokens.
- Produces:
  - `severityDisplay[k]` has `{ label, icon, tone, rank, note }`, where `tone` is one of `'critical' | 'caution' | 'ok'`. The old `color` and `blockClass` are gone.
  - `badgeFor(interaction)` returns the display object, or the Not graded one with `tone: 'ungraded'`.
  - `severitySummary(list)` returns `{ critical, caution, notGraded, compatible, total }`.
  - `levelRank(level)` returns a number.
  - `pairKey(row)` returns a string.
  - `freshPairs(prev, next)` returns a `Set<string>` of pair keys.
  - `SeverityCounts` takes props `{ interactions: Array }`.
  - `SeverityBlock` takes props `{ interaction: Object, fresh: Boolean }`. The `left` and `right` props are removed. Its root is `<details class="sev-row sev-row--{tone}">`.
  - Global classes: `.sev-badge`, `.sev-badge--{critical,caution,ungraded,ok,gap}`.

- [ ] **Step 1: Write the failing display tests**

In `medguard/src/config/severity.test.js`:
- Change the import to `import { badgeFor, freshPairs, levelRank, pairKey, severityDisplay, severityFor, severityRank, severitySummary } from './severity'`.
- Replace the `'labels and block classes match the design intent'` test with:

```js
  it('labels and tones match the design intent', () => {
    expect(severityDisplay.critical.label).toBe('Critical')
    expect(severityDisplay.critical.tone).toBe('critical')
    expect(severityDisplay.caution.tone).toBe('caution')
    expect(severityDisplay.compatible.tone).toBe('ok')
  })
```

Replace the `'summarises interaction counts by severity'` test with:

```js
  it('summarises interaction counts by severity', () => {
    const s = severitySummary([
      { severity: 'critical' },
      { severity: 'caution' },
      { severity: 'caution' },
      { severity: 'compatible' },
      { severity: 'nonsense' }, // unknown counted as caution
    ])
    expect(s).toEqual({ critical: 1, caution: 3, notGraded: 0, compatible: 1, total: 5 })
    expect(severitySummary()).toEqual({ critical: 0, caution: 0, notGraded: 0, compatible: 0, total: 0 })
  })
```

Then append inside the `describe`:

```js
  it('labels DDInter Unknown as not graded without changing the severity', () => {
    const row = { severity: 'caution', level: 'Unknown' }
    expect(badgeFor(row).label).toBe('Not graded')
    expect(badgeFor(row).tone).toBe('ungraded')
    expect(badgeFor(row).rank).toBe(severityRank('caution'))
    expect(badgeFor({ severity: 'caution', level: 'Moderate' })).toBe(severityDisplay.caution)
    expect(badgeFor({ severity: 'critical', level: 'Major' })).toBe(severityDisplay.critical)
  })

  it('counts not-graded rows apart, and every row exactly once', () => {
    const s = severitySummary([
      { severity: 'caution', level: 'Moderate' },
      { severity: 'caution', level: 'Unknown' },
      { severity: 'critical', level: 'Major' },
    ])
    expect(s).toEqual({ critical: 1, caution: 1, notGraded: 1, compatible: 0, total: 3 })
    expect(s.critical + s.caution + s.notGraded + s.compatible).toBe(s.total)
  })

  it('orders DDInter levels worst first, an ungraded row last', () => {
    const order = ['Unknown', 'Minor', 'Moderate'].sort((a, b) => levelRank(a) - levelRank(b))
    expect(order).toEqual(['Moderate', 'Minor', 'Unknown'])
    expect(levelRank(undefined)).toBe(levelRank('Unknown'))
  })

  it('names a pair the same whichever way round it comes', () => {
    expect(pairKey({ drug_1: 'Warfarin', drug_2: 'Aspirin' }))
      .toBe(pairKey({ drug_1: 'Aspirin', drug_2: 'Warfarin' }))
  })

  it('marks only the pairs a re-check added', () => {
    const a = { drug_1: 'Warfarin', drug_2: 'Aspirin' }
    const b = { drug_1: 'Warfarin', drug_2: 'Simvastatin' }
    expect([...freshPairs([a], [b, a])]).toEqual([pairKey(b)])
    expect(freshPairs([a, b], [a]).size).toBe(0) // removing a medicine adds nothing
    expect(freshPairs([a], [a]).size).toBe(0)
  })
```

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run src/config/severity.test.js`
Expected: FAIL, `badgeFor is not a function` (and `tone` undefined).

- [ ] **Step 3: Write the display map**

Replace `medguard/src/config/severity.js` entirely with:

```js
import { mdiAlert, mdiAlertOctagon, mdiCheckDecagram } from '@mdi/js'
// DISPLAY mapping for interaction severity.
//
// The severity VALUE is decided once, server-side, by a fixed DDInter lookup
// (medguard-api/src/util/severity.js). This file only decides how an
// already-decided severity looks: a distinct shape (mdi icon) + a text label that
// reads without relying on colour — satisfying "severity shown by text and shape,
// not colour alone". It holds NO clinical logic; never derive severity from here.

export const severityDisplay = {
  critical: {
    label: 'Critical',
    icon: mdiAlertOctagon, // octagon shape
    tone: 'critical',
    rank: 0, // most severe first when ordering
    note: 'Contraindicated or high-risk. Review before dispensing.',
  },
  caution: {
    label: 'Caution',
    icon: mdiAlert, // triangle shape
    tone: 'caution',
    rank: 1,
    note: 'Interaction on record. Weigh against the clinical context.',
  },
  compatible: {
    label: 'Compatible',
    icon: mdiCheckDecagram, // badge/check shape
    tone: 'ok',
    rank: 2,
    note: 'No interaction recorded in the reference data.',
  },
}

// DDInter's own "Unknown" level: the source lists the pair without grading it (18.6% of
// stored rows). The severity stays caution, decided server-side; only the badge differs,
// so an ungraded row is never read as a graded Moderate one. Reading `level` here is
// display, not derivation: nothing in this file changes a severity.
const NOT_GRADED = {
  ...severityDisplay.caution,
  label: 'Not graded',
  tone: 'ungraded',
  note: 'Listed by DDInter without a severity grade. An interaction is on record.',
}

// Falls back to caution for an unrecognised value so an unknown severity is never
// rendered as reassuring.
export function severityFor(severity) {
  return severityDisplay[severity] || severityDisplay.caution
}

// The badge for one interaction row: its severity's display, or "Not graded" when DDInter
// lists the pair at level Unknown.
export function badgeFor(interaction) {
  const display = severityFor(interaction?.severity)
  return display === severityDisplay.caution && interaction?.level === 'Unknown' ? NOT_GRADED : display
}

// Sort key for "most severe first". Reads the display rank of an already-decided
// severity; never derives severity itself.
export function severityRank(severity) {
  return severityFor(severity).rank
}

// Within one severity, DDInter's own grading: Moderate before Minor, an ungraded row last.
// Display order only.
const LEVEL_ORDER = { Major: 0, Moderate: 1, Minor: 2, Unknown: 3 }
export function levelRank(level) {
  return LEVEL_ORDER[level] ?? LEVEL_ORDER.Unknown
}

// Counts an interaction list for the results summary. Pure display aggregation — no
// clinical logic. Not-graded rows are counted apart from graded cautions, so the numbers
// in the summary match the badges on the rows.
const COUNT_KEY = { critical: 'critical', caution: 'caution', ungraded: 'notGraded', ok: 'compatible' }
export function severitySummary(interactions = []) {
  const counts = { critical: 0, caution: 0, notGraded: 0, compatible: 0, total: 0 }
  for (const it of interactions) {
    counts[COUNT_KEY[badgeFor(it).tone]] += 1
    counts.total += 1
  }
  return counts
}

// A pair's identity, whichever way round the API names it.
export function pairKey(it) {
  return [it.drug_1, it.drug_2].sort().join('\u0001')
}

// Pairs in `next` that `prev` did not hold: what the last re-check added. It marks a
// change the pharmacist caused and says nothing about severity.
export function freshPairs(prev = [], next = []) {
  const before = new Set(prev.map(pairKey))
  return new Set(next.map(pairKey).filter((k) => !before.has(k)))
}
```

- [ ] **Step 4: Run the display tests and watch them pass**

Run: `npx vitest run src/config/severity.test.js`
Expected: PASS, 10 tests.

- [ ] **Step 5: Write the failing row test**

Create `medguard/src/components/SeverityBlock.test.js`:

```js
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SeverityBlock from './SeverityBlock.vue'

const base = { drug_1: 'Warfarin', drug_2: 'Aspirin', severity: 'critical', level: 'Major' }
const row = (over = {}, props = {}) => mount(SeverityBlock, {
  props: { interaction: { ...base, ...over }, ...props },
  global: { stubs: { 'v-icon': true } },
})

describe('compact interaction row', () => {
  it('shows badge, pair and DDInter level on one line', () => {
    const head = row().find('summary').text()
    expect(head).toContain('Critical')
    expect(head).toContain('Warfarin + Aspirin')
    expect(head).toContain('Major')
  })

  it('reads an ungraded DDInter row as not graded, in the dashed form', () => {
    const w = row({ severity: 'caution', level: 'Unknown' })
    expect(w.find('summary').text()).toContain('Not graded')
    expect(w.find('.sev-badge').classes()).toContain('sev-badge--ungraded')
  })

  it('marks a pair the last re-check added, and only then', () => {
    expect(row().find('.sev-new').exists()).toBe(false)
    const fresh = row({}, { fresh: true })
    expect(fresh.find('.sev-new').text()).toBe('New')
    expect(fresh.classes()).toContain('is-fresh')
  })

  it('keeps the classes and the note behind the disclosure', () => {
    const w = row({ class_atc_1: 'B01AA', class_name_1: 'Vitamin K antagonists' })
    expect(w.find('summary').text()).not.toContain('Vitamin K antagonists')
    expect(w.find('.sev-row-body').text()).toContain('Vitamin K antagonists')
  })
})
```

Run: `npx vitest run src/components/SeverityBlock.test.js`
Expected: FAIL (no `summary`, no `.sev-badge`).

- [ ] **Step 6: Write the compact row**

Replace `medguard/src/components/SeverityBlock.vue` entirely with:

```vue
<template>
  <details class="sev-row" :class="[`sev-row--${badge.tone}`, { 'is-fresh': fresh }]">
    <summary class="sev-row-head">
      <span class="sev-badge" :class="`sev-badge--${badge.tone}`">
        <v-icon size="14" aria-hidden="true">{{ badge.icon }}</v-icon>
        {{ badge.label }}
      </span>
      <span class="sev-pair">{{ interaction.drug_1 }} + {{ interaction.drug_2 }}</span>
      <span v-if="fresh" class="sev-new">New</span>
      <span class="sev-level data-token">{{ interaction.level }}</span>
      <span class="fold-mark" aria-hidden="true">▸</span>
    </summary>

    <div class="sev-row-body">
      <!-- Plain-language line (drug-reference style): what this severity means. -->
      <p class="sev-note">{{ badge.note }}</p>
      <div v-if="interaction.class_name_1 || interaction.class_name_2" class="class-tags">
        <span v-if="interaction.class_name_1" class="class-tag mono-line">
          {{ interaction.drug_1 }} · {{ interaction.class_atc_1 }} {{ interaction.class_name_1 }}
        </span>
        <span v-if="interaction.class_name_2" class="class-tag mono-line">
          {{ interaction.drug_2 }} · {{ interaction.class_atc_2 }} {{ interaction.class_name_2 }}
        </span>
      </div>
    </div>
  </details>
</template>

<script setup>
// One interaction as a compact row: badge, pair and DDInter level, with the plain-language
// note and the drug classes behind the disclosure. The badge's label and form carry the
// severity, so it reads without colour; colour is reinforcement, never the only cue.
import { computed } from 'vue'
import { badgeFor } from '@/config/severity'

const props = defineProps({
  interaction: { type: Object, required: true },
  // Present now and absent from the previous check on this page visit.
  fresh: { type: Boolean, default: false },
})

const badge = computed(() => badgeFor(props.interaction))
</script>

<style scoped>
.sev-row {
  background: var(--surface-card);
  border: 1px solid var(--rule);
  border-left: 4px solid var(--rule);
}
.sev-row--critical { border-left-color: var(--sev-critical); }
.sev-row--caution { border-left-color: var(--sev-caution); }
.sev-row--ungraded { border-left: 4px dashed var(--sev-caution-text); }
/* A change the pharmacist caused, shown once: the tint fades; the chip stays until the
   next check, so the cue does not depend on seeing the animation. */
.sev-row.is-fresh { animation: fresh-tint var(--dur-tint) var(--ease-out); }
@keyframes fresh-tint { from { background-color: var(--brand-tint); } }

.sev-row-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 10px 14px;
  cursor: pointer;
  list-style: none;
}
.sev-row-head::-webkit-details-marker { display: none; }
.sev-pair { flex: 1 1 12rem; font-weight: 600; color: var(--ink); overflow-wrap: anywhere; }
.sev-new {
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--brand-strong);
  background: var(--brand-tint);
  border: 1px solid var(--brand);
  padding: 0 5px;
}
.sev-level { font-size: var(--step-mono); color: var(--ink-muted); }
.fold-mark { color: var(--ink-muted); transition: transform var(--dur-base) var(--ease-out); }
.sev-row[open] .fold-mark { transform: rotate(90deg); }

.sev-row-body { padding: 0 14px 12px; }
.sev-note { font-size: 0.9rem; line-height: 1.5; color: var(--ink-muted); margin: 0 0 8px; }
.class-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.class-tag {
  font-size: 0.68rem;
  color: var(--ink-muted);
  border: 1px solid var(--rule);
  padding: 2px 7px;
}
</style>
```

- [ ] **Step 7: Write the counts line**

Create `medguard/src/components/SeverityCounts.vue`:

```vue
<template>
  <div class="sev-counts">
    <span v-if="summary.critical" class="sev-badge sev-badge--critical">{{ summary.critical }} Critical</span>
    <span v-if="summary.caution" class="sev-badge sev-badge--caution">{{ summary.caution }} Caution</span>
    <span v-if="summary.notGraded" class="sev-badge sev-badge--ungraded">{{ summary.notGraded }} Not graded</span>
  </div>
</template>

<script setup>
// The counts line: at the top of the readout and, on a phone, under the medicine list on
// /check. One component, so the two cannot disagree.
import { computed } from 'vue'
import { severitySummary } from '@/config/severity'

const props = defineProps({
  interactions: { type: Array, default: () => [] },
})

const summary = computed(() => severitySummary(props.interactions))
</script>

<style scoped>
.sev-counts { display: flex; gap: 8px; flex-wrap: wrap; }
</style>
```

- [ ] **Step 8: Replace the old severity blocks with badges**

In `medguard/src/assets/medguard.css`, replace the whole `/* ---------- Interaction severity blocks ---------- */` section, from the comment through the `.severity-block.danger` line, with:

```css
/* ---------- Severity badges ----------
   Findings only. Severity is carried three ways: the label, the form (solid, dashed,
   outlined, hatched) and the colour, so it reads in greyscale and to a colour-blind eye. */
.sev-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--font-body);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 2px 7px;
  border: 1.5px solid transparent;
  white-space: nowrap;
}
.sev-badge--critical { background: var(--sev-critical); color: var(--surface-card); }
.sev-badge--caution  { background: var(--sev-caution); color: var(--ink); }
.sev-badge--ungraded {
  background: var(--surface-card);
  color: var(--sev-caution-text);
  border: 1.5px dashed var(--sev-caution-text);
}
.sev-badge--ok { background: var(--sev-ok-tint); color: var(--sev-ok-text); border-color: var(--sev-ok-text); }
.sev-badge--gap {
  color: var(--ink);
  border-color: var(--sev-gap);
  background: repeating-linear-gradient(135deg, var(--sev-gap-stripe) 0 4px, var(--surface-card) 4px 8px);
}
```

In the `@media print` block, change `.severity-block,` to `.sev-row,`.

- [ ] **Step 9: Verify**

Run: `npm run test`
Expected:
- `severity.test.js` and `SeverityBlock.test.js` pass.
- `InteractionReadout.test.js` may now fail, because it still passes `left` and `right` and finds `details` loosely. Task 4 rewrites it.
- **No other suite fails.**

Run: `npm run lint && npm run build`. Expected: clean.

- [ ] **Step 10: Commit**

```bash
cd "$REPO" && git add medguard/src/config/severity.js medguard/src/config/severity.test.js medguard/src/components/SeverityCounts.vue medguard/src/components/SeverityBlock.vue medguard/src/components/SeverityBlock.test.js medguard/src/assets/medguard.css
git commit -m "Compact severity rows; label DDInter Unknown as Not graded"
```

---

### Task 4: The readout: summary bar, source once, re-check continuity, a complete print sheet

**Files:**
- Modify: `medguard/src/components/InteractionReadout.vue` (whole file)
- Modify: `medguard/src/components/InteractionReadout.test.js`
- Modify: `medguard/src/assets/medguard.css` (`@media print`)

**Interfaces:**
- Consumes:
  - `SeverityBlock { interaction, fresh }` and `SeverityCounts { interactions }`.
  - `BrandMark { size }` from Task 2. The spec puts the mark on the print header.
  - From `severity.js`: `pairKey`, `freshPairs`, `levelRank`, `severityRank` and `severitySummary`.
- Produces:
  - `InteractionReadout` gains `updating: Boolean`. The other props are unchanged: `interactions`, `unresolved`, `duplications`, `unpublished`, `tone`, `subjectCount`, `foldCautions` and `disclaimer`.
  - Root classes are `.readout` and `.readout.is-updating`.
  - Children: `.updating-line[role=status]`, `.readout-body`, `.summary-bar`, `.caution-fold`, `.cleared-panel`, `.gap-panel` and `.dup-panel`.

- [ ] **Step 1: Update the tests that the new markup changes, and add the new ones**

In `medguard/src/components/InteractionReadout.test.js`:

(a) The fold tests must target the fold itself, because each row is now a `<details>` too. Replace the whole `describe('cautions are never hidden behind a fold when they are the only findings', …)` block with:

```js
describe('cautions are never hidden behind a fold when they are the only findings', () => {
  it('opens the fold when there is no critical to lead with', () => {
    const w = readout({ interactions: [caution], foldCautions: true })
    expect(w.find('.caution-fold').attributes('open')).toBeDefined()
  })

  it('closes it when criticals are there to be seen first', () => {
    const w = readout({ interactions: [critical, caution], foldCautions: true })
    expect(w.find('.caution-fold').attributes('open')).toBeUndefined()
  })
})
```

(b) In `describe('the third negative: …')`, correct the comment's category list. `// DDInter publishes no bulk file for ATC C, J, M or N, so a pair` becomes `// DDInter publishes no bulk file for ATC C, G, J, M, N or S, so a pair`.

(c) Append:

```js
describe('the summary bar', () => {
  it('counts ungraded rows apart and names the source once, not on every row', () => {
    const ungraded = { drug_1: 'Aspirin', drug_2: 'Amiodarone', severity: 'caution', level: 'Unknown' }
    const w = readout({ interactions: [critical, caution, ungraded] })
    const bar = w.find('.summary-bar').text()
    expect(bar).toMatch(/1 Critical/)
    expect(bar).toMatch(/1 Caution/)
    expect(bar).toMatch(/1 Not graded/)
    // Once in the summary line, once in the print header; never per row.
    expect(w.text().match(/DDInter 2\.0/g)).toHaveLength(2)
  })

  it('puts a graded caution above an ungraded one', () => {
    const ungraded = { drug_1: 'Aspirin', drug_2: 'Amiodarone', severity: 'caution', level: 'Unknown' }
    const w = readout({ interactions: [ungraded, caution], foldCautions: false })
    const levels = w.findAllComponents({ name: 'SeverityBlock' }).map((b) => b.props('interaction').level)
    expect(levels).toEqual(['Moderate', 'Unknown'])
  })
})

describe('re-checking', () => {
  it('marks nothing on the first result, then only the pairs a re-check added', async () => {
    const w = readout({ interactions: [critical] })
    expect(w.findAll('.sev-new')).toHaveLength(0)
    await w.setProps({ interactions: [critical, caution] })
    const fresh = w.findAllComponents({ name: 'SeverityBlock' }).filter((b) => b.props('fresh'))
    expect(fresh).toHaveLength(1)
    expect(fresh[0].props('interaction')).toEqual(caution)
  })

  it('keeps the last result on screen, dimmed, and says it is updating', async () => {
    const w = readout({ interactions: [critical], updating: true })
    expect(w.classes()).toContain('is-updating')
    expect(w.findAllComponents({ name: 'SeverityBlock' })).toHaveLength(1)
    expect(w.find('.updating-line').attributes('role')).toBe('status')
    expect(w.find('.updating-line').text()).toBe('Updating…')
    await w.setProps({ updating: false })
    expect(w.find('.updating-line').text()).toBe('')
  })
})

describe('printing', () => {
  it('opens every closed disclosure for the sheet and closes them again after', () => {
    // A closed <details> prints closed: without this the folded cautions, and the classes
    // behind every row, would be missing from the paper with nothing to say so.
    const w = readout({ interactions: [critical, caution], foldCautions: true })
    const closed = () => w.findAll('details').filter((d) => !d.element.open).length
    expect(closed()).toBe(3) // the critical row, the fold, the caution row inside it
    window.dispatchEvent(new Event('beforeprint'))
    expect(closed()).toBe(0)
    window.dispatchEvent(new Event('afterprint'))
    expect(closed()).toBe(3)
    w.unmount()
  })
})
```

- [ ] **Step 2: Run them and watch the new ones fail**

Run: `npx vitest run src/components/InteractionReadout.test.js`
Expected: FAIL in `the summary bar`, `re-checking` and `printing` (no `.summary-bar`, no `.updating-line`, details stay closed).

- [ ] **Step 3: Rewrite the readout**

Replace `medguard/src/components/InteractionReadout.vue` entirely with:

```vue
<template>
  <div ref="root" class="readout" :class="{ 'is-updating': updating }">
    <!-- Print only. A sheet outlives the screen it came from and is the artefact most
         likely to be read later as authoritative, so it states when it was produced, what
         it was produced from, and what it is not. Screen readers see it too — it is
         hidden by CSS, not by aria-hidden, because none of it is decorative. -->
    <div class="print-only print-meta">
      <h2 class="print-title"><BrandMark :size="24" />MedGuard — interaction check</h2>
      <p class="print-line">
        Produced {{ printedAt }}<span v-if="subjectCount"> · {{ subjectCount }} medicines</span>
      </p>
      <p class="print-line">
        Source: DDInter 2.0. Every severity is a fixed lookup against that published data,
        never generated advice.
      </p>
      <p v-if="disclaimer" class="print-disclaimer">{{ disclaimer }}</p>
    </div>

    <!-- A re-check is running. Always in the DOM so the change is announced; the last
         result stays on screen, dimmed, until the new one replaces it. -->
    <p class="updating-line mono-line no-print" role="status">{{ updating ? 'Updating…' : '' }}</p>

    <div class="readout-body">
      <!-- A name the reference data doesn't contain was never checked. It comes FIRST, and
           it never lets the all-clear panel stand in for it: an unrecognised drug is not a
           compatible one, and the two are opposite clinical answers. -->
      <div v-if="unresolved.length" class="warn-strip mono-line unresolved-strip" role="alert">
        ⚠ {{ words.unresolved(unresolved) }}
      </div>

      <template v-if="interactions.length">
        <!-- The answer first: how many, how bad, and where it comes from, said once here
             rather than on every row. -->
        <div class="summary-bar" role="status">
          <div class="summary-head">
            <h3 class="summary-title">
              {{ summary.total }} interaction{{ summary.total === 1 ? '' : 's' }} found
            </h3>
            <span v-if="subjectCount" class="mono-line">among {{ subjectCount }} medicines</span>
          </div>
          <SeverityCounts :interactions="interactions" />
          <p class="summary-source mono-line">
            Source: DDInter 2.0. Every severity is a fixed lookup against that published data,
            never generated advice.
          </p>
        </div>

        <!-- Criticals are always shown and always first. -->
        <div v-if="critical.length" class="row-group">
          <SeverityBlock
            v-for="it in critical"
            :key="pairKey(it)"
            :interaction="it"
            :fresh="fresh.has(pairKey(it))"
          />
        </div>

        <!-- The rest. Folded only where the caller asks for it, and never folded when they
             are the only findings — hiding the entire answer behind a disclosure triangle
             would read as "nothing found". -->
        <details v-if="caution.length && foldCautions" class="caution-fold" :open="!critical.length">
          <summary class="caution-summary">
            <span class="fold-mark" aria-hidden="true">▸</span>
            {{ caution.length }} non-critical interaction{{ caution.length === 1 ? '' : 's' }}
          </summary>
          <div class="row-group">
            <SeverityBlock
              v-for="it in caution"
              :key="pairKey(it)"
              :interaction="it"
              :fresh="fresh.has(pairKey(it))"
            />
          </div>
        </details>
        <div v-else-if="caution.length" class="row-group">
          <SeverityBlock
            v-for="it in caution"
            :key="pairKey(it)"
            :interaction="it"
            :fresh="fresh.has(pairKey(it))"
          />
        </div>
      </template>

      <!-- All-clear ONLY when every name resolved AND every pair could actually be looked
           up. An unresolved name and an unpublishable pair are different reasons for the
           same thing: part of this set was never checked, so a green panel beside either
           would contradict it. -->
      <div
        v-else-if="!unresolved.length && !unpublished.length"
        class="cleared-panel"
        role="status"
      >
        <v-icon size="30" color="success" aria-hidden="true">{{ mdiCheckDecagram }}</v-icon>
        <div>
          <div class="cleared-title">{{ words.clearedTitle }}</div>
          <div class="cleared-sub">{{ words.clearedBody(subjectCount) }}</div>
        </div>
      </div>

      <!-- Not checkable. DDInter publishes no bulk file for six ATC categories (C G J M N S),
           so when both drugs of a pair sit inside them the absence of a row is evidence of
           nothing. It sits outside the chain above for the same reason the duplication
           panel does: it is not an interaction and carries NO severity. Hatched, never a
           severity colour, and never worded as an all-clear — this is the one finding a
           reader is most likely to mistake for one. -->
      <div v-if="unpublished.length" class="gap-panel" role="status">
        <h3 class="panel-title">{{ words.gapTitle }}</h3>
        <p class="panel-lede">{{ words.gap }}</p>
        <div v-for="p in unpublished" :key="pairKey(p)" class="panel-row">
          <span class="sev-badge sev-badge--gap">Not checkable</span>
          <span class="panel-drugs">{{ p.drug_1 }} + {{ p.drug_2 }}</span>
        </div>
      </div>

      <!-- Shared drug class. Deliberately outside the chain above: a different kind of
           finding, it carries NO severity, and it shows whether or not any interaction was
           found. A plain rule, never a severity colour, and never worded as a warning. -->
      <div v-if="duplications.length" class="dup-panel" role="status">
        <h3 class="panel-title">Same drug class</h3>
        <p class="panel-lede">{{ words.duplication }}</p>
        <div v-for="d in duplications" :key="d.atc_code" class="panel-row">
          <span class="panel-drugs">{{ d.drugs.join(' + ') }}</span>
          <span class="panel-class mono-line">{{ d.class_name }} ({{ d.atc_code }})</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { mdiCheckDecagram } from '@mdi/js'
import BrandMark from '@/components/BrandMark.vue'
import SeverityBlock from '@/components/SeverityBlock.vue'
import SeverityCounts from '@/components/SeverityCounts.vue'
import { freshPairs, levelRank, pairKey, severityRank, severitySummary } from '@/config/severity'

// One readout for both surfaces that show interaction findings: the pharmacist's /check
// and the patient's /dashboard. They render the SAME envelope — { interactions,
// unresolved, duplications } — and used to do it through separately written markup, which
// had already drifted twice: the count chips lost their severity colour on one side, and
// the ranking was inverted on the other.
//
// What differs between the two is WORDING, not rules. So the wording is data and the
// rules are code.
const TONE = {
  pharmacist: {
    unresolved: (n) =>
      `Not in the reference data: ${n.join(', ')}. ${n.length === 1 ? 'It was' : 'They were'} not `
      + 'cross-checked, which is not the same as being safe. Check the spelling, or pick from the list.',
    clearedTitle: 'No interactions found.',
    clearedBody: (n) =>
      `No recorded interaction among these ${n} medicines in the reference data.`,
    duplication:
      'These medicines share a classification. That is not an interaction and it is not '
      + 'graded. Several are entirely normal in practice; it is shown so the overlap is visible.',
    gapTitle: 'Not checkable in this dataset',
    gap:
      'DDInter publishes no data file for the ATC categories both drugs in these pairs belong '
      + 'to, so no lookup of them was possible. This is not a finding that they can be given '
      + 'together — consult another reference for these.',
  },
  patient: {
    unresolved: (n) =>
      `Not checked, because ${n.length === 1 ? 'this is' : 'these are'} not in the reference `
      + `data: ${n.join(', ')}. That is not a finding that ${n.length === 1 ? 'it is' : 'they are'} safe.`,
    clearedTitle: 'No interaction recorded.',
    clearedBody: () =>
      'No interaction is recorded between the medicines on your list. That is a finding from '
      + 'the data, not a clearance — it does not account for your doses, your conditions, or '
      + 'anything you take that is not listed here.',
    duplication:
      'Some of your medicines belong to the same class. This is not a severity and not a '
      + 'warning — it is worth mentioning to your pharmacist.',
    gapTitle: 'These pairs could not be checked',
    gap:
      'The reference data does not cover these combinations at all, so nothing was looked up '
      + 'for them. That is not a finding that they are safe together. Ask your pharmacist '
      + 'about these specifically.',
  },
}

const props = defineProps({
  interactions: { type: Array, default: () => [] },
  unresolved: { type: Array, default: () => [] },
  duplications: { type: Array, default: () => [] },
  // Pairs whose absence carries no information, because the source publishes no file that
  // could have held them. Held apart from `interactions` for the same reason `unresolved`
  // is: it is the absence of a lookup, not the result of one.
  unpublished: { type: Array, default: () => [] },
  // Wording only. Never let this switch a RULE — that is the whole point of the split.
  tone: { type: String, default: 'pharmacist' },
  // How many medicines were checked, for "among N medicines". Omit to leave it out.
  subjectCount: { type: Number, default: 0 },
  // The checker folds cautions away so criticals dominate a triage glance; the patient
  // shelf is short enough to show whole.
  foldCautions: { type: Boolean, default: false },
  // Printed at the top of the sheet. The screen shows this through ReferenceNote; on
  // paper it has to travel with the findings, because the sheet is what gets kept.
  disclaimer: { type: String, default: '' },
  // A re-check is running. The last result stays on screen, dimmed, rather than being
  // swapped for a spinner, so the page does not collapse and regrow under the reader.
  updating: { type: Boolean, default: false },
})

// Captured once per render rather than reactively: a sheet records when it was produced,
// and a clock that ticks after printing would date the paper wrongly.
const printedAt = new Date().toLocaleString('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
})

const words = computed(() => TONE[props.tone] || TONE.pharmacist)
const summary = computed(() => severitySummary(props.interactions))

// Most severe FIRST, in one place. rank is 0 = critical, 1 = caution, so the comparator
// ascends. Getting this backwards is the same trap the backend documents for
// `ORDER BY i.severity`, and the patient dashboard had it inverted — sorting descending
// under a comment that said "Criticals first", so a non-clinician saw cautions above
// criticals. Within a severity, DDInter's own level: Moderate, Minor, then ungraded.
const ranked = computed(() =>
  [...props.interactions].sort((a, b) =>
    severityRank(a.severity) - severityRank(b.severity) || levelRank(a.level) - levelRank(b.level)),
)
const critical = computed(() => ranked.value.filter((i) => i.severity === 'critical'))
const caution = computed(() => ranked.value.filter((i) => i.severity !== 'critical'))

// Pairs the last re-check added. The first result this readout shows marks nothing: "new"
// only means something against a result the reader has already seen.
const fresh = ref(new Set())
watch(() => props.interactions, (next, prev) => {
  fresh.value = freshPairs(prev, next)
})

// A closed <details> prints closed in every browser: a folded caution or a collapsed row
// would be missing from the sheet with nothing to say so. Open them for printing, then
// close exactly the ones that were closed.
const root = ref(null)
let reopened = []
function openForPrint() {
  reopened = [...(root.value?.querySelectorAll('details:not([open])') ?? [])]
  for (const d of reopened) d.open = true
}
function closeAfterPrint() {
  for (const d of reopened) d.open = false
  reopened = []
}
onMounted(() => {
  window.addEventListener('beforeprint', openForPrint)
  window.addEventListener('afterprint', closeAfterPrint)
})
onUnmounted(() => {
  window.removeEventListener('beforeprint', openForPrint)
  window.removeEventListener('afterprint', closeAfterPrint)
})
</script>

<style scoped>
.readout { position: relative; }
/* Sits in the space above the readout, so announcing an update moves nothing. */
.updating-line { position: absolute; top: -1.75rem; right: 0; margin: 0; color: var(--ink-muted); }
.readout-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
  transition: opacity var(--dur-fast) var(--ease-out);
}
.readout.is-updating .readout-body { opacity: 0.55; }

/* Shown only by the @media print block in medguard.css. */
.print-meta { border-bottom: 1px solid var(--ink); padding-bottom: 10px; margin-bottom: 6px; }
.print-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--font-display);
  font-size: 1.3rem;
  margin: 0 0 4px;
}
.print-line { font-size: 0.78rem; color: var(--ink-muted); margin: 0 0 2px; }
.print-disclaimer {
  font-size: 0.76rem;
  line-height: 1.45;
  margin: 8px 0 0;
  padding: 6px 8px;
  border: 1px solid var(--ink);
}

.unresolved-strip { line-height: 1.5; }

.summary-bar {
  display: grid;
  gap: 10px;
  padding: 14px 16px;
  background: var(--surface-panel);
  border: 1px solid var(--rule);
}
.summary-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.summary-title { font-family: var(--font-body); font-size: 1.1rem; font-weight: 700; margin: 0; }
.summary-source { margin: 0; }

.row-group { display: flex; flex-direction: column; gap: 8px; }

.caution-fold { border-top: 1px solid var(--rule); padding-top: 12px; }
.caution-summary {
  cursor: pointer;
  font-family: var(--font-body);
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--ink-muted);
  list-style: none;
  margin-bottom: 10px;
}
.caution-summary::-webkit-details-marker { display: none; }
.fold-mark { display: inline-block; transition: transform var(--dur-base) var(--ease-out); margin-right: 6px; }
.caution-fold[open] > .caution-summary .fold-mark { transform: rotate(90deg); }

.cleared-panel {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
  background: var(--sev-ok-tint);
  border: 1px solid var(--sev-ok-text);
}
.cleared-title { font-family: var(--font-body); font-size: 1.05rem; font-weight: 700; color: var(--ink); }
.cleared-sub { color: var(--ink-muted); font-size: 0.9rem; margin-top: 2px; }

.gap-panel,
.dup-panel { padding: 14px 16px; background: var(--surface-card); border: 1px solid var(--rule); }
.gap-panel { border-left: 4px solid var(--sev-gap); }
.dup-panel { border-left: 4px solid var(--rule); }
.panel-title { font-family: var(--font-body); font-size: 1rem; font-weight: 700; margin: 0 0 6px; }
.panel-lede { color: var(--ink-muted); font-size: 0.88rem; margin: 0 0 10px; line-height: 1.5; }
.panel-row {
  display: flex;
  align-items: center;
  gap: 8px 12px;
  flex-wrap: wrap;
  padding: 6px 0;
  border-top: 1px solid var(--rule);
}
.panel-drugs { font-weight: 600; overflow-wrap: anywhere; }
.panel-class { color: var(--ink-muted); font-size: 0.78rem; margin-left: auto; }
</style>
```

- [ ] **Step 4: Print rules**

In `medguard/src/assets/medguard.css`, inside `@media print`:
- Replace:

  ```css
  /* Cautions fold away on screen for triage. On paper the sheet must be complete. */
  details { display: block !important; }
  details > summary { display: none !important; }
  ```

  with:

  ```css
  /* Cautions fold away on screen for triage; on paper the sheet must be complete.
     InteractionReadout opens every <details> on beforeprint (a closed one prints closed in
     every browser); here the fold's own summary line and the disclosure arrows go. */
  .caution-fold > summary,
  .fold-mark { display: none !important; }
  ```

- In the `break-inside: avoid` selector list, add `.summary-bar,` and `.gap-panel,` before `.dup-panel,`.

- [ ] **Step 5: Verify**

Run: `npm run test`. Expected: every suite passes. `InteractionReadout.test.js` passes all old and new tests.
Run: `npm run lint && npm run build`. Expected: clean.

- [ ] **Step 6: Commit**

```bash
cd "$REPO" && git add medguard/src/components/InteractionReadout.vue medguard/src/components/InteractionReadout.test.js medguard/src/assets/medguard.css
git commit -m "Readout: summary bar, source once, re-check continuity, complete print sheet"
```

---

### Task 5: Working pages as an instrument

**Files:**
- Modify: `medguard/src/stores/store.js`, `medguard/src/stores/store.test.js`
- Modify: `medguard/src/views/InteractionsView.vue`, `medguard/src/views/DashboardView.vue`, `medguard/src/views/CompareView.vue`
- Modify: `medguard/src/views/ChatView.vue` (whole file); Create: `medguard/src/views/ChatView.test.js`

**Interfaces:**
- Consumes: `InteractionReadout`'s `updating` prop, and `SeverityCounts { interactions }`.
- Produces:
  - `useInteractionsStore().hasResult`: a ref that is true once a check has completed and stays true until `clear()` or an empty check.
  - `useMedicationsStore().load()` assigns the findings before the list.

- [ ] **Step 1: Write the failing store tests**

In `medguard/src/stores/store.test.js`:
- Add `import { watch } from 'vue'` after the `pinia` import.
- Append inside `describe('interactions store', …)`:

```js
  it('hasResult says whether a completed check is on screen', async () => {
    api.post.mockResolvedValue({ data: [], unresolved: [] })
    const store = useInteractionsStore()
    expect(store.hasResult).toBe(false)
    await store.checkInteractions(['A', 'B'])
    expect(store.hasResult).toBe(true) // an all-clear is a result too
    store.clear()
    expect(store.hasResult).toBe(false)
  })
```

Append inside `describe('medications store', …)`:

```js
  it('updates the findings before the list, so a new list never sits beside old findings', async () => {
    // List first would render the new shelf beside the previous shelf's findings for one
    // request; with one medicine before, that is a dimmed "No interaction recorded" — a
    // false all-clear on the one surface a non-clinician reads.
    api.get.mockImplementation((path) => Promise.resolve(path === '/api/me/medications'
      ? { data: [{ drug_id: 1, drug_name: 'Warfarin' }, { drug_id: 2, drug_name: 'Aspirin' }] }
      : { data: [{ drug_1: 'Warfarin', drug_2: 'Aspirin', severity: 'critical' }] }))
    const store = useMedicationsStore()
    const seen = []
    watch(() => store.medications, (m) => seen.push([m.length, store.interactions.length]), { flush: 'sync' })
    await store.load()
    expect(seen).toEqual([[2, 1]])
  })
```

Run: `npx vitest run src/stores/store.test.js`
Expected: FAIL. `hasResult` is `undefined`, and `seen` is `[[2, 0]]`.

- [ ] **Step 2: Implement both in the store**

In `medguard/src/stores/store.js`, in `useInteractionsStore`:
- After `const unpublished = ref([])` add:

  ```js
  // A check has completed since the last clear, so its rows are on screen. A re-check keeps
  // them there, dimmed, instead of swapping in a spinner.
  const hasResult = ref(false)
  ```

- In `checkInteractions`, the empty-list branch: add `hasResult.value = false` before `return []`.
- After `unpublished.value = res.unpublished || []`, add `hasResult.value = true`.
- In `clear()`: add `hasResult.value = false`.
- Return object: `interactions, unresolved, duplications, unpublished, hasResult, loading, error, checkInteractions, clear,`.

In `useMedicationsStore`, replace the body of `load()`'s `try` with:

```js
    const res = await api.get('/api/me/medications')
    const next = res.data || []
    // Findings first, then the list: the other order shows the new list beside the old
    // list's findings for the length of one request.
    await check()
    medications.value = next
    return medications.value
```

Run: `npx vitest run src/stores/store.test.js`. Expected: PASS.

- [ ] **Step 3: `/check`**

In `medguard/src/views/InteractionsView.vue`:

Header. Replace `size="display"` with `size="heading"`, and replace the two-line `lede="…"` with:
`lede="Add two or more medicines. Each pair is looked up in DDInter, never generated by a model."`

Directly after the `</div>` that closes `<div class="slot-stack">`, insert:

```vue
          <!-- On a phone the findings start below every slot, so the counts sit here too,
               linking down to them. Hidden where the readout is beside the list. -->
          <a
            v-if="interactionsStore.hasResult && interactionsStore.interactions.length"
            href="#findings"
            class="bench-summary no-print"
          >
            <SeverityCounts :interactions="interactionsStore.interactions" />
            <span>See the findings</span>
          </a>
```

Make these template replacements:

| Find | Replace |
|---|---|
| `<p v-else-if="drugs.length < 2" class="slot-note amber">` | `<p v-else-if="drugs.length < 2" class="slot-note is-prompt">` |
| `<div class="check-readout">` | `<div id="findings" class="check-readout">` |
| `<div v-else-if="interactionsStore.loading" class="checking-note mono-line" role="status">` | `<div v-else-if="interactionsStore.loading && !interactionsStore.hasResult" class="checking-note mono-line" role="status">` |
| the line `fold-cautions` inside `<InteractionReadout …>` | two lines: `:updating="interactionsStore.loading"` then `fold-cautions` |

Script: add `import SeverityCounts from '@/components/SeverityCounts.vue'` after the `InteractionReadout` import.

Style. First run the mechanical renames on this file:

```bash
cd "$REPO/medguard" && sed -i -E 's/var\(--ink-(soft|mute)\)/var(--ink-muted)/g; s/var\(--paper-warm\)/var(--surface-card)/g' src/views/InteractionsView.vue
```

Then:

| Rule | Find | Replace |
|---|---|---|
| `.add-slot` | `transition: border-color 0.2s ease, color 0.2s ease, background 0.2s ease;` | `transition: border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out);` |
| `.add-slot:hover:not(:disabled)` | `border-color: var(--amber);` / `color: var(--amber);` | `border-color: var(--brand);` / `color: var(--brand);` |
| `.slot-note.amber` | `.slot-note.amber { color: var(--amber); }` | `.slot-note.is-prompt { color: var(--brand); }` |
| `.paste-fold .fold-mark` | `{ display: inline-block; transition: transform 0.15s; margin-right: 6px; }` | `{ margin-right: 6px; }` |
| `.fold-mark` | `.fold-mark { color: var(--amber); display: inline-block; transition: transform 0.2s ease; }` | `.fold-mark { color: var(--ink-muted); display: inline-block; transition: transform var(--dur-base) var(--ease-out); }` |

Append before `</style>`:

```css
/* Phone only: the counts under the medicine list, linking down to the findings. */
.bench-summary { display: none; }
@media (max-width: 900px) {
  .bench-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 14px;
    padding: 10px 12px;
    background: var(--surface-panel);
    border: 1px solid var(--rule);
    color: var(--brand);
    font-size: 0.88rem;
    font-weight: 600;
    text-decoration: none;
  }
}
```

- [ ] **Step 4: My medicines**

In `medguard/src/views/DashboardView.vue`, replace the `<EditorialHeader …>…</EditorialHeader>` element (the slot version) with:

```vue
    <EditorialHeader
      eyebrow="My medicines"
      title="Your shelf"
      :meta="`As of ${today}`"
      size="heading"
      rule
      lede="The medicines you take, and what the reference data records about them together."
    />
```

| Find | Replace |
|---|---|
| `<p v-if="store.loading" class="mono-line">Checking…</p>` | `<p v-if="store.loading && !store.medications.length" class="mono-line">Checking…</p>` |
| the line `tone="patient"` inside `<InteractionReadout …>` | two lines: `:updating="store.loading"` then `tone="patient"` |

Style:

```bash
cd "$REPO/medguard" && sed -i -E 's/var\(--ink-(soft|mute)\)/var(--ink-muted)/g; s/var\(--crimson\)/var(--error)/g' src/views/DashboardView.vue
```

Both `--crimson` uses here are the remove-hover and the delete-account link. Neither is a finding, so `--error` is correct. Then in `.shelf-name`, replace `font-family: var(--font-display); font-size: 1.05rem; color: var(--ink);` with `font-family: var(--font-body); font-size: 1.05rem; font-weight: 600; color: var(--ink);`. Drug names are now set in Atkinson.

- [ ] **Step 5: Write the failing Ask test**

Create `medguard/src/views/ChatView.test.js`:

```js
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('@/util/api', () => ({ api: { post: vi.fn() } }))

import { api } from '@/util/api'
import ChatView from './ChatView.vue'

// The v-btn stub declares `disabled` as a prop so it does not fall through to the
// <button>: the question box is empty here, and a disabled button ignores the click.
const stubs = {
  'v-textarea': true,
  'v-icon': true,
  'v-btn': { props: ['disabled'], template: '<button><slot /></button>' },
}

async function askWith(response) {
  if (response instanceof Error) api.post.mockRejectedValue(response)
  else api.post.mockResolvedValue(response)
  const w = mount(ChatView, { global: { stubs } })
  await w.find('button').trigger('click')
  await flushPromises()
  return w
}

describe('Ask', () => {
  it('shows the answer and how many questions are left today', async () => {
    const w = await askWith({ data: { answer: 'Critical: A + B.\n\n- Nothing else.', grounded: true, remaining: 4 } })
    expect(w.find('.answer-block').text()).toContain('Critical: A + B.')
    expect(w.text()).toContain('4 questions left today')
    expect(w.find('.warn-strip').exists()).toBe(false)
  })

  it('flags an answer with no lookup behind it as unverified, not as a failure', async () => {
    const w = await askWith({ data: { answer: 'Probably fine.', grounded: false, remaining: 3 } })
    expect(w.find('.warn-strip').text()).toMatch(/unverified/i)
    expect(w.find('.error-strip').exists()).toBe(false)
  })

  it('shows a failure in the error strip, with the reason the API gave', async () => {
    const w = await askWith(new Error('The enquiry agent could not be reached. No lookup was performed.'))
    expect(w.find('.error-strip').text()).toMatch(/No lookup was performed/)
    expect(w.find('.answer-block').exists()).toBe(false)
  })
})
```

Run: `npx vitest run src/views/ChatView.test.js`
Expected: FAIL. There is no `.warn-strip` or `.error-strip`, and the remaining count is not shown.

- [ ] **Step 6: Rewrite Ask**

Replace `medguard/src/views/ChatView.vue` entirely with:

```vue
<template>
  <div class="chat-page">
    <div class="editorial-container editorial-container--narrow">
      <EditorialHeader
        eyebrow="Ask a question"
        title="Interaction enquiry."
        size="heading"
        lede="Ask in plain language. Every answer is composed from MedGuard’s reference lookups."
      />

      <div class="ask-row mt-8">
        <div class="ask-field">
          <label class="field-label" for="enquiry">
            Your question
          </label>
          <v-textarea
            id="enquiry"
            v-model="question"
            rows="2"
            auto-grow
            hide-details
            class="editorial-input"
            placeholder="e.g. Does warfarin interact with aspirin?"
          ></v-textarea>
        </div>
        <v-btn class="btn-ink" size="x-large" :disabled="!question || loading" @click="ask">
          {{ loading ? 'Asking…' : 'Ask →' }}
        </v-btn>
      </div>

      <!-- A 3–8 second wait on the model, so say what is happening. The line is the only
           moving thing on the page, and it stops for a reader who asks for reduced motion. -->
      <div v-if="loading" class="ask-progress" aria-hidden="true"></div>
      <p class="ask-status mono-line" role="status">
        {{ loading ? 'Looking up the reference data…' : '' }}
      </p>

      <ReferenceNote variant="block" class="mt-6" />

      <div v-if="answer" class="answer-block">
        <p>{{ answer }}</p>
      </div>

      <!-- An answer with no lookup behind it is a caution about the answer; a request that
           did not work is a failure. Two states, two strips. -->
      <p v-if="unverified" class="warn-strip mt-6" role="status">
        No reference lookup was performed for this answer. Treat it as unverified.
      </p>
      <p v-if="error" class="error-strip mt-6" role="alert">{{ error }}</p>
      <p v-if="remaining !== null" class="remaining mono-line">
        {{ remaining }} question{{ remaining === 1 ? '' : 's' }} left today.
      </p>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { api } from '@/util/api'
import EditorialHeader from '@/components/EditorialHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

const question = ref('')
const answer = ref('')
const unverified = ref(false)
const error = ref('')
const remaining = ref(null) // today's allowance, as the API last reported it
const loading = ref(false)

async function ask() {
  answer.value = ''
  unverified.value = false
  error.value = ''
  loading.value = true
  try {
    const res = await api.post('/api/chat', { message: question.value })
    answer.value = res.data?.answer || ''
    remaining.value = res.data?.remaining ?? null
    // An answer with no lookup behind it is the one thing this tool must never present
    // as reference data, so say so rather than rendering it like any other result.
    unverified.value = !!answer.value && !res.data?.grounded
  } catch (e) {
    // 501 until MEDGUARD_AGENT_URL is configured; 502 if the agent is unreachable; 429
    // once today's questions are spent. A failure, so the error strip.
    error.value = e.message || 'Chat is not available yet.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.chat-page { min-height: calc(100vh - 84px); }
.ask-row {
  display: flex;
  gap: 16px;
  align-items: flex-end;
  border-bottom: 1px solid var(--ink);
  padding-bottom: 8px;
}
.ask-field { flex: 1; }

/* 3 px indeterminate line under the question: linear, so it reads as waiting rather than
   as progress toward an end nobody knows. Duration fixed by the spec. */
.ask-progress { height: 3px; overflow: hidden; background: var(--brand-tint); }
.ask-progress::after {
  content: "";
  display: block;
  width: 40%;
  height: 100%;
  background: var(--brand);
  animation: ask-wait 1.2s linear infinite;
}
@keyframes ask-wait { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
@media (prefers-reduced-motion: reduce) { .ask-progress { display: none; } }

.ask-status { min-height: 1.4em; margin: 6px 0 0; color: var(--ink-muted); }

.answer-block {
  margin-top: 28px;
  font-family: var(--font-body);
  font-size: 1.05rem;
  line-height: 1.6;
  color: var(--ink);
}
/* Keep the answer's paragraphs and list items; one <p> otherwise runs them together. */
.answer-block p { margin: 0; white-space: pre-line; }
.remaining { margin-top: 14px; color: var(--ink-muted); }
</style>
```

Run: `npx vitest run src/views/ChatView.test.js`. Expected: PASS, 3 tests.

- [ ] **Step 7: Compare**

In `medguard/src/views/CompareView.vue`, first:

```bash
cd "$REPO/medguard" && sed -i -E 's/var\(--ink-(soft|mute)\)/var(--ink-muted)/g; s/var\(--paper-warm\)/var(--surface-card)/g; s/var\(--paper-deep\)/var(--surface-panel)/g' src/views/CompareView.vue
```

Then:

| Rule | Find | Replace |
|---|---|---|
| `.market-select:focus-visible` | `outline: 2px solid var(--amber);` | `outline: 2px solid var(--focus);` |
| `.field-no` | `color: var(--amber); border: 1px solid var(--amber);` | `color: var(--brand); border: 1px solid var(--brand);` |
| verdict comment + 6 rules | from `/* Same 3-tier colour language as interaction severity: green / amber / neutral,` through `.verdict.v-diff { … }` | the block below |
| `.med-card` | `border-top: 3px solid var(--amber);` | `border-top: 3px solid var(--brand);` |
| `.med-name` | `font-family: var(--font-display);` … `font-weight: 400;` … `letter-spacing: -0.02em;` | `font-family: var(--font-body);` … `font-weight: 700;` … `letter-spacing: 0;` |
| `.class-badge` | `color: var(--forest);` / `border: 1px solid var(--moss);` / `background: var(--tint-moss);` | `color: var(--brand-strong);` / `border: 1px solid var(--brand);` / `background: var(--brand-tint);` |
| `.ingredient-name` | `font-family: var(--font-display);` … `font-weight: 400;` … `letter-spacing: -0.02em;` | `font-family: var(--font-body);` … `font-weight: 700;` … `letter-spacing: 0;` |
| `.example-chip` | `transition: background 0.2s ease, color 0.2s ease;` | `transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);` |
| `.example-chip:hover` | `.example-chip:hover { background: var(--ink); color: var(--surface-card); }` (after the sed) | `@media (hover: hover) and (pointer: fine) { .example-chip:hover { background: var(--brand); color: var(--surface-card); } }` |

The verdict block:

```css
/* The verdict is about identity, not safety, so it never borrows a severity colour.
   The = / ≈ / ≠ glyph and the label carry it. */
.verdict.v-same,
.verdict.v-class { border-left-color: var(--brand); background: var(--brand-tint); }
.verdict.v-same .verdict-glyph,
.verdict.v-class .verdict-glyph { color: var(--brand); }
.verdict.v-diff { border-left-color: var(--ink-muted); background: var(--surface-panel); }
```

Fix the selector bug (audit L9). Delete the stray line `.ingredient-label,` that sits directly above the `/* One block per country.` comment. Then change `.brands-label {` to:

```css
.ingredient-label,
.brands-label {
```

- [ ] **Step 8: Verify**

```bash
cd "$REPO/medguard" && npm run test && npm run lint && npm run build
grep -nE -- "var\(--(paper|forest|amber|moss|crimson|tint-|ink-soft|ink-mute)\b" src/views/InteractionsView.vue src/views/DashboardView.vue src/views/ChatView.vue src/views/CompareView.vue
```

Expected: everything passes, and the grep prints nothing.

- [ ] **Step 9: Commit**

```bash
cd "$REPO" && git add medguard/src/stores/store.js medguard/src/stores/store.test.js medguard/src/views/InteractionsView.vue medguard/src/views/DashboardView.vue medguard/src/views/ChatView.vue medguard/src/views/ChatView.test.js medguard/src/views/CompareView.vue
git commit -m "Working pages as an instrument: /check, My medicines, Ask, Compare"
```

---

### Task 6: Finish the token migration and retire the old palette

**Files:**
- Modify: `medguard/src/components/EditorialHeader.vue`, `medguard/src/components/ReferenceNote.vue`, `medguard/src/components/MedicineSlot.vue`, `medguard/src/views/AboutView.vue`, `medguard/src/views/ContactView.vue`
- Modify: `medguard/src/assets/medguard.css` (delete the old-palette block)

**Interfaces:**
- Consumes: Task 1 tokens.
- Produces: no old token name anywhere in `medguard/`.

- [ ] **Step 1: Mechanical renames**

```bash
cd "$REPO/medguard" && sed -i -E 's/var\(--ink-(soft|mute)\)/var(--ink-muted)/g; s/var\(--paper-warm\)/var(--surface-card)/g' src/components/EditorialHeader.vue src/components/ReferenceNote.vue src/components/MedicineSlot.vue src/views/AboutView.vue src/views/ContactView.vue
```

- [ ] **Step 2: The decisions**

| File | Rule | Find | Replace |
|---|---|---|---|
| `EditorialHeader.vue` | `.eh-title :deep(em)` | `color: var(--amber);` | `color: var(--brand);` |
| `ReferenceNote.vue` | template | `<v-icon size="20" color="warning" aria-hidden="true">` | `<v-icon size="20" color="primary" aria-hidden="true">` |
| `ReferenceNote.vue` | `.reference-block` | `border-left: 3px solid var(--amber);` / `background: var(--tint-amber);` | `border-left: 3px solid var(--brand);` / `background: var(--brand-tint);` |
| `MedicineSlot.vue` | `.med-slot` | `transition: border-color 0.2s ease;` | `transition: border-color var(--dur-fast) var(--ease-out);` |
| `MedicineSlot.vue` | comment above `.is-filled` | `/* A chosen slot lights its accent amber, so filled vs empty reads at a glance. */` | `/* A chosen slot takes the brand on its left edge, so filled vs empty reads at a glance. */` |
| `MedicineSlot.vue` | `.med-slot.is-filled` | `var(--amber)` | `var(--brand)` |
| `MedicineSlot.vue` | `.med-slot:focus-within` | `border-left-color: var(--amber);` | `border-left-color: var(--focus);` |
| `MedicineSlot.vue` | `.slot-letter` | `background: var(--forest);` | `background: var(--brand);` |
| `MedicineSlot.vue` | `.slot-remove` | `transition: color 0.2s ease;` | `transition: color var(--dur-fast) var(--ease-out);` |
| `MedicineSlot.vue` | `.slot-remove:hover` | `var(--crimson)` | `var(--error)` |
| `MedicineSlot.vue` | `.slot-icon` | `color: var(--amber);` | `color: var(--ink-muted);` |
| `AboutView.vue` | `.step-no` | `color: var(--amber);` | `color: var(--brand);` |
| `ContactView.vue` | `.contact-email` | `border-bottom: 1px solid var(--amber);` | `border-bottom: 1px solid var(--brand);` |
| `ContactView.vue` | `.contact-links a:hover` | `color: var(--amber);` | `color: var(--brand);` |

(The sed in Step 1 already turned `.slot-letter`'s `color: var(--paper-warm)` into `var(--surface-card)`, the right value: white on brand is 8.4:1.)

- [ ] **Step 2b: Retire the old palette**

In `medguard/src/assets/medguard.css`, delete the old-palette block from `:root`: the comment that starts `/* Old palette.` and the fourteen `--paper` … `--tint-crimson` lines.

- [ ] **Step 3: Prove nothing old survives**

```bash
cd "$REPO/medguard"
grep -rnE -- "--(paper|forest|amber|moss|crimson|tint-|ink-soft|ink-mute)\b" src index.html
grep -rnE "244, ?239, ?230|63, ?107, ?74|26, ?23, ?20" src
```

Expected: both print nothing. `--ink-mute\b` does not match `--ink-muted`.

- [ ] **Step 4: Verify and commit**

Run: `npm run test && npm run lint && npm run build`. Expected: all pass. `tokens.test.js` still passes, because no new token was removed.

```bash
cd "$REPO" && git add medguard/src/components/EditorialHeader.vue medguard/src/components/ReferenceNote.vue medguard/src/components/MedicineSlot.vue medguard/src/views/AboutView.vue medguard/src/views/ContactView.vue medguard/src/assets/medguard.css
git commit -m "Finish the token migration and retire the old palette"
```

---

### Task 7: Motion: one curve, an enter-only route fade, reduced motion that keeps the state cues

**Files:**
- Modify: `medguard/src/App.vue:6`
- Modify: `medguard/src/assets/medguard.css` (reduced-motion block, Animations section, page transition)
- Modify: `medguard/src/views/AboutView.vue:3`, `ContactView.vue:3`, `PrivacyView.vue:3`, `TermsView.vue:3`

**Interfaces:**
- Consumes:
  - `.sev-row.is-fresh` (Task 3) and `.readout.is-updating .readout-body` (Task 4).
  - `.btn-ink` and `.btn-ghost` `:active` (Task 1).
  - `.ask-progress` (Task 5) and `.brand-mark.is-animated` / `.masthead-word.is-animated` (Task 2).
- Produces: the site-wide motion contract.

- [ ] **Step 1: Route change**

In `medguard/src/App.vue`, change `<transition name="page" mode="out-in">` to `<transition name="page">`.

In `medguard/src/assets/medguard.css`, replace:

```css
/* page transition */
.page-enter-active, .page-leave-active { transition: opacity 0.4s ease; }
.page-enter-from, .page-leave-to       { opacity: 0; }
```

with:

```css
/* Route change: the new page fades in and the old one leaves at once, so nothing waits on
   an exit before a click is answered. */
.page-enter-active { transition: opacity var(--dur-base) var(--ease-out); }
.page-enter-from { opacity: 0; }
```

- [ ] **Step 2: Delete the old entrances**

In `medguard/src/assets/medguard.css`, delete the `/* ---------- Animations ---------- */` section: `@keyframes ink-rise`, `.ink-rise`, `.delay-1` … `.delay-5`, `@keyframes ledger-stamp`, `.stamp`, `@keyframes underline-grow` and `.underline-grow`.

In `AboutView.vue`, `ContactView.vue`, `PrivacyView.vue` and `TermsView.vue`, change `<div class="editorial-container editorial-container--narrow ink-rise">` to `<div class="editorial-container editorial-container--narrow">`.

- [ ] **Step 3: Reduced motion that keeps the cues**

In `medguard/src/assets/medguard.css`, replace the comment `/* Honour a reader's reduced-motion preference. */` and its `@media (prefers-reduced-motion: reduce) { … }` block with:

```css
/* Honour a reader's reduced-motion preference: drop what moves, keep what fades or changes
   colour. The re-check cues ("Updating…", the dim, the "New" tint) are carried by opacity
   and colour, so they still read. Home's moment is skipped outright. */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-property: opacity, color, background-color, border-color !important;
    scroll-behavior: auto !important;
  }
  /* Kept: a colour change that marks what the last re-check added. */
  .sev-row.is-fresh { animation-duration: var(--dur-tint) !important; }
  .btn-ink:active,
  .btn-ghost:active { transform: none !important; }
}
```

- [ ] **Step 4: Prove the contract**

```bash
cd "$REPO/medguard"
grep -rnE 'ink-rise|delay-[1-5]|underline-grow|ledger-stamp|mode="out-in"|[" ]stamp[" ]' src
grep -rn "cubic-bezier" src
grep -rnE "(transition|animation)[^;{]*[0-9.]+m?s\b" src
```

Expected:
- The first grep prints nothing.
- The second prints one line: the `--ease-out` token in `medguard.css`.
- The third prints two lines: `animation-duration: 0.001ms` in the reduced-motion block, and `ask-wait 1.2s` in `ChatView.vue`, the one duration the spec fixes.

- [ ] **Step 5: Verify and commit**

Run: `npm run test && npm run lint && npm run build`. Expected: all pass.

```bash
cd "$REPO" && git add medguard/src/App.vue medguard/src/assets/medguard.css medguard/src/views/AboutView.vue medguard/src/views/ContactView.vue medguard/src/views/PrivacyView.vue medguard/src/views/TermsView.vue
git commit -m "Motion: one curve, enter-only route fade, reduced motion keeps the state cues"
```

---

### Task 8: Verify against the spec, and write it down

**Files:**
- Modify: `CLAUDE.md`, `docs/audit/2026-10-10-improvement-audit.md`
- Scratch only: `$SP/shots-after/`, `$SP/bundle-after.txt`, `$SP/scripts/plan-motion.json`

- [ ] **Step 1: Suites and bundle**

```bash
cd "$REPO/medguard" && npm run test && npm run lint && npm run build 2>&1 | grep -E "dist/" > "$SP/bundle-after.txt"
diff "$SP/bundle-before.txt" "$SP/bundle-after.txt"
```

Expected: all green. The diff shows the `medguard-logo-*.svg` asset gone (about 467 KB). The CSS and JS sizes are within a few KB of before. Record both totals for the report back to the owner.

- [ ] **Step 2: After screenshots, no horizontal overflow**

With the API and dev server running (Task 1 Step 1):

```bash
node "$SP/scripts/cdp.mjs" "$SP/shots-after" "$SP/scripts/plan-review.json"
node -e 'const r = require(process.argv[1]); const bad = Object.entries(r).filter(([, v]) => v.docWidth > v.viewport); console.log(bad.length ? bad : "no horizontal overflow"); process.exit(bad.length ? 1 : 0)' "$SP/shots-after/report.json"
```

Expected: `no horizontal overflow` (Review Focus 1). Then open each pair in `shots-before/` and `shots-after/` and confirm:
- Home shows the mark and the name. There is no tilted card.
- `check-mobile`: the counts box sits directly under the two slots, and the first row is visible near the top of the findings.
- `check-desktop`: one summary bar, and compact rows worst first. Ungraded rows show a dashed NOT GRADED badge. "Not checkable" is hatched, and "Same drug class" has a plain rule.
- No amber appears anywhere except caution findings and the unresolved strip.
- Compare: "Active ingredient" is styled like "Sold in … as".
- Ask: the answer keeps its blank line and its list.

- [ ] **Step 3: Motion and reduced motion in Chrome**

Write `$SP/scripts/plan-motion.json`. Copy `setup` and `after` verbatim from the `check-desktop` entry of `plan-review.json`:

```bash
node -e '
const fs = require("fs"); const sp = process.argv[1];
const check = JSON.parse(fs.readFileSync(sp + "/scripts/plan-review.json", "utf8")).find((s) => s.name === "check-desktop");
const running = "JSON.stringify(document.getAnimations().filter((a) => a.playState === \"running\").map((a) => a.animationName))";
const recheck = `(async () => {
  const st = document.querySelector("#app").__vue_app__.config.globalProperties.$pinia._s.get("interactions");
  st.loading = true; await new Promise((r) => setTimeout(r, 300));
  const dim = getComputedStyle(document.querySelector(".readout-body")).opacity;
  const live = document.querySelector(".updating-line").textContent.trim();
  st.interactions = [...st.interactions, { drug_1: "Zzz", drug_2: "Yyy", severity: "critical", level: "Major" }];
  st.loading = false; await new Promise((r) => setTimeout(r, 120));
  const row = [...document.querySelectorAll(".sev-row")].find((r) => r.textContent.includes("Zzz"));
  return JSON.stringify({ dim, live, chip: !!row?.querySelector(".sev-new"), bg: row && getComputedStyle(row).backgroundColor,
    moving: document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName) });
})()`;
fs.writeFileSync(sp + "/scripts/plan-motion.json", JSON.stringify([
  { name: "home-motion", url: "http://localhost:5173/", width: 1440, height: 900, settle: 60, eval: running },
  { name: "home-rm", url: "http://localhost:5173/", width: 1440, height: 900, settle: 60, reducedMotion: true, eval: running },
  { ...check, name: "check-rm", reducedMotion: true, eval: recheck },
], null, 1));
' "$SP"
node "$SP/scripts/cdp.mjs" "$SP/shots-motion" "$SP/scripts/plan-motion.json"
```

Expected in the printed report (Review Focus 5):
- `home-motion.extra` lists `half-meet-left-…`, `half-meet-right-…` and `word-in-…`.
- `home-rm.extra` is `[]`.
- `check-rm.extra`:
  - `dim` is `"0.55"`.
  - `live` is `"Updating…"`.
  - `chip` is `true`.
  - `bg` is not `rgb(255, 255, 255)`, which means the tint is visible.
  - `moving` holds at most `fresh-tint-…`.

- [ ] **Step 4: Owner checks (by hand, not automatable)**

Ask the owner to try these at full speed, then at 0.25× in DevTools (Animations panel):
1. A page change.
2. A re-check on `/check`: the dim, "Updating…", then the New tint.
3. A button press.
4. The Home moment on a reload.

Also ask for a keyboard pass on `/check` (Review Focus 3). Tab reaches each row. Enter opens it. The ring is the blue-violet `--focus`. Finally, Ctrl+P on a check with folded cautions (Review Focus 2): every pair and its classes should be on the preview.

- [ ] **Step 5: `CLAUDE.md`**

Replace the `medguard/` bullet under **Repository layout** (it begins `` - `medguard/` — Vue 3 + Vuetify SPA (Vite). Hand-built **"Apothecary Editorial"** design``) with:

```markdown
- `medguard/` — Vue 3 + Vuetify SPA (Vite). Hand-built **"Prescription ink"** design (owner-approved 2026-10-10; spec and plan: `docs/audit/2026-10-10-brand-redesign-{spec,plan}.md`). **Colour is a clinical signal first**: the `--sev-*` tokens appear only on findings, the brand is a blue-violet chosen away from every clinical hue, and `src/assets/tokens.test.js` fails CI if any text colour drops below WCAG AA. Severity reads three ways — label, form, colour: solid critical, solid caution, dashed **Not graded** for DDInter's `Unknown` level, outlined no-interaction, hatched not-checkable. Reading pages (Home, About, Contact, Privacy, Terms) keep an editorial voice in Fraunces; working pages (Check, My medicines, Ask, Compare results) read as an instrument in Atkinson Hyperlegible Next, which is designed so look-alike letters cannot be confused. One mark, `components/BrandMark.vue` (split M-shield; never ℞, which the owner rejected as generic). Motion: one curve and four durations in `:root`; nothing animates on a finding; the one flourish is Home's mark, once per visit. Tokens in `src/assets/medguard.css` + theme in `src/plugins/vuetify.js` (keep the two in sync). Reuse via `src/config/{site,severity}.js`, `src/composables/`, design tokens (`--surface-*`/`--brand*`/`--sev-*`/`--font-*`/`--ease-out`/`--dur-*`) + shared classes (`.paper-card`, `.btn-*`, `.sev-badge`, `.brand-word`, `.editorial-input`, `.field-label`, `.error-strip`, `.warn-strip`) in `medguard.css`, and shared components (`EditorialHeader`, `ReferenceNote`, `SeverityBlock`, `SeverityCounts`, `BrandMark`, `DrugSearchField`, `EditorialEmptyState`) rather than duplicating values/markup.
```

In **Architecture §7**:
- Replace `rendering ranked severity via `SeverityBlock` + a summary header` with ``rendering a summary bar (`SeverityCounts`) and one compact `SeverityBlock` row per pair, worst first; a re-check keeps the last result on screen, dimmed, and marks the pairs it added as New``.
- Replace `` `src/config/severity.js` (severity **display** map — icon/label/colour; mirrors but never re-derives the backend severity *value*) `` with `` `src/config/severity.js` (severity **display** map — icon/label/tone, plus `badgeFor`, which reads DDInter's `level` only to label `Unknown` as *Not graded*; mirrors but never re-derives the backend severity *value*) ``.
- Replace ``mirroring how `config/severity.js` exports `severityFor`/`severityRank` `` with ``mirroring how `config/severity.js` exports `severityFor`/`severityRank`/`badgeFor`/`freshPairs` ``.

In **Conventions & gotchas**, replace the last bullet (it begins ``- The shared `.error-strip` (crimson) has an amber sibling``) with:

```markdown
- `.error-strip` (`--error`) is for a request that **failed**; its sibling `.warn-strip` (the `--sev-caution-*` family, `--ink` text) is for a result that was **not looked up** — a name the reference data does not contain, or a chat answer with no lookup behind it. `--error` and `--sev-critical-text` share a value but not a name: a failure is never a finding.
- **A closed `<details>` prints closed in every browser** — measured in Chrome on 2026-10-10: the caution fold had never printed its cautions. `InteractionReadout` opens every `<details>` on `beforeprint` and restores them on `afterprint`; keep that if the rows or the fold change shape.
```

- [ ] **Step 6: Audit status**

In `docs/audit/2026-10-10-improvement-audit.md`, append to the "Decisions taken after this audit" block: `- **Redesign implemented** per [the plan](./2026-10-10-brand-redesign-plan.md) on `feature/prescription-ink`: answers L1, L4 (Ask), L5–L9 and M1–M8. Still open from §5: L2, L3 (plan A3), L4 (Compare and typeahead), L10–L15.`

- [ ] **Step 7: Commit**

```bash
cd "$REPO" && git add CLAUDE.md docs/audit/2026-10-10-improvement-audit.md
git commit -m "Document the Prescription ink design"
```

- [ ] **Step 8: Report back to the owner**

Include the bundle diff, the overflow and motion results, and the screenshot paths. Flag three passages in the **report**. They are not edited here: the report is its own repo, and the submission `.docx` is carried by hand.
- `04-implementation.md:244` says the interface uses amber for the not-checkable and duplication panels. It now uses hatching and a plain rule.
- `06-conclusion.md:68` lists "Separating the two ambers" as future work. The Not graded badge now does it.
- Any other hit from `grep -rniE "amber|apothecary|℞|Inter Tight" "$REPO/docs/report/"*.md`.
