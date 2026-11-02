# UI redesign: one system, designed states (spec, 2026-11-02)

Status: written 2026-11-02 for the owner's approval. Nothing is built until it is approved.

Research: `2026-11-01-ui-audit.md` (the measurements). Reference board with sketches:
https://claude.ai/artifact/H1X4rKkeRkp65MgGLj95Bh (private to the owner).

## Why

Owner, 2026-11-01: "all the pages look ai generated or somewhat like a framework." The audit found
why: a capitalised label above every title, strings of phrases joined by middle dots, arrows on
buttons, monospace on things that are not code, a home page built as the usual hero plus three
feature columns, three unrelated title sizes and 41 font sizes, and Vuetify's stock search boxes,
menus and buttons unchanged. Owner, 2026-11-02: empty, loading and error states must be designed
too, and all of it is needed for the pharmacists' demo on **14 November 2026**.

## Goals

1. Every page reads as designed by a person for MedGuard: no template furniture, no stock framework
   look.
2. One system held on every page: one title size, six text sizes, two content widths by rule, one
   accent with one job, one way to show each state.
3. Every state designed: loading, empty, not in the reference data, more than one match, failed,
   rate-limited, offline, page not found, done.
4. The rules enforced by tests where they can be, as colour contrast already is. The spacing scale
   has no test today (one was assumed); it gets one here.

## Non-goals

- A dark theme (the site has none; not asked).
- Changing what any page shows. This is presentation; the API, the database and the data are
  untouched. The release is the website only.
- Replacing Vuetify. It stays underneath; its components are restyled to the system.
- New motion beyond Home's one moment.
- The BSc report's screenshots and figures (`docs/report/`, its own repository): out of scope;
  noted for the owner.

## Anti-goals: a failure even if it works

- **The three negatives become alike.** "No known interaction" (a finding), "not in the reference
  data" (nothing looked up) and a failed request must stay unmistakable in colour, wording and form.
  Not checkable keeps its hatching.
- **The accent touches a finding**, or a severity colour appears anywhere but a finding.
- **Information disappears.** Everything a page shows now stays reachable from it.
- **Accessibility drops**: text below WCAG AA, a control below 3:1 against its surroundings, a
  target under 24 px, a focus state that is not visible, motion that ignores reduced motion.
- Any rule in CLAUDE.md bends: public pages show identity only; never "discontinued" or "removed";
  never "registered" for the US; the spacing scale.

## Decided by the owner

- **References per page**, the best idea from a different site for each, not one site copied
  ("Looks good I agree"). GOV.UK gives Home its structure (search first), not its plain look.
- **Accent: highlighter pink**, with one job: marking what the reader is looking for. Never on a
  finding.
- **One type family**: Atkinson Hyperlegible Next for everything, titles included, and Atkinson
  Hyperlegible Mono for codes. Fraunces and JetBrains Mono are retired. This reverses the display
  half of the 2026-10-10 brand decision (the mark and the blue-violet stay).
- **States designed** as on the reference board, all of it before the demo.

## The system

### Colour

The existing tokens stay (`medguard.css`, mirrored in `plugins/vuetify.js`). Added:

| Token | Value | Use |
|---|---|---|
| `--mark` | #FF4FA3 | The page's one primary action, as a fill with ink text (5.4:1) and a 2px ink border (its edge against the page is 2.9:1 on its own) |
| `--mark-tint` | #FFC2DF | The highlighter swash behind ink text only (11.0:1); never behind muted text (4.0:1) |

The highlighter marks: a search match (the part of a result that matched what was typed), the names
MedGuard recognised in a pasted prescription, the current page in the menu, Home's prescription, and
the shared ingredient on Compare. Keyboard focus stays `--focus` (blue-violet), so the accent keeps
one job. `tokens.test.js` adds the two pairs above.

### Type

Loaded from Google Fonts in `index.html`, replacing the Fraunces and JetBrains Mono links:
Atkinson Hyperlegible Next 400, 500, 700, 800; Atkinson Hyperlegible Mono 400, 500.
`--font-display` is removed; `--font-mono` becomes Atkinson Hyperlegible Mono.

Six sizes; every `font-size` in the site uses one of them:

| Token | Size | Weight, line height | Use |
|---|---|---|---|
| `--step-title` | clamp(1.6rem, 3.2vw, 1.9rem) | 800, 1.15, -0.015em | Every page's one title, every page alike |
| `--step-section` | 1.35rem | 700, 1.25 | Section headings |
| `--step-body` | 1.0625rem | 400, 1.55 | Running text |
| `--step-small` | 0.9375rem | 400, 1.5 | Rows, lists, secondary text |
| `--step-caption` | 0.8125rem | 400–700, 1.45 | Captions, counts, dates |
| `--step-code` | 0.9375rem | Mono 400/500 | Codes people copy only |

The current `--step-display`, `--step-lead`, `--step-heading` and `--step-mono` go.

### Rules on every page

- No capitalised label above a title or a section. A page states what it is in its title.
- No middle dots joining phrases. A list uses commas or "and", a set of facts uses label and value
  rows, and a sequence of facts uses separate lines.
- No arrows on buttons or links. A control's words say what it does.
- Monospace only for codes people copy: ATC codes, Philippine registration numbers, Singapore licence
  numbers, RxNorm ids, DailyMed set ids.
- One phrase never coloured inside a sentence.
- Left-aligned everywhere; no centred blocks.
- Square corners, as now; the two round marks (lettered dots) go with the slots they belong to.

### Layout

- **Two widths, by rule.** Wide (the current wide container) for pages with more than one column or
  a long list: Home, Check, Medicines, a medicine, a brand, Formulary, Compare, Admin. Narrow (the
  current narrow container) for single-column pages: Ask, My list, Account, About, Contact, Privacy,
  Terms, Sign in, Create an account, Page not found.
- **One page header** (replacing `EditorialHeader`): an optional breadcrumb row whose height is
  reserved on every page, so every title sits the same distance below the menu; the title; an
  optional one-sentence description in `--step-body`, `--ink-muted`; then the safety note (as now,
  `.page-note`). No rule beneath, no italic.
- **The menu** marks the current page with the highlighter swash instead of an underline.
- **The footer** keeps its content; its column headings become plain bold text in sentence case, and
  "© 2026 · MedGuard · All rights reserved" becomes "© 2026 MedGuard".

### Framework parts, restyled

Vuetify stays; its look goes. Shared styles in `medguard.css` and the Vuetify defaults in
`plugins/vuetify.js`:

- `v-text-field`, `v-textarea`: a 2px ink border, square, label above the box in `--step-small`
  weight 700, no floating label, no underline variant.
- `v-btn`: three kinds only. Primary, the page's one action: `--mark` fill, ink text, 2px ink
  border. Secondary: ink outline. Quiet: underlined text. No elevation, no ripple, no uppercase.
  Destructive keeps `.btn-danger`.
- `v-menu`, `v-list`, `v-navigation-drawer`, `v-dialog`: square, ruled, no shadow beyond
  `--shadow-soft`, headings in sentence case.
- `v-alert` is replaced by the state strips below; `v-progress-circular` goes.

### Motion

One orchestrated moment: on Home, the highlighter sweeps across each name on the sample
prescription, once per visit, about 1.5 s in all. It replaces the mark's flourish. Motion that
answers an action stays (a fold opening, a dimmed result). Reduced motion shows the names already
marked.

## States

One shared component or class per state, used by every page; each says what happened and what to do
next, with the action there.

| State | When | Form | Words (example) |
|---|---|---|---|
| Loading | A lookup is under way | A `role="status"` line naming what loads; the page keeps its shape; a refreshed result stays, dimmed (Check's and the Formulary's pattern) | "Loading Paracetamol…" |
| Empty | Nothing to show yet | A sentence that invites the action, with its control beside it. No illustration, and no auto-focus: focusing a search field opens its whole list over the page, and on a phone the keyboard | "Add two or more medicines and MedGuard checks every pair." |
| Not in the reference data | A name MedGuard does not hold, or holds back | `.warn-strip` (amber), as now | "Solmux is registered in the Philippines, but DDInter has no data for its ingredient, carbocisteine, so nothing was checked for it." |
| More than one match | An ambiguous brand | `.warn-strip` with the choices inside, as buttons | "Voltaren is more than one product. Pick the one you mean:" |
| Failed | The API did not answer, or answered 5xx | `.error-strip` (red) with a Try again button that repeats the request, on every page; says what was kept | "MedGuard could not reach its data, so nothing was checked. Your medicines are still here." |
| Too many lookups | The API answered 429 | `.error-strip` with Try again; says it is a limit | "Too many lookups from this network in the last minute. Wait a moment, then try again." |
| Offline | The browser goes offline | One line under the menu on every page, gone when the connection returns (`online`/`offline` events) | "You're offline. MedGuard needs a connection to look medicines up." |
| Page not found | An unknown address | A page of its own (replacing the redirect to Home), with the search | "There is no page at /medicnes." |
| Done | An action succeeded | Said once beside what changed, `role="status"`, in the button's words; no pop-up | "Added Biogesic to My list." |

Kept as they are, because they are already distinct and tied to findings: Check's not-checkable
pairs (hatched), Ask's unverified answer (`.warn-strip`), the sign-in errors.

`util/api.js` gives a rejected request a `kind` (`failed`, `rate-limited`, `offline`, or the HTTP
status for 4xx), so every page words the state the same way from one place.

## Pages

The reference board shows each. In every case the content is today's.

- **Home.** Wide, left-aligned, two columns at desktop (one on a phone). Left: the title, the search
  (`MedicineFinder`), the tier's action as the primary button, and two plain routes by audience
  (Check for professionals, Compare for everyone), then the one line on sources. Right: a sample
  prescription whose medicine names the highlighter marks. **Home is public, so the sample shows
  recognition only**: its caption says which names MedGuard recognised ("3 medicines recognised.
  MedGuard did not recognise the vitamin line.", checked against the data), never a severity, a count of findings or any
  interaction. Checking them is Check's job. The title must hold for both audiences (a member of
  the public cannot check). The hero, the ornamental rule, "Premise" and the three feature columns
  go.
- **Check.** The medicines as a plain list with Remove on each and one "Add a medicine" field beneath
  (the lettered A/B slot cards go); the Paste tab's read-back marks recognised names with the
  highlighter (it is amber today for an ambiguous name; that stays amber). Findings as compact rows
  that line up, worst first, the boxes behind each pair beneath it; the forms, labels and counts
  unchanged.
- **Ask.** One column: the question box, the primary button "Ask", the answer, the unverified
  warning when there is no lookup, and how many questions are left.
- **My list.** As Check's list, for the patient's own medicines, with the patient disclaimer.
- **Medicines.** The search first. Then a row of letters (NHS A to Z) that shows one letter's
  medicines at a time under that letter's heading, with no paging inside a letter (all ~2,100 on one
  page would be too long; my call); the body-system browse stays as the other way in, chosen in one
  control. Country stays. The list is filed under the title each medicine shows (Paracetamol under P).
- **A medicine.** A contents list on the left that stays as the page scrolls (on a phone, the jump
  row), the sections in a fixed order (Summary, Forms and strengths, Brands, Combinations, the US
  label when there is one, then route sections); the summary's facts as label and value rows; the
  country buttons as one segmented control.
- **A brand.** The same layout and rows; the registrations as now (form, number, documents, details
  on request).
- **Formulary.** As Medicines: editions as one segmented control, the changes by circular, the names
  grouped A to Z with a jump row and the filter.
- **Compare.** One table: a column per medicine, a row per attribute (active ingredients, class,
  forms and strengths, where it is on record, the formulary line), the verdict as a sentence above
  it, the shared ingredient marked with the highlighter, the brand and medicine links in the
  table's first row. On a phone each row's label sits above its two values (my call).
- **About, Privacy, Terms, Contact.** Narrow, the shared title size; long pages open with a
  contents list.
- **Account, Admin.** Facts as a summary list (label, value, its action at the end of the row);
  Admin's applications as rows with their decisions.
- **Sign in, Create an account.** The restyled fields and buttons; the error words unchanged.
- **Page not found.** New, as above.

## Enforcement

- A test fails on any `font-size` in `src` that is not a `var(--step-*)`.
- A test fails on `text-transform: uppercase`, on "→" in a template, and on " · " in a template or
  in the strings the components build.
- `tokens.test.js` covers the new tokens.
- Existing tests change with the words and structure they pin; the behaviour tests (three
  negatives, severity forms, identity only) must pass unchanged in meaning.

## Release

Website only: build, then `firebase deploy --only hosting`. No API, MCP, agent or database change.
CLAUDE.md's design paragraph ("Prescription ink", Fraunces for reading pages, the flourish) is
rewritten to this system.

## Calls made in writing this (the owner may overrule)

- Keyboard focus stays blue-violet: pink falls under 3:1 against the page as a focus ring.
- The pink primary button carries a 2px ink border for the same reason.
- Home's sweep replaces the mark's flourish, so the site still has one moment.
- Home is wide (two columns); Medicines shows one letter at a time; Compare stacks each row's label
  above its values on a phone.
- Home's sample prescription shows recognition only, by the identity-only rule for public pages.

## Left to the builder

- The exact copy of each state and title, following the examples and the house rules (plain,
  sentence case, no apology), checked against real data wherever it names a medicine.
- The order of work, provided Home, Check, a medicine page and Compare are finished first, since
  those are what a demo shows.
- How the restyle reaches Vuetify (defaults in `plugins/vuetify.js`, shared classes, or both).
- Whether the lettered slot component (`MedicineSlot`) is restyled or replaced, as long as Check
  reads as a plain list.
