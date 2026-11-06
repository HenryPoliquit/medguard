# Admin Area Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. This project uses no subagents unless the owner asks. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the administrator an area of their own: a side panel, inside the admin pages only, that reaches every admin page and shrinks to a 72px strip of icons, and an Overview that lists what needs them.

**Architecture:** `/admin` becomes a parent route. Its component, `views/AdminLayout.vue`, holds the panel and a nested, kept-alive `<router-view>` for four child pages: the Overview (new), Applications (today's `AdminView`, trimmed), Email domains (new, moved out of `AdminView`) and Box photos (unchanged). Below 600px the same `<nav>` is restyled as one sticky row of page names. Nothing outside the admin pages changes.

**Tech Stack:** Vue 3, Vue Router 4 (nested routes, merged `meta`), Vuetify 3 (`v-tooltip` only), `@mdi/js`, Vitest with `@vue/test-utils`. No new dependency.

**Spec:** `docs/audit/2026-11-06-admin-area-spec.md` (approved by the owner on 2026-11-06). Read it with this plan.

## Global Constraints

- Website only. No API, database, MCP or agent change, and no new dependency.
- Other pages must not move. `NavBar.vue`, `TabBar.vue`, `App.vue`, `assets/medguard.css`, `menuFor` and `tabsFor` are not touched.
- The account menu's Admin link and Account's Admin row (both `to="/admin"`) stay the only ways in.
- Text sizes from the six `--step-*` steps. Margin, padding and gap from `--space-*`. Corners from the radius tokens. Controls at `--control-height`. `src/assets/style-rules.test.js` enforces all of this.
- No `text-transform: uppercase`. No `→` in a `.vue` file. No `·` in a `.vue` file or in `config/`, `util/` or `composables/`. Router titles may keep theirs.
- Every `<button>` class has a `:hover` rule, and hover sits only under `@media (hover: hover) and (pointer: fine)`.
- The pink (`--mark*`) marks where you are and the waiting count only. No `--sev-*` colour appears anywhere here.
- Icons are `@mdi/js` path constants, never `mdi-*` class strings.
- `localStorage` is read and written only inside `try/catch`.
- Work on `feature/admin-area` (from `develop`). Local commits are allowed. A push or PR needs the owner's word, and the owner merges.
- No `Co-Authored-By` line and no "Generated with" line in any commit or PR.
- `git add` named paths only: nine untracked `.jpg` files sit in the repo root and must never be staged.
- Before pushing, run the website's tests with `VITE_FIREBASE_API_KEY=` set empty.
- Layouts are proved in a browser at 320, 390, 768 and 1440px.
- `medguard/CLAUDE.md` stays under 40,000 characters (CI checks it).
- The shell is PowerShell 5.1, so no `&&`. Commands below run from `medguard/` unless they say otherwise.

## Review Focus

1. **A browser that refuses storage** (private modes, blocked site data). `getItem` and `setItem` throw. The panel must still open by width and still toggle for the visit. Pinned in Task 3.
2. **A stored value the panel doesn't know** (hand-edited, or a later format). Treat it as nothing stored, so the width default applies. Pinned in Task 3.
3. **A phone after a desktop collapse.** The same browser, a narrow window, `collapsed` stored. The row must show every name and no toggle. Pinned in Task 3.
4. **An address ending in a slash** (`/admin/domains/`, from a bookmark or typed). It must open the page and mark it. That is why the panel compares route names, never paths. Pinned in Task 3.
5. **More photos than the aim's top** (60), and none at all. The bar stops at full and says the aim is met. Zero shows `0`, never a blank or a failure. Pinned in Task 2.

---

### Before Task 1: commit the approved spec and this plan

- [ ] From the repo root: `git add docs/audit/2026-11-06-admin-area-spec.md docs/audit/2026-11-06-admin-area-plan.md`, then `git commit -m "Plan the admin area: a side panel and an Overview"`.

### Task 1: Applications and Email domains as two pages

**Files:**
- Create: `medguard/src/views/AdminDomainsView.vue`, `medguard/src/views/AdminDomainsView.test.js`
- Modify: `medguard/src/views/AdminView.vue` (line 8, lines 128-135, the script's `domains` and `load`, styles at 214 and 218-219)
- Modify: `medguard/src/views/AdminView.test.js` (lines 26-40, 150-156, 159-171)

**Interfaces:**
- Consumes: `GET /api/admin/domains`, which returns `[{ domain, institution, note, created_at }]`.
- Produces: `AdminDomainsView.vue`, with no props, used as a child route in Task 3. `AdminView.vue` now reads `GET /api/admin/applications` only.

- [ ] **Step 1: Write the failing tests for the Email domains page**

`AdminDomainsView.test.js` mocks `@/stores/store` and `@/util/api` as `AdminView.test.js` does, with stubs `{ 'v-icon': true }`. Use `DOMAINS` as in `AdminView.test.js:24`, and use `down = Object.assign(new Error('down'), { status: 503, kind: 'failed' })`.

```js
it('lists the work-email domains, with no way to change them here', async () => {
  // moved from AdminView.test.js:150-156, unchanged, plus:
  expect(api.get).toHaveBeenCalledWith('/api/admin/domains')
})
it('says so when there are none', async () => {
  // api.get resolves { data: [] }
  expect(w.find('.domain-list').text()).toBe('None.')
})
it('says a failed load failed, never None, and Try again asks again', async () => {
  // api.get rejects once with down, then resolves DOMAINS
  expect(w.find('.error-strip').text()).toContain('MedGuard could not reach its data.')
  expect(w.text()).not.toContain('None.')
  await w.find('.error-strip button').trigger('click'); await flushPromises()
  expect(w.find('.domain-list').text()).toContain('pgh.gov.ph')
})
it('is headed as the page it is', async () => {
  expect(w.find('h1').text()).toBe('Work-email domains')
  expect(w.text()).toContain('They are changed from the command line, not here.')
})
```

- [ ] **Step 2: Change `AdminView.test.js` to follow Applications**

Delete the test "links to the box photos" (37-40) and the test "shows the work-email domains…" (150-156). Make `open()` resolve every `api.get` with `{ data: JSON.parse(JSON.stringify(data)) }`. In the failure test, the second `mockImplementation` resolves `{ data: { pending: [], approved: [], rejected: [] } }`. Add:

```js
it('holds the applications only: no domains, no box photos link', async () => {
  const w = await open()
  expect(api.get.mock.calls.map((c) => c[0])).toEqual(['/api/admin/applications'])
  expect(w.find('.domain-list').exists()).toBe(false)
  expect(w.find('a[href="/admin/photos"]').exists()).toBe(false)
})
```

- [ ] **Step 3: Run both files and see them fail**

Run: `npx vitest run src/views/AdminDomainsView.test.js src/views/AdminView.test.js`
Expected: FAIL. The domains file can't import its view, and "holds the applications only" fails because `AdminView` still fetches the domains.

- [ ] **Step 4: Write `AdminDomainsView.vue` and trim `AdminView.vue`**

- `AdminDomainsView.vue` is `.page-wide`, then `PageHeader` with title "Work-email domains" and description "A verified email on one of these is approved without a licence check. They are changed from the command line, not here."
- Below that comes `LoadingLine what="the domains"`, else `FailedState` with `@retry="load"`, else the `ul.domain-list` markup moved from `AdminView.vue:131-134`.
- Its styles are `.domain-list` and `.admin-none`, copied from `AdminView.vue`, with a top margin of `var(--space-5)` on the state and the list.
- `load()` follows `AdminView`'s, without the `Promise.all`, and runs `onMounted`.
- In `AdminView.vue`:
  - Delete the `.admin-links` paragraph and its style.
  - Delete the domains section, the `domains` ref and the `RouterLink` import.
  - `load()` becomes one `api.get('/api/admin/applications')`.
  - Drop `.admin-note` from the shared selector.
  - Change the header comment to say the domains have their own page.

- [ ] **Step 5: Run both files and see them pass**

Run: `npx vitest run src/views/AdminDomainsView.test.js src/views/AdminView.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```
git add medguard/src/views/AdminDomainsView.vue medguard/src/views/AdminDomainsView.test.js medguard/src/views/AdminView.vue medguard/src/views/AdminView.test.js
git commit -m "Give the work-email domains a page of their own"
```

### Task 2: The Overview

**Files:**
- Create: `medguard/src/views/AdminOverviewView.vue`, `medguard/src/views/AdminOverviewView.test.js`
- Modify: `medguard/src/config/site.js` (add the constant after `LETTERS`, line 81)

**Interfaces:**
- Consumes: `GET /api/admin/applications`, which returns `{ pending: [...], approved, rejected }`, and `GET /api/admin/photos`, which returns `[...]`.
- Produces: `export const PHOTO_TARGET = { least: 20, most: 50 }` in `config/site.js`, and `AdminOverviewView.vue`, with no props, used as a child route in Task 3. It loads in `onActivated` only, so it must be mounted inside `<KeepAlive>`. Task 3's layout does that.

- [ ] **Step 1: Write the failing tests**

```js
const { auth } = vi.hoisted(() => ({ auth: { isAdmin: true, pendingApplications: 0 } }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))
const global = { stubs: { 'v-icon': true, RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } }
const down = () => Object.assign(new Error('down'), { status: 503, kind: 'failed' })
function serve({ waiting = 2, photos = 12, appsFail = false, photosFail = false } = {}) {
  api.get.mockImplementation(async (path) => {
    if (path === '/api/admin/applications') {
      if (appsFail) throw down()
      return { data: { pending: Array.from({ length: waiting }, (_, i) => ({ user_id: i + 1, created_at: '2026-10-01T08:00:00.000Z' })), approved: [], rejected: [] } }
    }
    if (photosFail) throw down()
    return { data: Array.from({ length: photos }, (_, i) => ({ ref: `DR-${i}` })) }
  })
}
// onActivated runs only inside KeepAlive, as the admin area mounts the page.
const shown = ref(true)
const Host = { setup: () => () => h(KeepAlive, null, [shown.value ? h(AdminOverviewView) : null]) }
async function show(opts) { serve(opts); const w = mount(Host, { global }); await flushPromises(); return w }
// beforeEach: vi.clearAllMocks(); shown.value = true; auth.pendingApplications = 0. enableAutoUnmount(afterEach).
```

The test names and their assertions:

- **"leads with the applications waiting, the count alone, and Review goes to them"**
  - `h1` is "Admin", and the page text contains "What needs you now."
  - `.apps-row .todo-n` is `2`, and `.apps-row .todo-what` is "applications waiting".
  - `.apps-row` text doesn't match `/ago|day|sent|applied|oldest/i`.
  - There is exactly one `.btn-primary` on the page: href `/admin/applications`, text "Review".
  - `auth.pendingApplications` is `2`.
- **"says one application in the singular"**
  - With `waiting: 1`, `.todo-what` is "application waiting".
- **"says nothing needs you when none waits, and keeps the photo row"**
  - With `waiting: 0`, `.apps-row` text is "Nothing needs you right now."
  - There is no `.btn-primary`.
  - `.photos-row .todo-n` is `12`.
- **"shows unread applications as a failure, never 0, and the photo row still works"**
  - With `appsFail`, `.apps-row .error-strip` contains "MedGuard could not reach its data."
  - There is no `.apps-row .todo-n`, and the page doesn't say "Nothing needs you".
  - `.photos-row .todo-n` is `12`.
  - Then `serve()` again and click `.apps-row .error-strip button`: `.apps-row .todo-n` is `2`.
- **"shows an unread photo list as a failure, and the applications row still works"**
  - With `photosFail`, `.photos-row .error-strip` exists and there is no `.photos-row .todo-n`.
  - `.apps-row .todo-n` is `2`.
- **`it.each` "counts %i boxes with a photo toward the aim"** over `[n, width, aim, what]`:
  - `[0, '0%', 'Aim: at least 20, up to 50', 'boxes with a photo']`
  - `[1, '2%', 'Aim: at least 20, up to 50', 'box with a photo']`
  - `[12, '24%', 'Aim: at least 20, up to 50', 'boxes with a photo']`
  - `[50, '100%', 'Aim met: 50 or more', 'boxes with a photo']`
  - `[60, '100%', 'Aim met: 50 or more', 'boxes with a photo']`
  - For each: `.photos-row .todo-n` is `String(n)` and `.photos-row .todo-what` is `what`.
  - `.photos-row` text contains `aim`.
  - `.todo-bar` has `aria-hidden="true"`, and `.todo-bar i` has `element.style.width === width`.
  - `a.btn-secondary` has href `/admin/photos` and text "Add photos".
- **"reads both lists again each time it is shown"**
  - `show()`, then `serve({ waiting: 1 })`.
  - Set `shown.value = false`, `await nextTick()`, set `shown.value = true`, `await flushPromises()`.
  - `api.get` was called 4 times, and `.apps-row .todo-n` is `1`.
- **"says what is loading while the first read is out"**
  - `api.get` returns `new Promise(() => {})`.
  - The text contains "Loading the applications…" and "Loading the photos…".
  - There is no `.todo-n`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/views/AdminOverviewView.test.js`
Expected: FAIL, because the view does not exist.

- [ ] **Step 3: Add `PHOTO_TARGET` and write `AdminOverviewView.vue`**

- **`config/site.js`:** add `export const PHOTO_TARGET = { least: 20, most: 50 }`, with a comment: the owner's target for box photos, not a limit (photos plan).
- **State:** `apps` and `photos` are each `reactive({ count: null, failure: null })`.
- **Loading:**
  - `loadApps()` and `loadPhotos()` each clear `failure`, then set `count`.
  - On a failure they set `failure` and put `count` back to `null`.
  - `loadApps` also sets `auth.pendingApplications`.
  - `onActivated(() => { loadApps(); loadPhotos() })` runs, and nothing loads in `onMounted`.
  - A re-read keeps the old count on screen until the new one lands, so a return doesn't flash "Loading".
- **What each row shows:** `FailedState` (with `@retry` set to its own loader) when `failure` is set, `LoadingLine` (`what` "the applications" or "the photos") when `count` is `null`, and otherwise its content.
- **Markup:**
  - `.page-wide`, then `PageHeader` with title "Admin" and description "What needs you now."
  - Then `ul.todo`, holding `li.todo-row.apps-row` and `li.todo-row.photos-row`.
  - Each row: `span.todo-n`, a words block holding `strong.todo-what`, then its button.
- **The applications row:** "Review" is `RouterLink.btn-primary` to `/admin/applications`. With a count of 0 the row's content is `<p>Nothing needs you right now.</p>`.
- **The photos row:**
  - Under the words: `Aim: at least ${least}, up to ${most}`, or `Aim met: ${most} or more` at `most` or above.
  - Then `div.todo-bar[aria-hidden=true] > i`, with width `${Math.min(n / most, 1) * 100}%`.
  - "Add photos" is `RouterLink.btn-secondary` to `/admin/photos`.
- **Style:**
  - Each row is a card like `AdminView`'s `.app-card`: `--surface-card`, a `--rule` edge, `--radius-lg` and `--space-5` padding, laid out as a wrapping flex row.
  - Under 600px it runs edge to edge as `.app-card` does.
  - `.todo-n` is `--step-title` at weight 800.
  - The bar is 6px high on `--surface-panel`, `--radius-full`, with its fill in `--brand`.

- [ ] **Step 4: Run them and see them pass**

Run: `npx vitest run src/views/AdminOverviewView.test.js src/config/site.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```
git add medguard/src/views/AdminOverviewView.vue medguard/src/views/AdminOverviewView.test.js medguard/src/config/site.js
git commit -m "Add the admin Overview: what needs the administrator now"
```

### Task 3: The admin area: its routes, side panel and phone row

**Files:**
- Create: `medguard/src/views/AdminLayout.vue`, `medguard/src/views/AdminLayout.test.js`
- Modify: `medguard/src/router/index.js:110-123`
- Modify: `medguard/src/router/index.test.js:15-55`

**Interfaces:**
- Consumes:
  - `AdminOverviewView.vue` (Task 2), `AdminDomainsView.vue` (Task 1), `AdminView.vue` and `AdminPhotosView.vue`.
  - `authStore.pendingApplications`.
  - `DESKTOP`, `useMedia` and `useIsPhone` from `@/composables/useMedia`.
- Produces:
  - The route names `admin`, `admin-applications`, `admin-domains` and `admin-photos`.
  - The `localStorage` key `medguard.adminPanel`, which holds `'open'` or `'collapsed'`.

- [ ] **Step 1: Write the failing router tests**

In `router/index.test.js`, add `const resolved = (path) => router.resolve(path).meta` and `const ADMIN = ['/admin', '/admin/applications', '/admin/domains', '/admin/photos']`.

- Replace lines 21-22 with: for each of `ADMIN`, `resolved(p).back` equals `{ to: '/account', label: 'Account' }`.
- Replace lines 37-38 with: for each of `ADMIN`, `resolved(p).section` is `'/account'`.
- Add **"gives each admin page its own title"**: `ADMIN.map((p) => resolved(p).title)` equals `['Admin · MedGuard', 'Applications · MedGuard', 'Work-email domains · MedGuard', 'Box photos · MedGuard']`.
- Add **"finds an admin page at an address ending in a slash"**: `router.resolve('/admin/domains/').name` is `'admin-domains'`.
- In the administrator's block:
  - Loop `ADMIN` for the existing "send anyone else to Home".
  - Add **"send a signed-out visitor to sign in"**: with `isAuthenticated: false`, each of `ADMIN` ends on `/login`.

- [ ] **Step 2: Write the failing panel tests**

```js
const { auth, route } = vi.hoisted(() => ({ auth: { isAdmin: true, pendingApplications: 0 }, route: { name: 'admin' } }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('vue-router', () => ({ useRoute: () => route }))
const stubs = {
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  'router-view': true,
  'v-icon': true,
  'v-tooltip': { props: ['text', 'disabled'], template: '<span class="tip" :data-text="text" :data-off="String(disabled)" />' },
}
const at = (width) => { window.matchMedia = (q) => ({ matches: { desktop: q === '(min-width: 960px)', phone: q === '(max-width: 599.98px)' }[width] ?? false }) }
const KEY = 'medguard.adminPanel'
const panel = () => mount(AdminLayout, { global: { stubs } })
const links = (w) => w.findAll('nav[aria-label="Admin"] a')
const toggle = (w) => w.find('button.admin-toggle')
const NAMES = ['Overview', 'Applications', 'Email domains', 'Box photos']
// beforeEach: localStorage.clear(); at('desktop'); route.name = 'admin'; auth.pendingApplications = 0
// afterEach: delete window.matchMedia; vi.restoreAllMocks()
```

The test names and their assertions:

- **"lists the four admin pages, in order, each named"**
  - The hrefs are `['/admin', '/admin/applications', '/admin/domains', '/admin/photos']`.
  - Link `i` text contains `NAMES[i]`.
- **"marks the page you are on, and Overview only on the Overview"**
  - With `route.name = 'admin-domains'`, the `aria-current` values are `[undefined, undefined, 'page', undefined]`, and there is exactly one `.is-here`.
  - With `route.name = 'admin'`, only the first link is current.
- **"shows the waiting count on Applications only above 0"**
  - With `pendingApplications = 3`, the Applications link's `.nav-count` is `3`, its text contains "3 waiting", and there is no other `.nav-count`.
  - With `0`, there is no `.nav-count`.
- **"starts open on a desktop and collapsed on a tablet when nothing is stored"**
  - Desktop: `aria-expanded` is `'true'`, the toggle text is "Collapse", and the nav has no `.is-rail`.
  - `at('tablet')`: `aria-expanded` is `'false'`, `aria-label` is "Open the admin menu", and the nav has `.is-rail`.
- **"collapses and opens on the toggle, remembering each"**
  - Click: `aria-expanded` is `'false'` and `localStorage.getItem(KEY)` is `'collapsed'`.
  - Remount: still `'false'`. Click: `'true'`, with `'open'` stored.
  - `at('tablet')` and remount: `'true'`, since a stored choice beats the width.
- **"points the toggle at the panel it controls"**
  - The toggle's `aria-controls` equals the nav's `id`.
- **"keeps every name when collapsed: on the link and in a tooltip"**
  - Collapsed: each link's text still contains its name, and every `.admin-label` has `d-sr-only`.
  - Each link's `.tip` has `data-text` equal to its name and `data-off` equal to `'false'`.
  - Open: every link's `.tip` has `data-off` equal to `'true'`.
- **Review focus: "works when the browser refuses storage"**
  - `vi.spyOn(Storage.prototype, 'getItem')` and `'setItem'` both throw.
  - Desktop: `aria-expanded` is `'true'`. A click makes it `'false'` without throwing.
- **Review focus: "ignores a stored value it does not know"**
  - Store `'sideways'`. Desktop gives `'true'`, and `at('tablet')` gives `'false'`.
- **Review focus: "on a phone shows every name in one row, with no toggle, whatever was stored"**
  - Store `'collapsed'`, then `at('phone')`.
  - There is no `button.admin-toggle` and no `.is-rail`.
  - No `.admin-label` has `d-sr-only`, and every link's `.tip` has `data-off` equal to `'true'`.

- [ ] **Step 3: Run both and see them fail**

Run: `npx vitest run src/router/index.test.js src/views/AdminLayout.test.js`
Expected: FAIL. The layout doesn't exist, the routes are flat, and `/admin/applications` resolves to Not found.

- [ ] **Step 4: Nest the routes**

Replace `router/index.js:110-123` with the following. Shared `meta` sits on the parent: Vue Router merges a parent's `meta` into each child's, so the guard, `NavBar` and `TabBar` read it as before.

```js
// The administrator's area (docs/audit/2026-11-06-admin-area-spec.md): a side panel and four pages,
// in no menu but the account menu's Admin link. The API refuses its routes to everyone else, so
// this guard is a courtesy. On a phone every page goes back to Account.
{
  path: '/admin',
  component: () => import('../views/AdminLayout.vue'),
  meta: { requiresAuth: true, requiresAdmin: true, section: '/account', back: { to: '/account', label: 'Account' } },
  children: [
    { path: '', name: 'admin', component: () => import('../views/AdminOverviewView.vue'), meta: { title: `Admin · ${site.name}` } },
    { path: 'applications', name: 'admin-applications', component: () => import('../views/AdminView.vue'), meta: { title: `Applications · ${site.name}` } },
    { path: 'domains', name: 'admin-domains', component: () => import('../views/AdminDomainsView.vue'), meta: { title: `Work-email domains · ${site.name}` } },
    { path: 'photos', name: 'admin-photos', component: () => import('../views/AdminPhotosView.vue'), meta: { title: `Box photos · ${site.name}` } },
  ],
},
```

- [ ] **Step 5: Write `AdminLayout.vue`**

The test hooks are the class names and attributes below. The rest is the builder's.

```html
<div class="admin-area">                       <!-- one root: App.vue wraps route components in <transition> -->
  <nav id="admin-panel" class="admin-nav" :class="{ 'is-rail': rail }" aria-label="Admin">
    <p v-if="!rail && !isPhone" class="admin-head">Admin</p>
    <ul class="admin-pages">
      <li v-for="p in PAGES" :key="p.name">
        <RouterLink :to="p.to" class="admin-link" :class="{ 'is-here': here(p) }" :aria-current="here(p) ? 'page' : undefined">
          <v-icon :icon="p.icon" :size="rail ? 24 : 20" class="admin-icon" aria-hidden="true" />
          <span class="admin-label" :class="{ 'd-sr-only': rail }">{{ p.label }}</span>
          <!-- on Applications only, when waiting > 0: .nav-count (aria-hidden) + <span class="d-sr-only">{{ waiting }} waiting</span>, as TabBar -->
          <v-tooltip activator="parent" :text="p.label" location="end" :open-delay="200" :disabled="!rail" />
        </RouterLink>
      </li>
    </ul>
    <!-- v-if="!isPhone"; :aria-expanded="String(!collapsed)" aria-controls="admin-panel";
         collapsed: aria-label "Open the admin menu", mdiChevronDoubleRight, tooltip of the same words;
         open: mdiChevronDoubleLeft + "Collapse", tooltip disabled -->
    <button class="admin-toggle" ...>…</button>
  </nav>
  <div class="admin-page">
    <router-view v-slot="{ Component }"><keep-alive><component :is="Component" /></keep-alive></router-view>
  </div>
</div>
```

**Script:**
- `PAGES` is `[{ name, to, label, icon }]`:
  - `admin` → `/admin`, Overview, `mdiViewDashboardOutline`
  - `admin-applications` → `/admin/applications`, Applications, `mdiAccountCheckOutline`
  - `admin-domains` → `/admin/domains`, Email domains, `mdiDomain`
  - `admin-photos` → `/admin/photos`, Box photos, `mdiImageOutline`
- `here(p)` is `route.name === p.name`.
- `choice` is a ref read once from `localStorage.getItem('medguard.adminPanel')` inside `try/catch`, giving `null` when it throws.
- `collapsed` is `choice === 'collapsed'` when `choice` is `'open'` or `'collapsed'`, and otherwise `!isDesktop`.
- `rail` is `!isPhone && collapsed`.
- `toggle()` flips `choice`, then writes it inside `try/catch`. The choice lasts the visit if the write throws.
- `waiting` is `auth.pendingApplications > 0 ? auth.pendingApplications : 0`.

**The tooltip:** Vuetify opens a tooltip on focus whenever it opens on hover (`openOnFocus` follows `openOnHover`, `vuetify/lib/components/VOverlay/useActivator.js:36`). So the keyboard gets the name too, as `IconButton`'s does. There is no expand-on-hover and no width animation. This is my call: the spec allows no animation, and none means no reduced-motion case.

**CSS, from 600px:**
- `.admin-area` is a grid, `auto minmax(0, 1fr)`, with `align-items: start`.
- `.admin-nav`:
  - `position: sticky; top: var(--v-layout-top)`, which is the navbar's 84px or 72px.
  - `height: calc(100dvh - var(--v-layout-top))`, a flex column with `overflow-y: auto`.
  - `width: 200px`, on `--surface-card` with a `--rule` right edge.
  - The toggle sits at the foot with `margin-top: auto`.
- `.is-rail` makes it `width: 72px`, centred, with each `.admin-link` at `48px` by `44px` and no padding. Its `.nav-count` is absolute on the icon's corner (`top`/`right: var(--space-1)`).
- `.admin-link` is a flex row with `gap: var(--space-3)`, `min-height: var(--control-height)`, `padding: 0 var(--space-3)`, a 1px transparent border, `--radius`, `--step-small` and `--ink`.
- `.is-here` uses `--mark-soft` with `border-color: var(--mark)`, weight unchanged.
- Hover, gated: `--mark-hover`, and `--mark-tint` on `.is-here`. `.admin-toggle:hover` is in the same block.
- `.admin-head` is `--step-small`, weight 700, `--ink-muted`.
- `.nav-count` is copied from `NavBar.vue:95`.

**CSS, under 600px:**
- `.admin-area` is `display: block`.
- `.admin-nav` becomes the sticky row the site's letters and sections lines use (`medguard.css:558-563`): `top: var(--v-layout-top)`, `z-index: 2`, `width`/`height: auto`, `--surface-page` with a `--rule` bottom edge, and `padding: var(--space-1) var(--space-2)`.
- `.admin-pages` is a no-wrap flex row with `overflow-x: auto` and no scrollbar.
- Links are `flex: none; white-space: nowrap`, and `.admin-icon` is `display: none`.

- [ ] **Step 6: Run both and see them pass, then the whole suite**

Run: `npx vitest run src/router/index.test.js src/views/AdminLayout.test.js`
Expected: PASS.

Run: `$env:VITE_FIREBASE_API_KEY=''; npx vitest run`
Expected: PASS. Look at `style-rules.test.js` in particular: every size, space, radius and hover is in this file.

- [ ] **Step 7: Commit**

```
git add medguard/src/views/AdminLayout.vue medguard/src/views/AdminLayout.test.js medguard/src/router/index.js medguard/src/router/index.test.js
git commit -m "Put the admin pages in an area of their own, with a side panel"
```

### Task 4: Prove it in a browser, and write it down

**Files:**
- Modify: `medguard/CLAUDE.md` (line 21, and a new paragraph after it)
- Modify: `docs/audit/report-notes.md` (one paragraph, under the latest section)

No model call is made anywhere in this task.

- [ ] **Step 1: Run lint and build**

Run: `npm run lint`, then `npm run build`.
Expected: both clean.

- [ ] **Step 2: Start the local stack as an administrator**

Do this as in the photos plan's Task 6 (`docs/audit/2026-11-05-medicine-photos-plan.md:347-351`).

- Read the demo account's `firebase_uid` from local `medguard.app_users`, in the `medguard` database only.
- In the shell only, never in `.env`, set `ADMIN_UIDS` to it and `PHOTOS_BUCKET=medguard-501507.firebasestorage.app`.
- Start the API (`medguard-api`, `npm start`) and Vite (`npm run dev`) in the background.
- Sign in with the short-lived script from the memory `demo-account-testing`, so the password never reaches a tool call. Never snapshot a filled password field.

- [ ] **Step 3: Check 1440px**

1. `/admin` shows the panel open, with Overview marked and both rows.
2. Each item opens its page.
3. On Box photos, pick a brand. Go to Applications and back: the brand is still picked.
4. Collapse the panel and reload: it stays collapsed.
5. Hover an icon, then Tab through the panel: each icon's name shows, and the focus ring is visible.
6. The console has no errors.

- [ ] **Step 4: Check 768px**

1. Clear `medguard.adminPanel` and reload: the panel starts collapsed at 72px.
2. The page beside it has no sideways scroll: `document.documentElement.scrollWidth <= innerWidth`.

- [ ] **Step 5: Check 390px and 320px**

1. There is no panel. One row shows the four names, Applications with its count.
2. The row stays under the top bar while the page scrolls.
3. The top bar's back link reads "Account", and the tab bar keeps Account marked.
4. There is no sideways page scroll.

- [ ] **Step 6: Check that nothing else moved, and stop the servers**

1. `git diff develop --name-only` lists only this plan's files: no `NavBar.vue`, `TabBar.vue`, `App.vue` or `medguard.css`.
2. Home, `/medicines` and a Brand page at 1440px look as before.
3. Save one screenshot per width in the scratchpad and name each one to the owner by its full path.
4. Stop both servers.

- [ ] **Step 7: Update the website's `CLAUDE.md`**

In `medguard/CLAUDE.md:21`, "linked from `/admin`" becomes "in the admin area". After that paragraph, add a short one with these facts:

- `/admin` is a parent route. `views/AdminLayout.vue` holds the side panel and a kept-alive nested `router-view`.
- The panel is a `nav aria-label="Admin"` with four items, the waiting count on Applications. It is 200px open and a 72px icon rail collapsed, with tooltips on hover and focus.
- The choice is kept in `localStorage` under `medguard.adminPanel`. With nothing stored, it is open from 960px and collapsed below that.
- Under 600px the panel is one sticky row of names.
- The Overview (`AdminOverviewView`) shows the applications waiting with no age, because `created_at` survives a re-application. It also shows the box photos against `PHOTO_TARGET`. Each row loads and fails on its own, and both are read again in `onActivated`.
- The pages: `/admin/applications` is `AdminView`, `/admin/domains` is `AdminDomainsView` and `/admin/photos` is `AdminPhotosView`. Each goes back to Account on a phone.
- The account menu's Admin link and Account's Admin row are the only ways in.

Then check `(Get-Content medguard/CLAUDE.md -Raw).Length` is under 40000.

- [ ] **Step 8: Add the reasoning to `report-notes.md`**

Write one paragraph, "**The admin area: an icon rail against the advice.**", covering:

- NN/g's advice to keep labels visible, and that collapsing to icons "is not a recommended strategy" on a site used now and then.
- The owner's choice of a 72px rail after seeing 56, 64, 72 and 80px.
- What makes it safe: it opens with labels on a desktop, keeps tooltips on hover and on focus, and keeps each name as the link's accessible name.
- Why the Overview gives no age: the data holds only a person's first application date.

Cite the sources as the spec's Research section does.

- [ ] **Step 9: Commit**

```
git add medguard/CLAUDE.md docs/audit/report-notes.md
git commit -m "Record the admin area in the website notes and the report notes"
```

### Task 5: Release (each step waits for the owner's word)

- [ ] **Step 1:** Tell the owner the branch is ready, with the screenshots, and wait for their word to push.
- [ ] **Step 2:** Run `$env:VITE_FIREBASE_API_KEY=''; npm run test`, then `npm run lint` and `npm run build`. Expected: all clean.
- [ ] **Step 3:** Push `feature/admin-area` and open a PR into `develop`, with no attribution line. The owner merges. Delete the branch.
- [ ] **Step 4:** On the owner's word, open the release PR from `develop` to `main`. The owner merges.
- [ ] **Step 5:** From `main`, in `medguard/`, run `npm run build`, then `firebase deploy --only hosting --project medguard-501507 --non-interactive`. Allow a moment before reading the live bundle: on 2026-11-05 a check straight after the deploy still saw the old page.
- [ ] **Step 6:** Check live. A signed-out visit to `/admin/domains` lands on `/login`, and Home looks as before. The demo account isn't an admin on live, so the owner opens `/admin` themselves.
- [ ] **Step 7:** Add one line under Releases in `docs/audit/deployments.md`, in the earlier lines' style: website only, with the `main` commit, the PR and the bundle name. Add it on a docs PR from `develop`, together with the medicine photos' line if that one is still owed. Then update the memory `admin-area-plan`.
