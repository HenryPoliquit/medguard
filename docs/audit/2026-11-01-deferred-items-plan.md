# Deferred items before the demo: plan (2026-11-01)

Owner, 2026-11-01: "Do the Earlier ones first and if possible the US labels follow ups." The six
were left for after the page reorganisation (PR #57) and the page audit
(`2026-10-31-page-audit.md` findings 4, 5 and 8). Decided by the owner the same day:

- **Titles:** Philippine names, from a hand-checked list (not a rule: a rule on the formulary's
  names turns Calcium carbonate into "Calcium").
- **Safety note:** under each page's heading, on every page.

Branch `feature/deferred-items` from develop f4a53c8. One release afterwards: Cloud SQL rebuild
(new columns, display classes), the API, the website.

## Tasks

1. **Display class: A07EA last among systemic classes** (`SET_DISPLAY_CLASS`, `db/class-columns.js`).
   Prednisone, prednisolone, hydrocortisone and betamethasone show "Corticosteroids acting
   locally" (A07EA, the gut's) though each has H02AB; code order put A before H. Display only:
   `ROUTE_ATC` and duplications are unchanged (two corticosteroids sharing A07EA are still a
   shared class). Test: those four show H02AB; budesonide and beclometasone show R03BA; the
   hydrocortisone + budesonide duplication still reports A07EA.
2. **Philippine names.** `db/data/philippine-names.json` (DDInter name -> the PNDF's name, 17
   entries where it is a different name, not a salt or a spelling of one), seeded by `db:aliases`
   into `drugs.ph_name`; each must be one of the drug's own names, else the run fails and writes
   nothing (Epoetin alfa, Leuprorelin and Suxamethonium join `inn-aliases.json`). Fingerprinted.
   The API sends `phName` on a medicine, a Medicines list row and a public profile (a combination's
   ingredients too). The website titles by `phName ?? name`, with DDInter's name in "Also known as",
   on the medicine page and its tab, the Medicines list, the brand page and Compare. Addresses
   unchanged. Check and My list keep the name a medicine was found by (rule A3).
3. **Which registration is which** (audit 5). `product_registrations.presentation`: the register's
   strength and form as written (Philippines: its form text; Singapore: strength and dosage form).
   Fingerprinted. The brand page shows one line per registration, its form then its number, with
   its documents; the rest of its record opens beneath ("Show details"), and prints whole.
4. **A typed brand links its page on Compare.** A product's public profile carries `productId`;
   Compare uses it when nothing was picked.
5. **The safety note under the heading** on the medicine, brand and Formulary pages (Compare,
   Medicines, Check and My list already have it there).
6. **The phone drawer's heading indent**, measured at phone width.

Then, if time allows, the US label follow-ups: storage folds like a long warning; the fold's
cut never falls at -1; a label with no date or set id is skipped and counted, never a crash; a
"Keep out of reach of children" sentence is not storage (takes effect at the next harvest, which
is the owner's call).

## Checks

API, website, MCP and agent suites; lint; build; a local rebuild, then the browser at 1280 px and
phone width.
