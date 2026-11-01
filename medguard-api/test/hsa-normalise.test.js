// The HSA normalisation rules, tested against rows taken verbatim from the register.
// No database, no network — these run in CI like the severity tests.
import test from 'node:test';
import assert from 'node:assert';
import {
  ingredientsOf,
  isCombination,
  isVeterinary,
  normaliseIngredient,
  legalStatus,
  brandFrom,
  productCandidates,
} from '../db/hsa-normalise.js';

// ---------- ingredient normalisation ----------

test('a salt qualifier is stripped from the end', () => {
  assert.equal(normaliseIngredient('Warfarin sodium'), 'warfarin');
  assert.equal(normaliseIngredient('Warfarin Sodium (as Clathrate)'), 'warfarin');
  assert.equal(normaliseIngredient('AMOXICILLIN (AS TRIHYDRATE)'), 'amoxicillin');
});

test('a leading qualifier is NOT stripped', () => {
  // The bug this rule exists for: stripping qualifiers anywhere turned "sodium
  // chloride" into "chloride" on 24 products. Wrong matches, not missing ones.
  assert.equal(normaliseIngredient('SODIUM CHLORIDE'), 'sodium chloride');
  assert.equal(normaliseIngredient('Potassium Chloride'), 'potassium chloride');
});

test('a name that is only a qualifier word survives', () => {
  assert.equal(normaliseIngredient('Zinc'), 'zinc');
});

test("HSA's eqv notation is dropped", () => {
  assert.equal(normaliseIngredient('rosuvastatin eqv rosuvastatin'), 'rosuvastatin');
  assert.equal(normaliseIngredient('Sitagliptin eqv Sitagliptin phosphate'), 'sitagliptin');
});

test('surrounding whitespace and case do not matter', () => {
  assert.equal(normaliseIngredient('  Amoxicillin (as trihydrate)  '), 'amoxicillin');
});

test('an empty ingredient normalises to empty, never to a match', () => {
  assert.equal(normaliseIngredient(''), '');
  assert.equal(normaliseIngredient(null), '');
  assert.equal(normaliseIngredient('()'), '');
});

// ---------- combinations and veterinary ----------

test('multi-ingredient products are split on &&', () => {
  const row = { Activeingredients: 'BECLOMETHASONE DIPROPIONATE&&CLOTRIMAZOLE' };
  assert.deepEqual(ingredientsOf(row), ['BECLOMETHASONE DIPROPIONATE', 'CLOTRIMAZOLE']);
  assert.equal(isCombination(row), true);
});

test('a single-ingredient product is not a combination', () => {
  assert.equal(isCombination({ Activeingredients: 'ACETYLCYSTEINE' }), false);
});

test('veterinary products are detected', () => {
  assert.equal(isVeterinary({ Activeingredients: 'Amoxicillin trihydrate (vet.)' }), true);
  assert.equal(isVeterinary({ Activeingredients: 'Amoxicillin trihydrate' }), false);
});

test('a Singapore combination carries its strengths', () => {
  const { candidates } = productCandidates([{
    Productname: 'PANADOL EXTRA TABLET', Activeingredients: 'CAFFEINE&&PARACETAMOL',
    Strength: '65.0 mg&&500 mg', Dosageform: 'TABLET',
  }]);
  assert.deepEqual(candidates[0].ingredients, ['caffeine', 'paracetamol']);
  assert.deepEqual(candidates[0].presentations[0].strengths, ['65.0 mg', '500 mg']);
});

test('a Singapore strength that cannot be aligned is null, never guessed', () => {
  const strengths = (Activeingredients, Strength) => productCandidates([{
    Productname: 'XYZ TABLET', Activeingredients, Strength, Dosageform: 'TABLET',
  }]).candidates[0].presentations[0].strengths;
  // Two salts of one ingredient merge into one key.
  assert.equal(strengths('PARACETAMOL&&PARACETAMOL (AS X)', '500 mg&&500 mg'), null);
  // Fewer strengths than ingredients.
  assert.equal(strengths('CAFFEINE&&PARACETAMOL', '500 mg'), null);
  // A single ingredient is paired too.
  assert.deepEqual(strengths('PARACETAMOL', '500 mg'), ['500 mg']);
});

test('a Singapore candidate carries its licence as the register wrote it, empty cells null', () => {
  const reg = (over) => productCandidates([{
    Productname: 'PANADOL TABLET', Activeingredients: 'PARACETAMOL', Strength: '500 mg', Dosageform: 'TABLET',
    LicenceNo: 'SIN00001P', Licenseholder: 'HALEON SINGAPORE PTE. LTD.', Approvaldate: '5/4/1988',
    Manufacturer: 'HALEON PTY LTD', Countryofmanufacturer: 'AUSTRALIA', ...over,
  }]).candidates[0].registrations;
  assert.deepStrictEqual(reg({}), [{
    ref: 'SIN00001P', kind: 'hsa', presentation: '500 mg tablet', holder: 'HALEON SINGAPORE PTE. LTD.', manufacturer: 'HALEON PTY LTD',
    manufacturerCountry: 'AUSTRALIA', issued: '1988-04-05',
  }]);
  assert.deepStrictEqual(reg({ Licenseholder: '', Manufacturer: ' ', Countryofmanufacturer: undefined, Approvaldate: '' }), [{
    ref: 'SIN00001P', kind: 'hsa', presentation: '500 mg tablet', holder: null, manufacturer: null, manufacturerCountry: null, issued: null,
  }]);
});

// ---------- legal status ----------

test('the three HSA classifications map to the three internal values', () => {
  assert.equal(legalStatus({ Forensicclassification: 'Prescription Only' }), 'rx');
  assert.equal(legalStatus({ Forensicclassification: 'Pharmacy Only' }), 'pharmacy');
  assert.equal(legalStatus({ Forensicclassification: 'General Sale List' }), 'general');
});

test('an unrecognised classification is null, never guessed', () => {
  // Defaulting would eventually tell someone a prescription medicine is general-sale.
  assert.equal(legalStatus({ Forensicclassification: 'Something New' }), null);
  assert.equal(legalStatus({ Forensicclassification: '' }), null);
  assert.equal(legalStatus({}), null);
});

// ---------- brand recovery ----------

test('form and strength are stripped to leave the brand', () => {
  assert.equal(brandFrom({
    Productname: 'FUCON CAPSULE 10 mg',
    Activeingredients: 'HYOSCINE N-BUTYLBROMIDE',
    Dosageform: 'CAPSULE',
    Strength: '10 mg',
  }), 'FUCON');

  assert.equal(brandFrom({
    Productname: 'SUPRICORT CREAM 0.025% w/w',
    Activeingredients: 'FLUOCINOLONE ACETONIDE',
    Dosageform: 'CREAM',
    Strength: '0.025% w/w',
  }), 'SUPRICORT');
});

test('a trailing strength the Strength column spells differently is still stripped', () => {
  assert.equal(brandFrom({
    Productname: 'BALAD OINTMENT 20 mg/g',
    Activeingredients: 'SODIUM FUSIDATE',
    Dosageform: 'OINTMENT',
    Strength: '2% w/w',
  }), 'BALAD');
});

test('a product named after its own ingredient is not a brand', () => {
  // "CHLORAMPHENICOL EAR DROPS" is a description of a generic, not a trade name.
  assert.equal(brandFrom({
    Productname: 'CHLORAMPHENICOL EAR DROPS 5% w/v',
    Activeingredients: 'CHLORAMPHENICOL',
    Dosageform: 'SOLUTION',
    Strength: '5% w/v',
  }), null);
});

test('a generic descriptor is not a brand', () => {
  assert.equal(brandFrom({
    Productname: 'ANTIFUNGAL CREAM 20 mg/g',
    Activeingredients: 'MICONAZOLE NITRATE',
    Dosageform: 'CREAM',
    Strength: '20 mg/g',
  }), null);
});

test('an empty or form-only product name yields no brand', () => {
  assert.equal(brandFrom({ Productname: '', Activeingredients: 'X' }), null);
  assert.equal(brandFrom({
    Productname: 'TABLET', Activeingredients: 'X', Dosageform: '', Strength: '',
  }), null);
});

test('a multi-word brand keeps its variant suffix', () => {
  // "L" here is part of the trade name, the way "FR" is in "Alaxan FR" and "Forte" in
  // "Neozep Forte". Trimming it would name a product that is not on the box.
  assert.equal(brandFrom({
    Productname: 'NEW TONIN TROCHE L',
    Activeingredients: 'NOSCAPINE',
    Dosageform: 'TROCHE',
    Strength: '',
  }), 'NEW TONIN L');
});

test('a salt-named medicine keeps both words as its ingredient', () => {
  // Regression guard for the pair that exposed the rule: both words are qualifiers, so
  // neither may be stripped — "sodium chloride" is the medicine, not a salt form of one.
  assert.equal(normaliseIngredient('SODIUM CHLORIDE'), 'sodium chloride');
  assert.equal(normaliseIngredient('MAGNESIUM SULFATE'), 'magnesium sulfate');
  assert.equal(normaliseIngredient('Benzalkonium Chloride'), 'benzalkonium');
});

test('a dangling preposition left by form-stripping is removed', () => {
  // "PARACETAMOL B. BRAUN SOLUTION FOR INFUSION": removing the form words must not
  // leave a brand that ends in "FOR".
  assert.equal(brandFrom({
    Productname: 'PARACETAMOL B. BRAUN SOLUTION FOR INFUSION',
    Activeingredients: 'PARACETAMOL',
    Dosageform: 'SOLUTION FOR INFUSION',
    Strength: '10 mg/ml',
  }), 'PARACETAMOL B. BRAUN');
});

test('a leading strength, a pharmacopoeia mark and an equivalence never become the drug', () => {
  // Register texts that held whole products back (docs/audit/2026-10-24-data-completion-spec.md §6.2).
  assert.equal(normaliseIngredient('45 8mg losartan equivalent to losartan potassium 50mg'), 'losartan');
  assert.equal(normaliseIngredient('amiodarone hydrochloride bp'), 'amiodarone');
  assert.equal(normaliseIngredient('Paracetamol USP'), 'paracetamol');
  assert.equal(normaliseIngredient('Ibuprofen Ph. Eur.'), 'ibuprofen');
  assert.equal(normaliseIngredient('amlodipine as besilate'), 'amlodipine');
  assert.equal(normaliseIngredient('0.9% Sodium Chloride'), 'sodium chloride');
  // Unchanged: a salt-named medicine, and a bracketed salt.
  assert.equal(normaliseIngredient('sodium chloride'), 'sodium chloride');
  assert.equal(normaliseIngredient('Warfarin Sodium (as Clathrate)'), 'warfarin');
  // An "as" followed by a medicine, not a salt, is not dropped.
  assert.equal(normaliseIngredient('iodine as iohexol'), 'iodine as iohexol');
  // A trailing strength goes too; a number with no unit, or a unit with no number, stays.
  assert.equal(normaliseIngredient('Amlodipine besilate 13.88 mg equivalent to amlodipine'), 'amlodipine');
  assert.equal(normaliseIngredient('Zoledronic acid monohydrate 4.26mg/5ml'), 'zoledronic acid');
  assert.equal(normaliseIngredient('2,4-Dichlorobenzyl alcohol'), '2 4-dichlorobenzyl alcohol');
  assert.equal(normaliseIngredient('2 4 dichlorobenzyl alcohol'), '2 4 dichlorobenzyl alcohol');
  assert.equal(normaliseIngredient('Immunoglobulin G'), 'immunoglobulin g');
  assert.equal(normaliseIngredient('Lactic acid 16.7'), 'lactic acid 16 7');
});
