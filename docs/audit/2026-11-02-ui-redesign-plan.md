# UI redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this project: superpowers:executing-plans, inline (no subagents without the owner's say-so).

**Goal:** Every page of the website restyled to one system (one typeface, six text sizes, a highlighter-pink accent with one job, no template furniture) with every state designed, live before the 14 November 2026 demo.

**Architecture:** Website only (`medguard/`); no API, database, MCP or agent change. A style-rules test enforces the system across `src`, with a shrinking list of files not yet converted, so every task ends green and the last task ends with the list empty. Shared pieces first (tokens, states, the page shell), then the pages a demo shows (Home, Check, a medicine and a brand, Compare), then the rest.

**Tech Stack:** Vue 3, Vuetify 3 (kept, restyled), Vite, vitest + @vue/test-utils, Google Fonts (Atkinson Hyperlegible Next and Mono).

**Spec:** `docs/audit/2026-11-02-ui-redesign-spec.md` (approved by the owner, 2026-11-02). Measurements: `docs/audit/2026-11-01-ui-audit.md`. Sketches: https://claude.ai/artifact/H1X4rKkeRkp65MgGLj95Bh.

## Global Constraints

- Fonts: Atkinson Hyperlegible Next 400, 500, 700, 800 and Atkinson Hyperlegible Mono 400, 500 from Google Fonts in `medguard/index.html`; Fraunces and JetBrains Mono removed. No new npm dependency.
- Tokens added: `--mark: #FF4FA3` (primary-action fill, ink text, 2px ink border); `--mark-tint: #FFC2DF` (swash behind ink text only). Focus stays `--focus`.
- Six text sizes, nothing else: `--step-title: clamp(1.6rem, 3.2vw, 1.9rem)` (800, 1.15, -0.015em); `--step-section: 1.35rem` (700, 1.25); `--step-body: 1.0625rem` (400, 1.55); `--step-small: 0.9375rem` (1.5); `--step-caption: 0.8125rem` (1.45); `--step-code: 0.9375rem` (Mono). Old steps removed.
- Titles carry no full stop ("Check medicines together").
- No capitalised labels, no " · " joining phrases, no "→" on controls, monospace only for codes people copy (ATC codes, Philippine registration numbers, Singapore licence numbers, RxNorm ids, DailyMed set ids), no phrase coloured inside a sentence, left-aligned, square corners.
- Widths: wide for Home, Check, Medicines, a medicine, a brand, Formulary, Compare, Admin; narrow for Ask, My list, Account, About, Contact, Privacy, Terms, Sign in, Create an account, Page not found.
- The accent never touches a finding; `--sev-*` only on findings; the three negatives (no known interaction, not in the reference data, failed) never look alike; not checkable keeps its hatching.
- Public pages identity only (Home included: its sample shows recognition, never an interaction); never "discontinued" or "removed"; never "registered" for the US.
- Every margin, padding and gap on `--space-1`…`--space-9` (or 0/auto).
- WCAG AA text, 3:1 control edges, 24px targets, visible focus, reduced motion respected.
- Every example that names a medicine or a result is checked against the local data before it ships.

## Review Focus

1. **A long name at 390px** (a brand such as "Amino Acid Solutions for Immunonutrition/Immunoenhancement", a five-ingredient combination) in Compare's table, a facts row or a slot row: wraps, never scrolls the page sideways. Pinned in Task 10's browser pass and in Task 7's test of a long ingredient list.
2. **429 on any page, not only Check**: on the demo network the per-route limit is shared by the room; every lookup that fails 429 shows "Too many lookups…" with Try again. Pinned in Task 2 (one component) and each page task's failure test.
3. **Keyboard only**: the restyled buttons, fields, segmented controls, jump rows and the drawer all show focus and are reachable in order. Pinned in Task 10's pass.
4. **Reduced motion**: Home's names are already marked, no sweep. Pinned in Task 4.
5. **Printing Check**: the printed sheet still shows every finding, folded ones included, after the restyle. Pinned in Task 5.

---

### Task 1: Foundation: type, tokens, the rules test

**Files:**
- Modify: `medguard/index.html` (font link), `src/assets/medguard.css` (`:root` tokens, base type, `.data-token` to Atkinson Mono), `src/plugins/vuetify.js` (theme mirror of `--mark`), `src/assets/tokens.test.js`
- Create: `src/assets/style-rules.test.js`

**Interfaces:**
- Produces: tokens `--mark`, `--mark-tint`, `--step-title|section|body|small|caption|code`; `--font-body`, `--font-mono` (Atkinson Mono). Class `.hl` (the highlighter: `--mark-tint` swash behind ink text) and `.data-token` (codes).
- Produces: `style-rules.test.js` exporting nothing; it holds `const PENDING = new Set([...])`: every `.vue`/`.css` path under `src` (relative, `views/HomeView.vue` etc.) that still breaks a rule. Each later task deletes its files from `PENDING`.

- [ ] **Step 1: Write `style-rules.test.js`** reading every non-test `.vue`, `.css` and `.js` under `src`, with five checks, each skipping files in `PENDING`: `font-size` values must be `var(--step-*)` or `inherit`; no `text-transform: uppercase`; no `→` in a `.vue` file; no ` · ` in `.vue` files nor in `src/config`, `src/util`, `src/composables` `.js` sources; margin, padding and gap values only `var(--space-*)`, `0`, `auto` or `inherit`; no `Fraunces` or `JetBrains`. A sixth test asserts every `PENDING` entry still exists (so a deleted file leaves the list). Fill `PENDING` with every file that fails today.
- [ ] **Step 2: Add the accent pairs to `tokens.test.js`**: TEXT gets `['ink', 'mark']` and `['ink', 'mark-tint']`; UI gets `['ink', 'surface-page']` for the pink button's border (already passes).
- [ ] **Step 3: Run** `npx vitest run src/assets` and expect the token test to FAIL (no `--mark` yet) and the rules test to PASS with the full `PENDING` list.
- [ ] **Step 4: Implement**: the font link; the tokens and steps (old steps deleted, their few users switched); `body` and headings in Atkinson; `.hl`; `--font-display` deleted, `.font-display` and `.label-eyebrow` left in place until Task 10 removes their last users.
- [ ] **Step 5: Run** `npx vitest run` (all 497+ pass) and `npm run build`.
- [ ] **Step 6: Commit** `Set the type and accent the redesign builds on`.

### Task 2: States

**Files:**
- Modify: `src/util/api.js`, `src/util/api.test.js`, `src/router/index.js`, `src/App.vue`
- Create: `src/util/states.js`, `src/util/states.test.js`, `src/components/{FailedState,LoadingLine,EmptyState,OfflineBanner}.vue` with tests, `src/views/NotFoundView.vue` with a test

**Interfaces:**
- Produces: every rejection from `api` carries `status` (number or undefined) and `kind`: `'offline'` (fetch threw and `navigator.onLine` is false), `'failed'` (fetch threw while online, or status ≥ 500), `'rate-limited'` (429), `'denied'` (401, 403), `'not-found'` (404), `'ambiguous'` (409), `'invalid'` (other 4xx).
- Produces: `failureMessage(err): string` in `util/states.js` — `failed`: "MedGuard could not reach its data, so nothing was checked." `rate-limited`: "Too many lookups from this network in the last minute. Wait a moment, then try again." `offline`: "You're offline. MedGuard needs a connection to look medicines up."
- Produces: `<FailedState :error :kept? @retry>` (`.error-strip`, `role="alert"`, the message, then `kept` as a second sentence when given, e.g. "Your medicines are still here.", and a "Try again" button emitting `retry`); `<LoadingLine :what>` ("Loading {what}…", `role="status"`); `<EmptyState>` (default slot: the sentence; slot `action`: the control); `<OfflineBanner>` (one line under the menu while `navigator.onLine` is false, from `online`/`offline` events); route `/:pathMatch(.*)*` renders `NotFoundView` ("There is no page at {path}." then `MedicineFinder`).

- [ ] **Step 1: Failing tests**: `api.test.js` gets one case per kind (a thrown `TypeError` with `navigator.onLine` false and true, 429, 403, 404, 409, 400, 503); `states.test.js` pins the three messages verbatim; `FailedState` emits `retry` on its button and shows `kept`; `OfflineBanner` appears on an `offline` event and goes on `online`; the router test opens `/medicnes` and finds "There is no page at /medicnes."
- [ ] **Step 2: Run** `npx vitest run src/util src/components src/router` and expect FAIL.
- [ ] **Step 3: Implement**; `App.vue` places `OfflineBanner` directly under `NavBar`.
- [ ] **Step 4: Run** the suite; the new files are not in `PENDING`, so the rules test already holds them to the system.
- [ ] **Step 5: Commit** `Design the loading, failed, rate-limited, offline and not-found states`.

### Task 3: The shell: page header, menu, footer, controls

**Files:**
- Create: `src/components/PageHeader.vue` (+ test)
- Modify: `src/components/NavBar.vue`, `src/components/AppFooter.vue`, `src/assets/medguard.css` (buttons, fields, menus, `.facts`, `.seg`, `.az-jump`, strips), `src/plugins/vuetify.js` (defaults), their tests; remove `NavBar.vue`, `AppFooter.vue`, `medguard.css` from `PENDING`

**Interfaces:**
- Produces: containers `.page-wide` (today's `.editorial-container` width) and `.page-narrow` (today's narrow width), applied by each page task per the Global Constraints list.
- Produces: `<PageHeader :title :description?>` with slot `crumb`; the crumb row's height is reserved whether or not it is used; an `h1` in `--step-title`; the description in `--step-body`, `--ink-muted`.
- Produces classes: `.btn-primary` (`--mark` fill, ink text, 2px ink border), `.btn-secondary` (2px ink outline), `.btn-quiet` (underlined text); `.facts` (a `dl` of label/value rows, ruled between); `.seg` (a row of `aria-pressed` buttons drawn as one segmented control); `.az-jump` (a row of letter buttons); `.state-line`.
- Vuetify defaults: `VBtn` `{ rounded: 0, elevation: 0, ripple: false, variant: 'flat' }`; fields keep `variant: 'plain'` and take the 2px ink box from CSS; labels above the box.

- [ ] **Step 1: Failing tests**: `PageHeader` renders the title as the page's `h1` and no element with `text-transform: uppercase`; `NavBar` marks the current route's link with class `is-here` (the highlighter) and no underline; the footer's group headings read "Navigate", "Legal", "Contact" in sentence case and the last line is "© 2026 MedGuard".
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the suite and the build.
- [ ] **Step 5: Commit** `Restyle the menu, footer, header and controls to the system`.

### Task 4: Home

**Files:**
- Modify: `src/views/HomeView.vue`, `src/views/HomeView.test.js`
- Create: `src/components/SamplePrescription.vue` (+ test)
- Remove `views/HomeView.vue` from `PENDING`

**Interfaces:**
- Consumes: `PageHeader`, `.btn-primary`, `.hl`, `MedicineFinder`.
- Produces: `<SamplePrescription :animate>`: four lines, verbatim: "Biogesic 500 mg tab, 1 tab every 6 hours as needed", "Warfarin 5 mg tab, 1 tab once a day", "Losartan 50 mg tab, 1 tab once a day", "Vit. B complex, 1 cap once a day"; the first three names marked with `.hl`; caption "3 medicines recognised. MedGuard did not recognise the vitamin line." (checked against the data on 2026-11-02); with `animate`, the swash sweeps in name by name (about 1.5 s in all) unless `prefers-reduced-motion: reduce`.

- [ ] **Step 1: Failing tests**: Home's `h1` is "Look up any medicine by any of its names"; the signed-out page has no primary button, a patient's says "Open My list", a professional's "Open Check" (no arrows); the two routes read "Check medicines together" (professionals) and "Compare two medicines" (everyone); the page's text contains no "interaction", "critical", "caution" or "not graded" except the sources line naming DDInter; `SamplePrescription` marks exactly Biogesic, Warfarin and Losartan and shows the caption verbatim; with reduced motion the names carry no animation class.
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement** the two-column page (one column under 900px); the sweep plays once per visit (the existing `momentPlayed` guard) and replaces the mark's flourish.
- [ ] **Step 4: Run** the suite; screenshot at 1280 and 390.
- [ ] **Step 5: Commit** `Rebuild Home around the search and a marked prescription`.

### Task 5: Check (and the shared readout)

**Files:**
- Modify: `src/views/InteractionsView.vue`, `src/components/{MedicineSlot,InteractionReadout,SeverityBlock,SeverityCounts}.vue`, their tests; remove them from `PENDING`

**Interfaces:**
- Consumes: `PageHeader`, `EmptyState`, `LoadingLine`, `FailedState`, `.btn-primary`, `.hl`.
- The slot data model is unchanged. `MedicineSlot` renders a filled slot as a list row (the name picked, its detail beneath, a quiet "Remove") and an empty one as the field labelled "Add a medicine"; the letter badges go. "Add another medicine" is a `.btn-quiet`.
- The Paste tab's read-back marks recognised names with `.hl` (an ambiguous one keeps its amber).

- [ ] **Step 1: Failing tests**: no element shows "A"/"B" slot letters; a filled slot row shows its label and a "Remove" button; the empty readout reads "Add two or more medicines and MedGuard checks every pair." with the first empty slot's field focused; a recognised pasted name carries `.hl`, an ambiguous one does not; a rejected check with `kind: 'rate-limited'` shows "Too many lookups…" and Try again re-runs the check; the `beforeprint` handler still opens every `<details>` (existing test kept); finding rows keep their badges and forms (existing tests unchanged in meaning).
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement**; findings as compact aligned rows, the pair first, the boxes behind it beneath.
- [ ] **Step 4: Run** the suite; check in the browser with Warfarin, Alaxan and Biogesic (critical Ibuprofen + Warfarin, caution Paracetamol + Warfarin, not graded inside Alaxan: verified 2026-11-02), at 1280 and 390, and print-preview.
- [ ] **Step 5: Commit** `Make Check a plain list with compact findings`.

### Task 6: A medicine and a brand

**Files:**
- Modify: `src/views/{MedicineView,BrandView}.vue`, `src/components/{UsLabelNote,FoldedText,MedicineLink}.vue`, their tests; remove them from `PENDING`

**Interfaces:**
- Consumes: `PageHeader` (crumb slot: "Medicines"), `.facts`, `.seg`, `LoadingLine`, `FailedState`.
- Layout: at 960px and wider, a contents list in a left column that stays in view (`position: sticky`) with the sections in order: Summary, Forms and strengths, Brands (n), Combinations (n), US label (when present), then route sections; under 960px it is today's jump row.

- [ ] **Step 1: Failing tests**: the medicine page's summary is a `.facts` list with rows Class, Formulary, Supply class, On record, in that order; the country control is a `.seg` whose buttons keep `aria-pressed`; the contents list names the sections in the fixed order; a failed load shows `FailedState` with Try again re-requesting the page; the brand page's identity rows use the same `.facts`; ATC codes and registration numbers render in `.data-token`, and nothing else on either page does.
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the suite; browser at 1280 and 390 on Paracetamol, Hydrocortisone (route sections) and 4Fever.
- [ ] **Step 5: Commit** `Lay out medicine and brand pages as a summary with contents`.

### Task 7: Compare

**Files:**
- Modify: `src/views/CompareView.vue`, `src/views/CompareView.test.js`, `src/composables/usePublicDrugProfile.js` (strings without " · "); remove them from `PENDING`

**Interfaces:**
- Consumes: `verdictFor`, `strengthMatch`, `inBoth`, `genericOf` (unchanged contracts), `.hl`, `EmptyState`, `FailedState`.
- The two cards become one table: a column per medicine; rows in order: the name with its Brand details or Medicine details link, Where on record, Active ingredients (each linked, the shared ones marked `.hl`), Class (single medicines), Forms and strengths (a strength in both marked `.hl` instead of "in both" text), Formulary. The verdict sentence sits above. Under 640px each row's label sits above its two values.

- [ ] **Step 1: Failing tests**: Biogesic and Alaxan give one table with columns "Biogesic" and "Alaxan" and the row "Active ingredients" where "paracetamol" carries `.hl` in both columns and "ibuprofen" does not; one medicine alone gives a one-column table and "Add a second medicine to compare them."; a 409 shows the amber strip with its choices; a failure shows `FailedState`; a five-ingredient combination's ingredients all render in their cell (Review Focus 1).
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the suite; browser at 1280 and 390.
- [ ] **Step 5: Commit** `Compare two medicines in one table`.

### Task 8: Medicines and Formulary lists

**Files:**
- Modify: `src/views/{MedicinesView,FormularyView}.vue`, `src/components/MedicineFinder.vue`, their tests; remove them from `PENDING`

**Interfaces:**
- Consumes: `.az-jump`, `.seg`, `LoadingLine`, `FailedState`, `EmptyState`.
- Medicines: the search first; then one control choosing "By name" or "By body system"; by name, an `.az-jump` row shows one letter's medicines at a time (default A) under that letter's heading, fetched in pages of 200 (`/api/public/medicines?letter=X&limit=200&offset=…`) until `total` is reached (C has 209); letters with none for the chosen country are shown but disabled. Body system works as today. Country stays.
- Formulary: the editions as one `.seg`; the names list one letter at a time with the same jump row; typing in the filter shows matches from every letter.

- [ ] **Step 1: Failing tests**: Medicines opens on A with the heading "A"; choosing C requests offset 0 then 200 and lists both pages; Paracetamol is filed under P (its title); the Formulary's jump row shows one letter's names; its filter "(as" finds names under several letters; a failed list load shows `FailedState`.
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the suite; browser at 1280 and 390.
- [ ] **Step 5: Commit** `Browse medicines and formulary names one letter at a time`.

### Task 9: Ask, My list, Account, Admin, Sign in, Create an account

**Files:**
- Modify: `src/views/{ChatView,DashboardView,AccountView,AdminView,LoginView,SignupView}.vue`, their tests; remove them from `PENDING`

**Interfaces:**
- Consumes: `PageHeader`, `.facts`, the button classes, `EmptyState`, `FailedState`, `LoadingLine`.
- Ask: one column; the primary button reads "Ask"; the unverified warning unchanged; "N questions left today" as a caption. My list: the shelf as Check's rows; adding says "Added {label} to My list." beside the list (`role="status"`). Account and Admin: `.facts` summary rows with each action at the row's end. Sign in and Create an account: restyled fields and buttons, words unchanged.

- [ ] **Step 1: Failing tests**: Ask's button text is "Ask"; a 429 on Ask shows the shared rate-limited message; adding Biogesic on My list shows "Added Biogesic to My list."; an empty My list shows `EmptyState` with the add field focused; Account's rows render as `.facts`.
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the suite.
- [ ] **Step 5: Commit** `Restyle Ask, My list, Account, Admin and sign-in to the system`.

### Task 10: Reading pages, clean-up, CLAUDE.md, the full pass

**Files:**
- Modify: `src/views/{AboutView,PrivacyView,TermsView,ContactView}.vue`, their tests; `src/assets/medguard.css` (delete `.label-eyebrow`, `.font-display`, `.mono-line`, `.editorial-*` once unused); `CLAUDE.md` (the design paragraph)
- Delete: `src/components/EditorialHeader.vue`, `src/components/EditorialEmptyState.vue`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Failing test**: `style-rules.test.js` asserts `PENDING` is empty.
- [ ] **Step 2: Run** and expect FAIL with the four reading pages listed.
- [ ] **Step 3: Implement**: the shared title size; Privacy, Terms and About open with a contents list linking their sections; Contact's email as plain selectable text (not monospace); delete the retired components and classes; rewrite CLAUDE.md's design paragraph ("Prescription ink", Fraunces on reading pages, the mark's flourish) to this system.
- [ ] **Step 4: Run** `npx vitest run`, `npm run lint`, `npm run build`; then the browser pass at 1280 and 390 on every route (no sideways scroll, focus visible by keyboard through the menu, drawer, a field, a segmented control, a jump row and Compare's links; reduced motion on Home; no console errors).
- [ ] **Step 5: Commit** `Finish the redesign: reading pages, clean-up and docs`.

### Release

Website only, after the owner's go-ahead: PR into develop, then the release PR into main, then `npm run build` (bundle names the deployed API) and `firebase deploy --only hosting --project medguard-501507`, then the live check of Home, Check, Paracetamol, Compare and a 404.
