# Frontend Review — Vue 3 SPA

`medguard`: Vue 3 + Vuetify + Pinia + Vite, Firebase Auth. The "Apothecary Editorial" design system
is intentional and **off-limits** (per CLAUDE.md) — nothing here proposes restyling. Auth guards
correctly protect `/check` and `/ask`; the severity "fixed lookup, not generated advice" framing is
surfaced in the UI rather than buried in a footer.

The SPA is in good shape structurally. The previous audit's frontend bugs are gone along with the
Dashboard that held them, and the reuse layer added in `d0b538f` is real: one `useDrugSearch`
factory parameterised by endpoint, one `DrugSearchField` switching between autocomplete and combobox,
shared editorial components, design tokens instead of scattered literals. Findings here are about a
safety-critical UI state, delivered bundle weight, and test coverage.

## High

### 1. The all-clear panel could contradict the data

`src/views/InteractionsView.vue:108`

The backend previously dropped drug names it couldn't resolve (see
[`backend.md`](./backend.md) Finding 1), returning an empty interaction list. The view rendered that
as the green reassurance panel:

```
✓ No interactions found.
  No recorded interaction among these 2 medicines in the reference data.
```

So a misspelled or uncovered drug produced an affirmative all-clear — in the one view a pharmacist
consults before dispensing. The `/check` field is a restricted autocomplete, which makes this hard to
reach through the UI, but "hard to reach through the current UI" is not the same as safe: the store
takes whatever the API returns, and the API is a trust boundary.

**Fixed** alongside the backend change. The store now keeps `unresolved` (`src/stores/store.js`), and
the view:

- shows an amber `.warn-strip` above the findings, naming the drugs in the spelling the user typed,
  and states that not-checked is not the same as safe;
- gates the all-clear panel on `!interactionsStore.unresolved.length`, so the green panel and the
  warning can never appear together;
- clears `unresolved` in `clear()` along with the results, so a stale warning can't survive into the
  next check.

The strip reuses the existing shared-class vocabulary rather than inventing styling. `.warn-strip`
was added to `medguard.css` as the amber sibling of `.error-strip` (crimson) for caution-not-failure
states — its text is `--ink-soft`, not `--amber`, because `--amber` on `--tint-amber` measures
~3.5:1 and fails WCAG AA; `.reference-block` already handles its copy the same way.

## Medium

### 2. The SPA ships 5.6 MB

Measured from a production `npm run build` (`medguard/dist/assets/`):

| Asset | Size | Cause |
|---|---|---|
| `index-*.css` | 813 KB | Full Vuetify styles + every MDI glyph class |
| `index-*.js` | 730 KB (218 KB gzip) | `import * as components` / `* as directives` in `src/plugins/vuetify.js:3` defeats tree-shaking — the whole component library is retained |
| `materialdesignicons-webfont.*` | 2.3 MB across `.ttf` (1.3 MB), `.eot` (1.3 MB), `.woff` (588 KB), `.woff2` (403 KB) | `@mdi/font` ships ~7,000 icons in four formats; the app uses roughly 12 |
| `medguard-logo-*.svg` | 467 KB | Unoptimized SVG, and it is on the critical path — imported by both `HomeView` and `LoginView` |
| **Total `dist/`** | **5.6 MB** | |

Vite itself flags the JS chunk (`Some chunks are larger than 500 kB after minification`).

For a nine-page reference tool this is heavy, and the `.eot` file is dead weight on any browser from
the last decade. Three independent fixes, in value order:

1. **Drop `@mdi/font` for `@mdi/js` + Vuetify's `mdi-svg` iconset.** Removes 2.3 MB of webfonts and
   most of the 813 KB CSS, shipping only the icons actually referenced. Highest payoff.
2. **Add `vite-plugin-vuetify` with `autoImport` and delete the `import *`.** The official route to
   tree-shaking; typically removes the majority of the Vuetify JS.
3. **Run the logo through SVGO.** A 467 KB "vector" almost certainly contains an embedded raster or
   unsimplified path data.

**Recommended, not applied.** (1) touches the icon call site in ~10 components, and the result needs
a visual check against a hand-built design system. Trading 3 MB for a broken masthead is not an
improvement, and an audit pass is the wrong place to make that judgement blind. Each fix is
independently verifiable with `npm run build`; do them one at a time.

### 3. Test coverage was thin, and none of it reached a component

Before this pass: 13 tests in 3 files (`severity.test.js`, `useEditorialDate.test.js`,
`store.test.js`). Roughly 1,700 lines of view code and 8 components had no coverage at all.

**Partly fixed** — now **33 tests in 5 files, all passing**. The approach taken was to test the pure
decisions rather than stand up Vuetify mounting scaffolding:

- **`verdictFor(a, b)` extracted** from `CompareView.vue` into `usePublicDrugProfile.js` as a pure
  export, mirroring how `config/severity.js` already exports `severityFor`/`severityRank`. This is
  the logic a member of the public reads off the Compare view — same-medicine / same-class /
  different — and it was previously untestable without mounting the whole view. Ten tests now pin
  every branch, including two that matter because enrichment is best-effort: two records with
  `genericName: null` must **not** be judged the same medicine, and neither must two with
  `className: null`. The view is now a one-line `computed` over it.
- **`useDrugSearch`** — seven tests on the row→suggestion mapping, which decides which name the
  pharmacist reads while keeping `value` on the canonical name the interactions table is keyed on.
  Getting that inverted would send a brand name to an endpoint that only accepts canonical names.
- **`store.test.js`** — three new tests on `unresolved` handling, since the view's all-clear panel is
  gated on it (Finding 1).

Still open, deliberately: no test mounts a component. `MedicineSlot`'s add/remove/exclude behaviour
and `InteractionsView`'s critical/caution split are worth covering and would need
`@vue/test-utils` plus a Vuetify test plugin. `@vue/test-utils` is already a devDependency, so this
is scaffolding work rather than a new dependency.

CI now runs `npm test`, `npx eslint .`, **and** `npm run build` for the SPA — the build step catches
a template or import error that unit tests never load.

## Low

### 4. `robots.txt` referenced a removed route

`medguard/public/robots.txt` disallowed `/dashboard`, which no longer exists, and did **not**
disallow `/check` — the auth-gated route that replaced it. Harmless in practice (the route redirects
unauthenticated visitors), but the file's stated intent was to exclude auth-gated app routes and it
had stopped doing that. **Fixed.**

`public/sitemap.xml` was checked and is correct — public routes only, no auth-gated paths.

## Confirmed good

- **Severity display never derives severity.** `config/severity.js` maps an already-decided value to
  an icon, label, and colour, and says so in a comment. `severityFor` falls back to `caution` for an
  unrecognised value, so an unknown severity can never render as reassuring — the fail-safe direction
  matches the backend's `severityFromLevel`.
- **Severity reads without colour.** Every state carries a distinct shape (octagon / triangle /
  badge) plus a text label; Compare's verdicts carry `=` / `≈` / `≠` glyphs. Colour is redundant
  reinforcement throughout, which is the correct approach for a clinical tool and for accessibility.
- **Auth hydration ordering is right.** `main.js` awaits `authStore.init()` — which resolves on the
  first `onAuthStateChanged` — before mounting, so the router guard never sees an empty session and
  bounce a signed-in user to `/login`.
- **`keep-alive` excludes `InteractionsView`**, and the view also clears the store `onUnmounted`, so
  the last check's drug list doesn't persist on a shared counter terminal. Belt and braces, correctly
  so for a shared device.
- **Debounce is shared**, not re-hand-rolled per composable (`util/debounce.js`), and
  `usePublicDrugProfile` carries a sequence guard so a slow earlier response can't clobber a newer
  one — a real race, correctly handled.
- **`api.js` fails loudly on a missing prod base URL** (`console.error` when `import.meta.env.PROD`)
  rather than silently hitting localhost.
- **Each search instance is per-input.** `useDrugSearch` is called once per `MedicineSlot`, so
  several open dropdowns never share a results list.
- **Lint is clean** (`npx eslint .`, zero warnings).
