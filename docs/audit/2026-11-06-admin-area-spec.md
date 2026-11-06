# Admin area: a side panel and an Overview (spec, 2026-11-06)

Agreed with the owner in a mockup session on 2026-11-06. The mockups are in `.superpowers/brainstorm/` (gitignored); the one that shows the whole design is `admin-full-picture.html`.

## Why

The administrator (today only the owner) signs in for two reasons: to decide professional applications, and, until the target is met, to add box photos. Both sit behind the account menu, then Admin, then a link on that page for Box photos. The owner wants the admin side of the site to feel like its own area, with its pages found inside it rather than in the site's menus, and a page that says at a glance what needs doing.

## Goals

- Every admin page is one click from every other, from inside the admin area.
- Opening the admin area shows what needs the administrator, and the button to deal with each thing.
- The side panel can shrink to a strip of icons, and stays the way the administrator left it.
- Phase 2 (photos people send, waiting for review) can be added as one more page and one more Overview row without changing the shape.

## Non-goals

- Phase 2 itself. Its page and its Overview row arrive with Phase 2 (`docs/audit/2026-11-05-medicine-photos-plan.md`, Tasks 8 to 11).
- Changing the work-email domains from the website: they stay read-only and command-line changed.
- Charts, user counts, sign-up numbers, an activity feed or any other figures to watch.
- Any API, database or MCP change. The data the Overview needs is already served.
- More than one administrator, or admin roles.

## Anti-goals: a failure even if it works

- **Any page outside the admin area moves.** The site's navbar, `TabBar`, `menuFor` and `tabsFor` stay as they are, and so does every other page at every width.
- **Admin pages show up in the site's menus.** The account menu's one Admin link (and Account's Admin row on a phone) stays the only way in.
- **An icon is the only cue.** A collapsed icon always has its name for a pointer (tooltip), for the keyboard (tooltip on focus) and for a screen reader (its accessible name).
- **The Overview shows 0 for a list it could not read.** A failed load is a failure, never an empty list, as on every page.
- **The Overview turns into a page of numbers.** It lists what needs doing, each with its button, and nothing else.

## Decided by the owner (2026-11-06)

- The site's navbar stays as it is. The side panel appears only on admin pages, and the admin pages are reached only from inside the admin area.
- The panel collapses to icons only, with no labels under them, at **72px** wide. The owner looked at 56px ("too thin… kind of looks weird"), 64px, 72px and 80px, and at icons with small labels underneath.
- The admin area opens on an **Overview** that is a short to-do list, not a page of figures. The owner chose this over opening straight on Applications with the counts as badges: "only the application and photos are urgent for an admin since that's the main reason to login".
- The Overview's applications row gives the count with no age, since the data holds only a person's first application date ("do B", after the builder check).
- With no choice stored, the panel starts open on a tablet too ("Let's do open on tablet", after the final review).
- The rest, as played back and confirmed ("nothing's missing"): the panel starts open with icons and labels; it remembers open or collapsed; on a phone the admin pages become a row of tabs at the top; the Overview says "Nothing needs you right now." when nothing waits.

## The design

### Pages and addresses

| Page | Address | What it holds |
|---|---|---|
| Overview | `/admin` | The to-do list (below). The account menu's Admin link and Account's Admin row already point here. |
| Applications | `/admin/applications` | Today's `AdminView`: Waiting, Approved, Not approved, with its header and description. Its Box photos link goes; the panel replaces it. |
| Email domains | `/admin/domains` | Today's "Work-email domains" section, moved to a page of its own, read-only, with its note that they are changed from the command line. |
| Box photos | `/admin/photos` | `AdminPhotosView`, unchanged apart from where its back link points. |

Every one of them keeps `requiresAuth` and `requiresAdmin`, `section: '/account'` (so a phone's Account tab stays marked; the desktop's account menu button is marked on no page today, and stays that way) and its own browser title. The API's 403 remains the control; the guard stays a courtesy.

### The side panel (600px and up)

- On the left, under the site's navbar, beside the page. It stays in view while the page scrolls, sticking below the navbar (84px high on a desktop, 72px on a tablet).
- A `<nav aria-label="Admin">`, headed "Admin" in the site's ordinary type (no capitals: `style-rules.test.js`).
- Its items, in this order, each an `@mdi/js` icon and one or two words:
  - Overview, `mdiViewDashboardOutline`
  - Applications, `mdiAccountCheckOutline`, with the waiting count from `authStore.pendingApplications` in the same pink count as the account menu's (`.nav-count`), shown only when above 0
  - Email domains, `mdiDomain`
  - Box photos, `mdiImageOutline`
- The page you are on looks as the site menu's page does: `--mark-soft` fill, `--mark` edge, the weight unchanged, and `aria-current="page"`. Overview is current on `/admin` alone, never on the pages under it. Hovering is `--mark-hover`, only under `(hover: hover) and (pointer: fine)`.
- **Open:** icons with their words, roughly 200px wide (the builder's call within that).
- **Collapsed:** 72px wide; each item a 48 × 44px button around a 24px icon; the count sits on the icon's corner. The name shows in a tooltip on hover and on keyboard focus, as `IconButton`'s does, and is the link's accessible name.
- **The toggle** sits at the foot of the panel: a real `<button>` with `aria-expanded` and `aria-controls` pointing at the panel. Open, it reads "Collapse" beside its icon; collapsed, it is an icon alone, labelled "Open the admin menu", with the same tooltip. No `→` character (`style-rules.test.js`); a chevron icon is fine.
- **It opens and closes only on the toggle.** No expand-on-hover: words revealed only by hovering are what the research warns against (Research, below), and a panel that grows under a passing pointer covers the page.
- **Remembered:** the choice is kept in `localStorage`, read and written inside `try/catch`, so a browser that refuses storage still gets a working panel. With no choice stored, the panel starts open, a tablet's included (owner, 2026-11-06, after the final review).
- If it animates at all, it uses the one curve and a duration from `:root` (`--ease-out`, `--dur-*`), and it does not animate under reduced motion.

### The Overview

- `PageHeader` titled "Admin", with the description "What needs you now."
- Then a short list, one row per thing to do, each row with its number, its words and one button:
  1. **Applications waiting.** The count alone, with no age: `created_at` is the date of a person's first application and a re-application keeps it, so an age would call someone who applied again today weeks old (owner, 2026-11-06, after the builder check: drop the age rather than change the API). Its button, Review, is the page's one `.btn-primary` and goes to `/admin/applications`.
  2. **Box photos.** "12 boxes with a photo", the target beneath ("Aim: at least 20, up to 50"), and a thin bar in `--brand` showing progress to 50, with the number always in words beside it so the bar never says it alone. Its button, Add photos, is `.btn-secondary` and goes to `/admin/photos`. At 50 or more it says the target is met. The target is the owner's, and is not a limit (photos plan: "20 to 50 is a target for the photos, not a limit in the code"); keep its two numbers in `config/site.js`.
- When no application waits, the applications row is replaced by "Nothing needs you right now." The photo row stays.
- **Data:** `GET /api/admin/applications` (its `pending` list) and `GET /api/admin/photos` (its length), both already served. Loading the Overview also sets `authStore.pendingApplications`, as `AdminView` does now, so the counts in the menus agree with the page.
- **States:** `LoadingLine` while loading; each row's own `FailedState` with Try again when its list could not be read, so a failed photo list leaves the applications row working, and never a 0 in its place.
- **Coming back:** `App.vue` keeps pages alive, so the Overview reads both lists again each time it is shown (`onActivated`), and its counts agree after a decision on Applications. Box photos stays kept alive, so a brand found or a photo not yet saved survives a trip to another admin page.

### On a phone (under 600px)

- No side panel. At the top of every admin page, one row of the four page names, scrolling sideways if it has to and staying in view, built the way the site's other one-line rows are (the letters and sections lines), the current page marked in the same way and Applications with its count.
- `TabBar` is unchanged and keeps Account marked. The top bar's back link (`meta.back`) on every admin page goes to Account, since the row already moves between admin pages.

## Rules it keeps

Every rule in `medguard/CLAUDE.md` applies. The ones this touches most:

- Sizes from the six `--step-*` steps, spacing from `--space-*`, corners from the radius tokens, controls at `--control-height`.
- The pink marks where you are and what is selected; nothing here is a finding, so no `--sev-*` colour appears.
- No capitalised label, no `→` on a control, no phrases strung on middle dots.
- Layouts are proved in a browser at 320, 390, 768 and 1440px, since tests load no CSS.

## Tests and proof

- **The panel:** it lists the four pages and marks the current one with `aria-current="page"`; the count shows only above 0; the toggle flips `aria-expanded` and stores the choice; a stored choice is read back; storage that throws leaves a working, open panel; collapsed links keep their names.
- **The Overview:** the waiting count from a fixture, with no age shown; "Nothing needs you right now." with nothing pending; a failed request shows `FailedState`, not a 0; each button goes where it says; the photo row with 0, 12 and 50 photos.
- **The pages:** `AdminView.test.js` follows Applications; its domains test moves to the Email domains page; the "links to the box photos" test goes, since the panel holds that link.
- **The router:** each admin address needs a signed-in administrator.
- **In a browser** (local stack, an account in `ADMIN_UIDS`): 320, 390, 768 and 1440px, the panel open and collapsed, a reload keeping the choice, a Tab-key pass through the panel and its tooltips, and Home, Medicines and a Brand page at 1440px looking exactly as before.

## Release

- Website only: no API, database, MCP or agent change. Before pushing, run the website's tests with `VITE_FIREBASE_API_KEY=` set empty.
- Update `medguard/CLAUDE.md`: the routes and menu paragraph, and the Box photos paragraph, which says `/admin/photos` is "linked from `/admin`".
- Record the release under Releases in `docs/audit/deployments.md`.
- Add the reasoning (an icon-only rail chosen against NN/g's advice to keep labels, made safe by opening with labels and by tooltips) to `docs/audit/report-notes.md`, for the report.

## Calls made in writing this (the owner may overrule)

1. Applications and Email domains become two pages. Today they share one, and the mockups showed them apart.
2. Phase 2's page and Overview row are not shown, greyed or otherwise, until Phase 2 builds them. The mockups showed a greyed row only to show where it would go.
3. With no stored choice, the panel started open from 960px and collapsed from 600 to 959px. Overruled by the owner after the final review ("Let's do open on tablet"): it starts open at every width from 600px, since a tap on an icon alone may leave its name showing on a touch tablet. A page's own layout now reads its column's width, so the Applications table stacks beside the open panel.
4. No expand-on-hover; the toggle alone opens and closes it.
5. On a phone, every admin page's back link goes to Account.
6. The Overview's title is "Admin" and its description "What needs you now."
7. Each Overview row loads and fails on its own; the Overview re-reads on return; Box photos stays kept alive (from the builder check).

## Left to the builder

- How the area is built: a parent route with a layout component holding the panel and a `<router-view>` is the simplest fit for this hand-built design; Vuetify's `v-navigation-drawer` (`rail`, `rail-width`) is the other way, but it must sit directly under `v-app` and shifts `v-main` for every page, so it needs care to leave other pages alone.
- The open width, the toggle's icon and words, the tooltip's placement, and the exact copy of the Overview rows within the meaning above.
- The `localStorage` key's name.

## Research

The sidebar research behind this, 2026-11-06:

- Left-side navigation suits a menu that will grow; keep it visible, and don't hide it behind icons on a site used now and then, where collapsing to icons "is not a recommended strategy". [NN/g, Left-Side Vertical Navigation](https://www.nngroup.com/articles/vertical-nav/)
- "Icon labels should be visible at all times"; labels revealed only on hover cost a move and fail on touch. [NN/g, Icon Usability](https://www.nngroup.com/articles/icon-usability/) This is why the panel opens with its words, and why collapsed icons keep a tooltip on focus as well as hover.
- Material 3 replaces the navigation drawer with a rail that collapses and expands, 3 to 7 items collapsed. [Material Components, NavigationRail](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/components/NavigationRail.md)
- GitLab keeps the user's choice in a cookie and hides the sidebar by default below 1200px. [GitLab Pajamas, Navigation sidebar](https://design.gitlab.com/usability/navigation-sidebar)
- On phones, show the links when there are only 4 or 5 choices. [NN/g, Beyond the Hamburger: mobile](https://www.nngroup.com/articles/find-navigation-mobile-even-hamburger/)
- A navigation landmark with a name, `aria-current="page"`, and a real button with `aria-expanded` for the toggle. [W3C APG, Disclosure navigation](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/examples/disclosure-navigation/)
- An admin overview for someone who signs in to act leads with what needs doing, each with its action, and leaves out figures to watch (common practice; vendor writing and Stephen Few at second hand). [Basedash](https://www.basedash.com/blog/operational-dashboards-vs-analytical-dashboards-how-to-design-each), [Esri, after Few](https://enterprise.arcgis.com/en/portal/10.6/use/author-effective-dashboards.htm)
