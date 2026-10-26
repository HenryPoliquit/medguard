import { test } from 'node:test';
import assert from 'node:assert';
import { baseOf, slugOf, ROUTE_SECTIONS, assignSlugs } from '../src/services/medicines.js';

// A route entry is a section of its base medicine's page; every other bracket is a medicine of
// its own (spec §7.3, route option A).
test('a route entry folds into its base medicine, under its section', () => {
  assert.deepStrictEqual(baseOf('Hydrocortisone (topical)'), { base: 'Hydrocortisone', section: 'topical' });
  assert.deepStrictEqual(baseOf('Human immunoglobulin G (intravenous)'), { base: 'Human immunoglobulin G', section: 'intravenous' });
  assert.deepStrictEqual(
    baseOf('Human immunoglobulin G (intravenous and subcutaneous)'),
    { base: 'Human immunoglobulin G', section: 'intravenous-and-subcutaneous' },
  );
});

test('every other bracket is part of the medicine\'s own name', () => {
  assert.deepStrictEqual(baseOf('Amphotericin B (liposomal)'), { base: 'Amphotericin B (liposomal)', section: null });
  assert.deepStrictEqual(baseOf('Heparin (flush)'), { base: 'Heparin (flush)', section: null });
  assert.deepStrictEqual(baseOf('Warfarin'), { base: 'Warfarin', section: null });
});

test('DDInter\'s misspelt "topiclal" is shown as topical, its stored name untouched', () => {
  assert.deepStrictEqual(baseOf('Prilocaine (topiclal)'), { base: 'Prilocaine', section: 'topical' });
});

test('a trailing space in a stored name does not hide its bracket', () => {
  assert.deepStrictEqual(baseOf('Timolol (ophthalmic) '), { base: 'Timolol', section: 'ophthalmic' });
});

test('the route words are one list, in one module', () => {
  assert.deepStrictEqual(Object.keys(ROUTE_SECTIONS), [
    'topical', 'topiclal', 'ophthalmic', 'nasal', 'otic',
    'intramuscular', 'intravenous', 'subcutaneous', 'intravenous and subcutaneous',
  ]);
});

test('a slug is the base name, lower-case, hyphenated', () => {
  assert.strictEqual(slugOf('Human immunoglobulin G'), 'human-immunoglobulin-g');
  assert.strictEqual(slugOf('Amphotericin B (liposomal)'), 'amphotericin-b-liposomal');
  assert.strictEqual(slugOf('  Insulin  human (zinc extended) '), 'insulin-human-zinc-extended');
});

// Review, 2026-10-27: drug ids differ between the local database and Cloud SQL; DDInter's ids
// do not, so which medicine keeps a shared slug must not depend on the database it runs on.
test('two bases that slugify alike: the lower DDInter id keeps the slug, whatever the drug ids', () => {
  const bases = [
    { name: 'Typhoid vaccine live', slug: 'typhoid-vaccine-live', lead: { drug_id: 5, ddinter_id: 'DDInter2138' } },
    { name: 'Typhoid vaccine (live)', slug: 'typhoid-vaccine-live', lead: { drug_id: 9, ddinter_id: 'DDInter1894' } },
  ];
  assignSlugs(bases);
  assert.deepStrictEqual(bases.map((b) => [b.name, b.slug]), [
    ['Typhoid vaccine live', 'typhoid-vaccine-live-ddinter2138'],
    ['Typhoid vaccine (live)', 'typhoid-vaccine-live'],
  ]);
});

test('DDInter ids are compared as numbers, not as text', () => {
  const bases = [
    { name: 'A', slug: 'x', lead: { drug_id: 1, ddinter_id: 'DDInter900' } },
    { name: 'B', slug: 'x', lead: { drug_id: 2, ddinter_id: 'DDInter1000' } },
  ];
  assignSlugs(bases);
  assert.deepStrictEqual(bases.map((b) => b.slug), ['x', 'x-ddinter1000']);
});
