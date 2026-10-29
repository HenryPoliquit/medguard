# Brand page, formulary history and US label facts: spec

2026-10-29. Pharmacist feedback, owner's scope ("this is only a demo"). Three plans implement it,
in this order:

1. `2026-10-29-brand-page-plan.md`
2. `2026-10-29-pndf-2022-plan.md`
3. `2026-10-29-us-labels-plan.md`

## 1. What was asked

- A **brand page**: a pharmacist searching a brand wants to read that product's details. Today
  every page is about a medicine (an ingredient).
- **Past formulary and FDA records**, to tell whether a medicine is discontinued.
- **Boxed ("black box") warnings** and **storage conditions**.

## 2. What the sources can give (checked 2026-10-29)

- **Philippine FDA register**: the portal returns only current registrations. Of the 32,627
  rows harvested on 2026-10-22, none is expired, and the FDA publishes no list of cancelled
  registrations. There is no FDA history to import. It does give, per registration: number,
  issue and expiry dates, application type, supply class, manufacturer, country of origin,
  importer, distributor, trader, packaging and a pharmacologic category. Until 2026-10-29 the
  harvest kept only the first five and the import used them only to filter; the harvest now
  keeps all of them (re-harvest started 2026-10-29).
- **Philippine package inserts and leaflets** (found 2026-10-29, correcting this spec's first
  version). An FDA circular of 2023 has the FDA publish every registered drug's approved
  package insert (prescription) or patient information leaflet (non-prescription) on the
  Verification Portal. The search feed MedGuard already harvests returns them beside the
  products, as `cdrr_PIPIL`: registration number, a version (`PI_01`, `PIL_01`, `PI_02`) and a
  Google Drive link to the PDF. Measured on 12 common generics: 1,261 of 5,568 registrations
  (23%) have one; Coumadin and Lipitor have none. Some are text (Biogesic's leaflet: "Store at
  temperatures not exceeding 30°C"; Wafrin's insert carries the US warfarin boxed text word
  for word under "WARNINGS AND PRECAUTIONS: WARNING: BLEEDING RISK"), others are scans with no
  text layer (Flamidryl, Carbazedin), and none has fixed sections. So the documents can be
  linked, but warnings and storage cannot be read out of them reliably.
- **The Philippine FDA relies on reference agencies, the US FDA among them** (facilitated
  registration, AO 2020-0045 and FDA Circular 2022-004; 14 reference agencies by 2023), and
  Philippine inserts may follow a comparator product's label. That is why US label text often
  reappears in a Philippine insert, and it is still the Philippine FDA's own approval.
- **Singapore HSA register**: licence number, licence holder, approval date, manufacturer,
  country of manufacture, route. Also dropped today.
- **PNDF history**: past editions exist as PDFs. The official PhilHealth copy of the 8th edition
  Essential Medicines List "as of November 02, 2022" (66 pages,
  `https://www.philhealth.gov.ph/partners/providers/pdf/PNF-EML_11022022.pdf`) is real text, not
  a scan. Its two columns interleave in plain extraction ("Paracetamol" lands beside another
  medicine's "Inj.: 10 IU/mL"), so names must be read by position. Strengths and forms from it
  are not reliable and are not used.
- **Boxed warnings and storage**: no structured source for the Philippines or Singapore (the
  Philippine documents above are free-text PDFs). A boxed warning is
  a US FDA labelling format (21 CFR 201.57). The EU and UK "black triangle" means additional
  monitoring, a different thing. WHO publishes no label database. openFDA's drug label API has
  `boxed_warning`, `storage_and_handling` and `how_supplied` per US label, each label listing
  its RxNorm codes (tested: 72 warfarin labels carry a boxed warning).
- **Storage is not transferable between countries.** Stability testing follows climatic zones
  (ICH and WHO); ASEAN, the Philippines included, tests at 30°C and 75% relative humidity, so
  Philippine labels typically say "store below 30°C" where US labels say 20 to 25°C. A US
  product's storage text is shown on that US product only.
- **US discontinued status** (Drugs@FDA `marketing_status`): not planned. MedGuard's US products
  come from RxNorm's current product records, so a product marked Discontinued there is mostly
  not in MedGuard at all. Low value for a Philippine demo.

## 3. Decisions

- **Two formulary sets**: the September 2026 release (current, source `pndf`) and the
  November 2022 list (source `pndf-2022-11`). No other editions. (Owner, 2026-10-29.)
- **Wording, never "discontinued" or "removed"**: a medicine missing from the 2026 release was
  dropped from the government's essential medicines list, which is not proof it left the
  market. The page states the two facts and the reader draws the conclusion:
  - in both: "Listed in the Philippine National Formulary (September 2026), and in November 2022."
  - 2026 only: "Listed in the Philippine National Formulary (September 2026). Not in the
    November 2022 list."
  - 2022 only: "Not in the September 2026 Philippine National Formulary. It was listed in
    November 2022."
  - neither: nothing, as today (a formulary name that matched no drug leaves no row either).
- **2022 listings are plain drugs and whole combination sets**, matched by the same matcher and
  corrections as the 2026 release. No route variants (the 2022 preparations are not read), no
  classes from 2022.
- **The brand page is a product page**: one product id, `/brands/:id`, public, identity only like
  the Medicines section (never interactions). It shows registration details as the register
  states them, dated by the harvest ("FDA register as of 22 October 2026").
- **A Philippine brand page links to the box's own insert or leaflet** (owner, 2026-10-29), as
  the FDA publishes it: "Package insert (Philippine FDA)" for a `PI_` version, "Patient
  information leaflet (Philippine FDA)" for `PIL_`, opening in a new tab. None on file, no
  line. MedGuard never reads a warning or a storage condition out of these PDFs, and never
  shows a US label in their place.
- **US label facts are labelled as US every time**: "From the US prescribing label (FDA).
  Labels in the Philippines and Singapore may differ." Shown on a US product's brand page (its
  own label) and on a medicine page (the most recent label of a single-ingredient US product of
  that medicine). Never on a Philippine or Singapore product's page as if it were that box's.
- **A boxed warning is not a finding**: it is drawn as FDA prints it, a black-ruled box in ink,
  never a `--sev-*` colour (those are for interaction findings only).
- **Boxed warnings are public** (owner, 2026-10-29): everyone sees them, on the public pages,
  with "Do not stop or change a medicine because of this. Talk to your pharmacist or doctor."
  The text is public FDA text.

## 4. Licences and attribution

- DOH formulary list: add an About line for the November 2022 list beside the September 2026 one.
- openFDA: check the terms at `https://open.fda.gov/license/` before import; add an About line
  and a `db/data/README.md` entry.
- Philippine package inserts and leaflets: MedGuard stores and shows only the FDA's link, never
  a copy of the document; the About line for the FDA register covers it, naming the leaflets.
- Every new input is a committed file, imported offline by `db:rebuild`; every harvest is a
  separate command, never inside `db:rebuild`.
