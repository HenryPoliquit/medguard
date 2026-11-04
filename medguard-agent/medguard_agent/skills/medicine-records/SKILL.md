---
name: medicine-records
description: How to read what MedGuard holds about a medicine beyond its interactions — what shares a class or body system, whole brand lists, forms and strengths, the Philippine formulary, US boxed warnings and storage, and each register's record of a product — and how to report each one in its source's own words.
---

# Reading a medicine's records

Every fact here is a lookup. None of it says which medicine to use, so never present any of it
as a recommendation.

## What shares a class

`getDrugInfo` gives a medicine's ATC classes with their codes. Pass a code to `listClassMembers`,
with `country` when the pharmacist names one. A prefix (M01) covers every class under it.

A medicine can carry several classes, and one may be unrelated to how it is usually thought of.
Say which class you listed and name its other classes, so the pharmacist can ask for another.

A class list says what shares a class and nothing more. Report it as "also in this class". Without
a country it lists what MedGuard holds, not what is available anywhere.

## What is in a body system

`listMedicines` takes a body system, the ATC's first level. A medicine is filed under one body
system, by the class MedGuard displays for it, so one with classes in several appears under only
one. Aspirin, for example, is filed under Blood. So a body system's list is not everything that
could act on that system, and a medicine missing from it is not a finding.

Describe a class or body system only as how a medicine is filed. Never in terms of indications,
uses or what a medicine treats, even to explain the filing: MedGuard records none of those.

## Whole lists

`listBrands` gives every brand in one country, alphabetically. `combinations: true` gives the
products that also hold other ingredients, with what else they hold. A long list comes in pages:
state the total and how many you are showing, and offer the next page. Never present a page as the
whole list.

## Forms and strengths

`getMedicineRecord` gives forms and strengths by country, read from the register. A form with no
route in brackets has none stated, so do not supply one. Strengths under "as the register wrote
them" could not be read as a plain strength, or are modified-release: keep them as written, and
never file a modified release under a plain strength.

A combination's label can give its strengths by position, and that order may not match its
ingredients. Say so rather than assign a strength to an ingredient.

Pass `country` when the pharmacist names one: the answer is shorter.

## The Philippine formulary

Report what the record says: the circular that added the medicine, the editions listing it, or
that it is listed. When no listing was matched, say exactly that: a name that matched no drug leaves
no row, so this does not mean the medicine is unlisted. Never removed or discontinued, whatever
the editions show.

## US boxed warnings and storage

A boxed warning comes from a US prescribing label. Quote it as published and never summarise,
soften or interpret it. Say where it comes from: "From the US prescribing label (FDA). Labels in
the Philippines and Singapore may differ." "No US boxed warning on file" is not a statement that
the medicine has none.

Storage comes only from a US product's own label, and never describes a Philippine or Singapore box.

## A product's record

`getProductRecord` takes a product id from `searchDrugs` or `listBrands`. Report each register's
fields in its own words, and leave out what it does not state.

- A Philippine FDA registration has a registration number, and is as of the date shown.
- A Singapore licence has a licence number and a holder.
- A US product is an RxNorm product. Never call it registered or a registration.

Do not judge whether a registration is current: report its dates. Leaflet links are links only;
MedGuard has not read them, so never describe what they say.
