# Page reorganisation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each page does one job: a grouped menu, a search on Home, Compare for two medicines, search first on the Medicines list, a summary first on a medicine page, and the audit's two bugs fixed.

**Architecture:** Website only (`medguard/`); no API, schema or data change. The Medicines search moves into one component, `MedicineFinder`, used by Home and the Medicines list. The menu becomes groups computed by one pure function in `config/site.js`, which `NavBar` renders.

**Tech Stack:** Vue 3 + Vuetify, Vitest + @vue/test-utils.

**Spec:** `docs/audit/2026-10-31-page-reorganisation-spec.md` (owner-approved 2026-10-31). Audit behind it: `docs/audit/2026-10-31-page-audit.md`.

## Global Constraints

- Branch `feature/page-reorganisation`, cut from `feature/phfda-leaflets` (PR #56, not yet merged); rebase onto `develop` once #56 merges. Commits carry no `Co-Authored-By` or other attribution line. Push only when the owner asks.
- Nothing a page shows today disappears: it may move, fold or sit behind a heading.
- Only Home's and the Medicines list's search open a page. Compare's fields, Check's slots and My list's field pick for their own page.
- Public pages show identity only, never interactions. `--sev-*` colours only on findings. Never "discontinued" or "removed"; never "registered" for the US.
- Every margin, padding and gap on the `--space-1`…`--space-9` scale; colours and fonts from the tokens in `medguard.css`. No new dependency; icons are `@mdi/js` path constants.
- British spelling in copy. Works at 390 px wide with no sideways scroll.
- Each task ends green on `cd medguard; npx vitest run` and `npm run lint`.

## Review Focus

1. **A signed-in account whose role has not loaded** (`role` null): the menu shows no tools group, never a flash of the professional's tools to a patient; the account menu still shows. Test in Task 1.
2. **Switching "Browse by" with a filter set:** the filter of the hidden choice is cleared and the list refetched, so a letter you can no longer see never narrows the list. Test in Task 2.
3. **A medicine page in a country with no products:** no jump row, and the existing "No registered products on file" line. Test in Task 5.
4. **A link into a route section** (`/medicines/hydrocortisone#topical`, which Check and the medicine links use): the section keeps its id `topical`. Test in Task 5.
5. **Compare opened from a medicine page with one pick** (`/compare?a=product:28928`): the card shows with the prompt for a second medicine. Test in Task 4.

---

### Task 1: The grouped menu

**Files:**
- Modify: `medguard/src/config/site.js` (`navLinks`, new `menuFor`)
- Modify: `medguard/src/components/NavBar.vue`
- Test: `medguard/src/config/site.test.js`, `medguard/src/components/NavBar.test.js`
- Commit with it: `docs/audit/2026-10-31-page-audit.md`, `docs/audit/2026-10-31-page-reorganisation-spec.md`, this plan

**Interfaces:**
- Produces: every `navLinks` entry gains `group: 'tools' | 'reference' | 'account'`; Home leaves `navLinks` (it stays in `footerLinks`). `menuFor({ isAuthenticated: boolean, role: 'pharmacist' | 'patient' | null, isAdmin: boolean }) => { tools: Link[], reference: Link[], account: Link[] }`, each group in `navLinks` order, filtered by the existing `auth`, `role` and `admin` rules (moved here from `NavBar.visibleLinks`).

- [ ] **Step 0: Branch and commit the documents**

```bash
git switch -c feature/page-reorganisation feature/phfda-leaflets
git add docs/audit/2026-10-31-page-audit.md docs/audit/2026-10-31-page-reorganisation-spec.md docs/audit/2026-10-31-page-reorganisation-plan.md
git commit -m "Page audit, and the spec and plan for reorganising the pages"
```

- [ ] **Step 1: Write the failing tests.** In `site.test.js`, replace "puts Medicines right after Compare" with:

```js
it('groups the menu: tools first, then reference, then the account', () => {
  const labels = (g) => g.map((l) => l.label)
  const pro = menuFor({ isAuthenticated: true, role: 'pharmacist', isAdmin: false })
  expect(labels(pro.tools)).toEqual(['Check', 'Ask'])
  expect(labels(pro.reference)).toEqual(['Medicines', 'Compare'])
  expect(labels(pro.account)).toEqual(['Account', 'Sign out'])
  const patient = menuFor({ isAuthenticated: true, role: 'patient', isAdmin: false })
  expect(labels(patient.tools)).toEqual(['My list'])
  const out = menuFor({ isAuthenticated: false, role: null, isAdmin: false })
  expect(labels(out.tools)).toEqual([])
  expect(labels(out.account)).toEqual(['Sign in'])
  expect(labels(menuFor({ isAuthenticated: true, role: 'pharmacist', isAdmin: true }).account)).toEqual(['Account', 'Admin', 'Sign out'])
})
it('shows no tools while the role is unknown', () => {
  const m = menuFor({ isAuthenticated: true, role: null, isAdmin: false })
  expect(m.tools).toEqual([])
  expect(m.account.map((l) => l.label)).toContain('Account')
})
it('leaves Home to the logo and the footer', () => {
  expect(navLinks.some((l) => l.to === '/')).toBe(false)
  expect(footerLinks[0].links[0]).toEqual({ label: 'Home', to: '/' })
})
```

Keep the existing "My list" and footer-order assertions. In `NavBar.test.js`, keep both admin tests (the Admin link still renders, now inside the account menu, with the count) and add: the desktop bar renders the tools group before the reference group (`Check` precedes `Medicines` in the text), and the account menu's activator reads "Account" and shows the waiting count when `isAdmin && pendingApplications`. Stub `v-menu` as `{ template: '<div><slot name="activator" :props="{}" /><slot /></div>' }`.

- [ ] **Step 2: Run** `npx vitest run src/config/site.test.js src/components/NavBar.test.js`. Expected: FAIL, `menuFor` is not exported.

- [ ] **Step 3: Implement.** `menuFor` in `site.js`. `NavBar.vue` renders `tools` and `reference` as two link groups with a gap of `--space-7` between groups (`--space-6` within), then the account group: signed out, its one link (Sign in); signed in, a `v-menu` whose activator button reads "Account" (plus the existing `.nav-count` when the admin has applications waiting) and whose list holds Account, Admin (administrator only) and Sign out. The drawer lists the same three groups, each under a small `.label-eyebrow` heading: "Tools", "Reference", "Account".

- [ ] **Step 4: Run** the two test files, then `npx vitest run`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -am "A menu in groups: tools, reference, and the account"`

### Task 2: One finder, and the Medicines list with its search first

**Files:**
- Create: `medguard/src/components/MedicineFinder.vue`
- Modify: `medguard/src/views/MedicinesView.vue`
- Test: `medguard/src/views/MedicinesView.test.js`

**Interfaces:**
- Produces: `MedicineFinder.vue`, props `{ id: String = 'med-search', label: String = 'Find a medicine or a brand' }`, emits `searching(query: string)`, the trimmed query, `''` when cleared. It owns the input, the search requests, the results list and the held-back rows, moved unchanged from `MedicinesView` (`runSearch`, `HELD_BACK_REASONS`, the hit mapping).

- [ ] **Step 1: Write the failing tests** in `MedicinesView.test.js` ("Medicines browse page"):

```js
it('puts the search first, before the filters', async () => {
  const w = await open()
  const html = w.html()
  expect(html.indexOf('id="med-search"')).toBeLessThan(html.indexOf('Country'))
})
it('browses by first letter or by body system, one at a time, letter first', async () => {
  const w = await open()
  expect(w.findAll('button.letter').length).toBe(27)
  expect(w.findAll('button.group')).toHaveLength(0)
  await w.findAll('button.browse-by').find((b) => b.text() === 'Body system').trigger('click')
  expect(w.findAll('button.letter')).toHaveLength(0)
  expect(w.findAll('button.group').length).toBeGreaterThan(0)
})
it('clears the hidden choice when switching, so it never narrows the list unseen', async () => {
  const w = await open()
  await w.findAll('button.letter').find((b) => b.text() === 'B').trigger('click')
  await flushPromises()
  await w.findAll('button.browse-by').find((b) => b.text() === 'Body system').trigger('click')
  await flushPromises()
  expect(listCalls().at(-1)).not.toContain('letter=')
})
```

Update "filters by first letter and by body system" to switch to Body system before picking a group. The "Medicines search" tests stay as they are: they mount the view, which now holds the finder.

- [ ] **Step 2: Run** `npx vitest run src/views/MedicinesView.test.js`. Expected: the three new tests FAIL.

- [ ] **Step 3: Implement.** Move the search into `MedicineFinder.vue`. In `MedicinesView`, the finder sits above the worktable, full width, and `@searching` sets the view's `searching`, which hides the list as now. The filters keep Country; below it, "Browse by" is two `button.browse-by` toggles (`aria-pressed`), "First letter" and "Body system", `browseBy = ref('letter')`; switching sets the hidden one's filter to `''` and calls `fetchRows()` only if that filter was set.

- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -am "Medicines: the search first, and one Browse by choice"`

### Task 3: Home's search and button

**Files:**
- Modify: `medguard/src/views/HomeView.vue`
- Test: `medguard/src/views/HomeView.test.js`

**Interfaces:**
- Consumes: `MedicineFinder` (Task 2).

- [ ] **Step 1: Write the failing tests.** Mock `@/util/api` and `vue-router` (`RouterLink`, `useRouter`) as `MedicinesView.test.js` does, and the store with `{ isAuthenticated, isPharmacist }`.

```js
it('has a search that opens a brand on its own page', async () => {
  api.get.mockImplementation((p) => Promise.resolve({ data: p.startsWith('/api/public/drugs')
    ? [{ kind: 'product', product_id: 7, brand: 'Biogesic', ingredients: ['Acetaminophen'], country_codes: ['PH'], presentations: [] }] : [] }))
  const w = open()
  await w.find('input#home-search').setValue('biog')
  await vi.advanceTimersByTimeAsync(300); await flushPromises()
  expect(w.find('a[href="/brands/7"]').exists()).toBe(true)
})
it('offers a professional the checker and a patient My list, and no button signed out', () => { /* cta label per tier; signed out: no .hero-cta button */ })
it('drops the "Signed in" dot', () => { expect(open().text()).not.toContain('Signed in') })
```

- [ ] **Step 2: Run** `npx vitest run src/views/HomeView.test.js`. Expected: FAIL.

- [ ] **Step 3: Implement.** Under the masthead, a row: `<MedicineFinder id="home-search" />` taking the width, and beside it the tier's button (Check "Open the checker →" to `/check`; patient "Open My list →" to `/dashboard`); signed out, the finder alone. The row wraps at phone width. `cta` returns `null` signed out; `cta.meta` and `.hero-cta-meta` go. The premise text and the three columns stay below.

- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -am "Home: a search box, and the button for the signed-in tier"`

### Task 4: Compare compares two, and says plainly when a name is not looked up

**Files:**
- Modify: `medguard/src/views/CompareView.vue`, `medguard/src/composables/usePublicDrugProfile.js`
- Test: `medguard/src/views/CompareView.test.js`, `medguard/src/composables/usePublicDrugProfile.test.js`

**Interfaces:**
- Produces: `usePublicDrugProfile()` also returns `failed: Ref<boolean>`, true only when a lookup failed for a reason other than 404 or 409.

- [ ] **Step 1: Write the failing tests.** First change the `lookUp` helper to set `w.vm.nameA = 'X'` instead of clicking a chip (the chips now fill both fields). Then:

```js
it('offers example pairs that fill both fields', async () => { /* chips read 'Panadol and Biogesic',
  'Lipitor and Crestor', 'Alaxan and Medicol'; clicking the first sets nameA 'Panadol', nameB 'Biogesic' */ })
it('asks for a second medicine while only one is picked', async () => {
  const w = await lookUp(biogesic)
  expect(w.text()).toContain('Add a second medicine to compare them.')
})
it('asks for the second when opened from a medicine page with one pick', async () => { /* route.query = { a: 'product:28928' } */ })
it('links a medicine looked up by name to its page', async () => { /* drug card: a[href="/medicines/acetaminophen"] reading "Medicine details" */ })
it('shows a name matching several products, or none, in amber, never as a failure', async () => {
  /* api rejects { status: 409 } -> .warn-strip with "matches several products", no .error-strip;
     { status: 404 } -> .warn-strip "We couldn’t find that medicine…" */
})
it('shows a failed lookup in red, and never as "couldn\'t find"', async () => {
  /* api rejects { status: 500 } -> .error-strip "MedGuard could not look that up. Try again." */
})
```

In `usePublicDrugProfile.test.js`: `failed` is false after a 404 and a 409, true after a 500, false again after the next success.

- [ ] **Step 2: Run** the two files. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - Lede: "Different brands can hold the same medicine. Enter two to see whether they’re the same, and what each one contains." B's label loses "(optional)".
  - `examples` becomes `[['Panadol', 'Biogesic'], ['Lipitor', 'Crestor'], ['Alaxan', 'Medicol']]`, shown "Panadol and Biogesic"; `tryExample([a, b])` sets both names. Each resolved to one product on the local API on 2026-10-31 (same medicine; same drug class; shares ibuprofen).
  - With one card and no verdict, a line above the card: "Add a second medicine to compare them."
  - A card for a drug looked up by name links to `medicineLink(p.drugName)`, "Medicine details", where a product card has "Brand details".
  - The strip: `.warn-strip` when the error is a 404 or 409, `.error-strip` when `failed`. In the composable, a non-404/409 error says "MedGuard could not look that up. Try again." (it said "couldn’t find", which presented a failure as an answer about the data).

- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -am "Compare: two medicines side by side, and an unfound name in amber"`

### Task 5: A medicine page reads as a summary first

**Files:**
- Modify: `medguard/src/views/MedicineView.vue`
- Test: `medguard/src/views/MedicineView.test.js`

- [ ] **Step 1: Write the failing tests:**

```js
it('shows one class, and the rest on request', async () => {
  const w = await show(acetaminophen)
  expect(w.text()).toContain('Anilides')
  expect(w.text()).not.toContain('Opioids in combination')
  await w.find('button.classes-more').trigger('click')   // reads "+1 more"
  expect(w.text()).toContain('Opioids in combination with non-opioid analgesics')
})
it('offers jumps to the forms, brands and combinations, with counts', async () => {
  const jump = (await show(acetaminophen)).find('nav.med-jump')
  expect(jump.findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
    ['Forms and strengths', '#forms'], ['Brands (2)', '#brands'], ['Combinations (1)', '#combinations']])
})
it('lists the route sections in the jump row, keeping their anchors', async () => {
  const w = await show(hydrocortisone)
  expect(w.find('nav.med-jump').findAll('a').map((a) => a.attributes('href'))).toEqual(['#other-forms', '#topical'])
  expect(w.find('#topical').exists()).toBe(true)
  expect(w.findAll('h2').map((h) => h.text())).not.toContain('Hydrocortisone')
})
it('has no jump row in a country with nothing on file', async () => { /* nothing: no nav.med-jump */ })
```

Update "names the medicine, its other names, classes and formulary listing" to expect only the first class until "+1 more" is pressed.

- [ ] **Step 2: Run** `npx vitest run src/views/MedicineView.test.js`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - Classes: `classes[0]` (the API orders the display class first), then `button.classes-more` "+N more" toggling the rest in place.
  - The jump row is `<nav class="med-jump" aria-label="On this page">` under the supply line. With one section: links to `#forms`, `#brands`, `#combinations` for the blocks this country has, the counts being the lists' lengths (`e.brands.length`, `e.combos.length`), and those blocks get the ids. With route sections: one link per section, "Other forms" (`#other-forms`) for the plain one, the route's words for the rest (`SECTION_TITLES`). No blocks in this country, no row.
  - The plain section, when route sections stand beside it, is headed "Other forms" with the id `other-forms`; route sections keep their ids.

- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -am "A medicine page: one class, and a row of jumps down the page"`

### Task 6: Check keeps a pasted name as written

**Files:**
- Modify: `medguard/src/util/selection.js` (`slotFromParsed`)
- Test: `medguard/src/util/selection.test.js`

- [ ] **Step 1: Write the failing test:**

```js
it('keeps the name a pasted drug was found by, with the reference name beneath', () => {
  expect(slotFromParsed({ kind: 'drug', drug_name: 'Acetylsalicylic acid', matched_text: 'aspirin' }))
    .toEqual({ name: 'Acetylsalicylic acid', label: 'Aspirin', detail: 'Acetylsalicylic acid', query: null, note: null })
})
```

The existing Warfarin case (matched text equals the name) keeps `label: null, detail: null`.

- [ ] **Step 2: Run** `npx vitest run src/util/selection.test.js`. Expected: FAIL.

- [ ] **Step 3: Implement.** For a drug row whose `matched_text` differs from `drug_name` ignoring case: `label` is `matched_text` with its first letter capitalised (the parser lowers the text), `detail` is `drug_name`.

- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -am "Check: a pasted name keeps the name it was found by"`

### Task 7: Check it on screen, and record it

**Files:**
- Modify: `CLAUDE.md` (Architecture §7: the menu groups, Home's finder, `MedicineFinder`, Compare for two, the medicine page's summary and jump row), `docs/audit/report-notes.md` (a dated section)

- [ ] **Step 1:** `npm run lint; npm run build`. Expected: both exit 0.
- [ ] **Step 2:** With the API and `npm run dev` running, screenshot Home, Compare (one pick, then a pair), Medicines, `/medicines/acetaminophen` and `/medicines/hydrocortisone` at 1280 and 390 wide, signed in as the demo professional. Expected: no sideways scroll at 390; the menu groups and the drawer's headings show; the jump row wraps.
- [ ] **Step 3:** Update the two documents.
- [ ] **Step 4: Commit** `git commit -am "Record the page reorganisation"`
