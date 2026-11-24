import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chooseDrug, ingredientKey, partitionProducts, pickDrug, productSets } from '../db/products.js';
import { writeMissingIngredients } from '../db/missing-ingredients.js';
import { productCandidates } from '../db/hsa-normalise.js';
import { attributePairs, sameIngredient } from '../src/services/attribution.js';

test('pickDrug takes a plain drug before a variant, whatever their order', () => {
  assert.strictEqual(pickDrug([{ id: 5, name: 'Phenylephrine (nasal)' }, { id: 9, name: 'Phenylephrine' }]), 9);
});

test('pickDrug keeps the order it is given among plain drugs', () => {
  assert.strictEqual(pickDrug([{ id: 9, name: 'Chlorpheniramine' }, { id: 3, name: 'Dexchlorpheniramine' }]), 9);
});

test('pickDrug takes a lone variant, and never guesses between several', () => {
  assert.strictEqual(pickDrug([{ id: 4, name: 'Oxymetazoline (nasal)' }]), 4);
  assert.strictEqual(pickDrug([{ id: 1, name: 'Salicylic acid (sodium)' }, { id: 2, name: 'Salicylic acid (topical)' }]), null);
  assert.strictEqual(pickDrug([]), null);
});

test('ingredientKey sorts ids numerically and drops repeats', () => {
  assert.strictEqual(ingredientKey([340, 12, 12]), '12+340');
});

test('a product whose ingredients map to one drug twice keeps it once', () => {
  // Two salt forms of one ingredient, both resolving to the same DDInter drug.
  const drugFor = new Map([['paracetamol', 7], ['paracetamol (as x)', 7]]);
  const { complete } = partitionProducts(
    [{ brand: 'Twice', ingredients: ['paracetamol', 'paracetamol (as x)'] }], drugFor
  );
  assert.deepStrictEqual(complete, [{ brand: 'Twice', drugIds: [7] }]);
});

test('partitionProducts carries strengths to drug ids', () => {
  const drugFor = new Map([['ibuprofen', 7], ['paracetamol', 14]]);
  const { complete } = partitionProducts([{
    brand: 'Alaxan', ingredients: ['ibuprofen', 'paracetamol'],
    presentations: [{ label: '200 mg/325 mg Tablet', dosageForm: 'tablet', route: 'oral', strengths: ['200 mg', '325 mg'] }],
  }], drugFor);
  assert.deepStrictEqual(complete[0].presentations[0].strengths, [
    { drugId: 7, strength: '200 mg' }, { drugId: 14, strength: '325 mg' },
  ]);
});

test('two parts that reach one drug leave strengths null', () => {
  const drugFor = new Map([['paracetamol', 14], ['paracetamol (as x)', 14]]);
  const { complete } = partitionProducts([{
    brand: 'Twice', ingredients: ['paracetamol', 'paracetamol (as x)'],
    presentations: [{ label: '500 mg/500 mg Tablet', dosageForm: 'tablet', route: 'oral', strengths: ['500 mg', '500 mg'] }],
  }], drugFor);
  assert.strictEqual(complete[0].presentations[0].strengths, null);
});

test('partitionProducts keeps a candidate\'s registrations', () => {
  const { complete } = partitionProducts(
    [{ brand: 'Artol', ingredients: ['metoprolol'], presentations: null,
       registrations: [{ ref: 'DR-1', kind: 'fda-ph' }, { ref: 'DR-2', kind: 'fda-ph' }] }],
    new Map([['metoprolol', 7]]));
  assert.deepEqual(complete[0].registrations.map((r) => r.ref), ['DR-1', 'DR-2']);
});

test('a product with an ingredient DDInter lacks is held back, and the ingredient listed', () => {
  const drugFor = new Map([['paracetamol', 7]]);
  const { complete, missing } = partitionProducts([
    { brand: 'Solmux', ingredients: ['carbocisteine'] },
    { brand: 'Mixed', ingredients: ['paracetamol', 'carbocisteine'] },
    { brand: 'Biogesic', ingredients: ['paracetamol'] },
  ], drugFor);
  assert.deepStrictEqual(complete, [{ brand: 'Biogesic', drugIds: [7] }]);
  assert.deepStrictEqual(missing, [{ ingredient: 'carbocisteine', brands: ['Mixed', 'Solmux'] }]);
});

function withListFile(seed, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medguard-list-'));
  const file = path.join(dir, 'list.json');
  try {
    if (seed) fs.writeFileSync(file, JSON.stringify(seed));
    return fn(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('the list replaces only its own source, and a second run writes the same bytes', () => {
  withListFile({ rxnorm: { doxylamine: { products: 1, brands: ['NyQuil'] } } }, (file) => {
    const missing = [{ ingredient: 'carbocisteine', brands: ['Solmux', 'Mixed'] }];
    writeMissingIngredients('hsa', missing, file);
    const once = fs.readFileSync(file, 'utf8');
    writeMissingIngredients('hsa', missing, file);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), once);
    const list = JSON.parse(once);
    assert.deepStrictEqual(list.rxnorm, { doxylamine: { products: 1, brands: ['NyQuil'] } });
    assert.deepStrictEqual(list.hsa, { carbocisteine: { products: 2, brands: ['Mixed', 'Solmux'] } });
  });
});

test('the list keeps at most ten brands per ingredient, with the full count', () => {
  withListFile(null, (file) => {
    const brands = Array.from({ length: 12 }, (_, i) => `Brand ${String(i).padStart(2, '0')}`);
    writeMissingIngredients('hsa', [{ ingredient: 'x', brands }], file);
    const { hsa } = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(hsa.x.products, 12);
    assert.deepStrictEqual(hsa.x.brands, brands.slice(0, 10));
  });
});

const ing = (rxcui, name, pin = null) => ({ in: rxcui, pin, name });

test('branded drugs with the same ingredients are one product, listing both', () => {
  const sets = productSets([
    { rxcui: '2', ingredients: [ing('723', 'amoxicillin'), ing('48203', 'clavulanate')] },
    { rxcui: '1', ingredients: [ing('48203', 'clavulanate'), ing('723', 'amoxicillin')] },
  ]);
  assert.deepStrictEqual(sets, [
    { sbds: ['1', '2'], ingredients: [ing('723', 'amoxicillin'), ing('48203', 'clavulanate')] },
  ]);
});

test('branded drugs with different ingredients under one brand are different products', () => {
  // A brand family: one name, two formulations.
  const sets = productSets([
    { rxcui: '10', ingredients: [ing('161', 'acetaminophen')] },
    { rxcui: '11', ingredients: [ing('161', 'acetaminophen'), ing('3498', 'diphenhydramine')] },
  ]);
  assert.deepStrictEqual(sets.map((s) => s.ingredients.map((i) => i.name)), [
    ['acetaminophen'], ['acetaminophen', 'diphenhydramine'],
  ]);
});

test('a register row joined with && is one candidate holding every ingredient', () => {
  const { candidates, counts } = productCandidates([
    { Productname: 'PANADOL COLD & FLU DAY TABLET', Activeingredients: 'PARACETAMOL && CAFFEINE', Strength: '', Dosageform: 'TABLET' },
    { Productname: 'BIOGESIC TABLET 500 mg', Activeingredients: 'PARACETAMOL', Strength: '500 mg', Dosageform: 'TABLET' },
  ]);
  // House casing (db/brand-case.js) keeps all-caps words of three letters or fewer as
  // acronyms, hence "FLU DAY"; casing is not what this test is about.
  assert.deepStrictEqual(candidates.map(({ registrations, ...c }) => c), [
    // No route column in these rows, so no route: Singapore's is read, never inferred.
    { brand: 'Panadol Cold & FLU DAY', ingredients: ['paracetamol', 'caffeine'], presentations: [{ label: 'tablet', dosageForm: 'tablet', route: null, strengths: null }] },
    { brand: 'Biogesic', ingredients: ['paracetamol'], presentations: [{ label: '500 mg tablet', dosageForm: 'tablet', route: null, strengths: ['500 mg'] }] },
  ]);
  assert.strictEqual(counts.combination, 1);
  assert.strictEqual(counts.single, 1);
});

// The worked example of docs/audit/2026-10-21-combination-products-spec.md §5.2.
const entry = (name, ...drugs) => ({ name, ingredients: drugs.map((drugName) => ({ drugName })) });
const workedExample = [
  entry('Biogesic', 'Acetaminophen'),
  entry('Neozep', 'Phenylephrine', 'Chlorpheniramine', 'Acetaminophen'),
  entry('Medicol', 'Ibuprofen'),
];

test('a pair names the products that bring it together, and the product that holds it', () => {
  const [ac, ai, pc] = attributePairs([
    { drug_1: 'Acetaminophen', drug_2: 'Chlorpheniramine' },
    { drug_1: 'Acetaminophen', drug_2: 'Ibuprofen' },
    { drug_1: 'Phenylephrine', drug_2: 'Chlorpheniramine' },
  ], workedExample);
  assert.deepStrictEqual([ac.between, ac.inside], [[['Biogesic', 'Neozep']], ['Neozep']]);
  assert.deepStrictEqual([ai.between, ai.inside], [[['Biogesic', 'Medicol'], ['Medicol', 'Neozep']], []]);
  assert.deepStrictEqual([pc.between, pc.inside], [[], ['Neozep']]);
});

// Audit, 2026-11-24: "Timolol" reaches Timolol and Timolol (ophthalmic), and Check paired the two.
test('route variants one typed name reached are one medicine, never paired; typed apart, they are', () => {
  const variant = (name, asked) => ({ ...entry(name, name), asked });
  const one = [variant('Timolol', 'timolol'), variant('Timolol (ophthalmic)', 'timolol'), entry('Warfarin', 'Warfarin')];
  const [self, real] = attributePairs([
    { drug_1: 'Timolol', drug_2: 'Timolol (ophthalmic)' },
    { drug_1: 'Timolol (ophthalmic)', drug_2: 'Warfarin' },
  ], one);
  assert.deepStrictEqual([self.between, self.inside], [[], []]);
  assert.deepStrictEqual(real.between, [['Timolol (ophthalmic)', 'Warfarin']]);
  const apart = [variant('Timolol', 'timolol'), variant('Timolol (ophthalmic)', null)];
  assert.deepStrictEqual(attributePairs([{ drug_1: 'Timolol', drug_2: 'Timolol (ophthalmic)' }], apart)[0].between,
    [['Timolol', 'Timolol (ophthalmic)']]);
});

test('one ingredient through two products is a same-ingredient finding', () => {
  assert.deepStrictEqual(sameIngredient(workedExample), [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Neozep'] }]);
});

// Two products under one brand string (the US and the Singapore Norgesic) are two
// entries, whatever their names: attribution goes by what an entry is, not what it is called.
test('two products under one brand stay two sources of what they share', () => {
  const norgesic = (key, ...drugs) => ({ ...entry('Norgesic', ...drugs), key });
  const both = [
    norgesic('product:norgesic:1+2+3', 'Aspirin', 'Caffeine', 'Orphenadrine'),
    norgesic('product:norgesic:3+4', 'Acetaminophen', 'Orphenadrine'),
  ];
  assert.deepStrictEqual(sameIngredient(both), [{ drug: 'Orphenadrine', entries: ['Norgesic', 'Norgesic'] }]);
  const [cross] = attributePairs([{ drug_1: 'Acetaminophen', drug_2: 'Aspirin' }], both);
  assert.deepStrictEqual([cross.between, cross.inside], [[['Norgesic', 'Norgesic']], []]);
});

// Which DDInter drug a US product's ingredient is. Enrichment cached "Dexamethasone
// (nasal)" as the bare ingredient and plain Dexamethasone as a salt form, so preferring
// the exact concept sent Decadron to the nasal variant and its Major interactions went
// unreported.
const drug = (id, name, rxcui) => ({ id, name, rxcui });

test('an ingredient goes to the plain drug before any route variant, whatever the concepts', () => {
  assert.strictEqual(chooseDrug([drug(5, 'Dexamethasone (nasal)', '3264'), drug(9, 'Dexamethasone', '22690')], '3264'), 9);
});

test('among plain drugs, the exact concept wins, then the lowest id', () => {
  assert.strictEqual(chooseDrug([drug(2, 'Trastuzumab emtansine', '1371041'), drug(8, 'Trastuzumab', '224905')], '224905'), 8);
  assert.strictEqual(chooseDrug([drug(8, 'Fenofibric acid', '1'), drug(4, 'Fenofibrate', '2')], '3'), 4);
});

test('a lone route variant is the drug', () => {
  assert.strictEqual(chooseDrug([drug(7, 'Benzoyl peroxide (topical)', '1')], '1'), 7);
});

test('an ingredient DDInter holds only as several route forms is not guessed', () => {
  // NovoLog's insulin aspart: both forms carry the same concept, and the ingredient does
  // not say which; the wrong one missed six Major rows.
  assert.strictEqual(chooseDrug([drug(3, 'Insulin aspart (aspart protamine)', '51428'), drug(4, 'Insulin aspart (aspart)', '51428')], '51428'), null);
});

// ---------- held-back products (data-completion spec §6.3) ----------

test('a missing key reads as variants, reviewed absent, or unmatched text, in that order', async () => {
  const { classifyMissing } = await import('../db/held-back.js');
  const reviewedAbsent = new Set(['carbocisteine', 'insulin aspart']);
  const variants = new Map([['insulin aspart', ['Insulin (aspart)', 'Insulin (aspart protamine)']]]);
  const opts = { reviewedAbsent, variants };
  assert.deepStrictEqual(classifyMissing('insulin aspart', opts),
    { key: 'insulin aspart', reason: 'variants-only', variants: ['Insulin (aspart)', 'Insulin (aspart protamine)'] });
  assert.deepStrictEqual(classifyMissing('carbocisteine', opts), { key: 'carbocisteine', reason: 'not-in-ddinter' });
  // Never reviewed: a parse failure is never called a gap in DDInter.
  assert.deepStrictEqual(classifyMissing('losartan 45 8mg x', opts), { key: 'losartan 45 8mg x', reason: 'unmatched-text' });
});

test('a held-back product keeps the ingredients DDInter does hold', () => {
  const drugFor = new Map([['paracetamol', 7], ['phenylephrine', 9]]);
  const { complete, heldBack } = partitionProducts([
    { brand: 'Neozep Z+ Forte', ingredients: ['phenylephrine', 'paracetamol', 'zinc'] },
    { brand: 'Biogesic', ingredients: ['paracetamol'] },
  ], drugFor);
  assert.deepStrictEqual(complete, [{ brand: 'Biogesic', drugIds: [7] }]);
  assert.deepStrictEqual(heldBack, [{
    brand: 'Neozep Z+ Forte', ingredients: ['phenylephrine', 'paracetamol', 'zinc'], presentDrugIds: [7, 9], missingKeys: ['zinc'],
  }]);
});

// Route-aware matching: DDInter lists route variants ("Hydrocortisone (topical)") with their
// own interactions, and a product whose every presentation states that route is that variant.
const hydrocortisone = [{ id: 1, name: 'Hydrocortisone' }, { id: 2, name: 'Hydrocortisone (topical)' }];
const as = (route, dosageForm) => ({ label: dosageForm, dosageForm, route });

test('a cream reaches the topical variant', () => {
  const { complete } = partitionProducts(
    [{ brand: 'Cortizone', ingredients: ['hydrocortisone'], presentations: [as('topical', 'cream'), as('topical', 'ointment')] }],
    new Map([['hydrocortisone', 1]]), new Map([['hydrocortisone', hydrocortisone]])
  );
  assert.deepStrictEqual(complete.map((p) => p.drugIds), [[2]]);
});

test('a tablet keeps the plain drug', () => {
  const { complete } = partitionProducts([
    { brand: 'Cortef', ingredients: ['hydrocortisone'], presentations: [as('oral', 'tablet')] },
    // Two routes, or one unknown: no single route, so nothing moves.
    { brand: 'Both', ingredients: ['hydrocortisone'], presentations: [as('topical', 'cream'), as('oral', 'tablet')] },
    { brand: 'Unknown', ingredients: ['hydrocortisone'], presentations: [as('topical', 'cream'), as(null, 'solution')] },
    { brand: 'None', ingredients: ['hydrocortisone'] },
  ], new Map([['hydrocortisone', 1]]), new Map([['hydrocortisone', hydrocortisone]]));
  assert.deepStrictEqual(complete.map((p) => p.drugIds), [[1], [1], [1], [1]]);
});

test('eye drops reach the ophthalmic variant, and a route picks between variants', () => {
  const timolol = [{ id: 3, name: 'Timolol' }, { id: 4, name: 'Timolol (ophthalmic)' }];
  const salicylic = [{ id: 5, name: 'Salicylic acid (sodium)' }, { id: 6, name: 'Salicylic acid (topical)' }];
  const { complete, heldBack } = partitionProducts([
    { brand: 'Timoptol', ingredients: ['timolol'], presentations: [as('ophthalmic', 'solution')] },
    // Only variants: no single drug for the ingredient, but the route names one of them.
    { brand: 'Wart Off', ingredients: ['salicylic acid'], presentations: [as('topical', 'paint')] },
    { brand: 'Salitab', ingredients: ['salicylic acid'], presentations: [as('oral', 'tablet')] },
  ], new Map([['timolol', 3]]), new Map([['timolol', timolol], ['salicylic acid', salicylic]]));
  assert.deepStrictEqual(complete.map((p) => [p.brand, p.drugIds]), [['Timoptol', [4]], ['Wart Off', [6]]]);
  assert.deepStrictEqual(heldBack.map((h) => h.brand), ['Salitab']);
});

test("a candidate's own route variants join it, though they share none of its names", async () => {
  // "Calcipotriol (topical)" is enriched as calcipotriene, so the register's "calcipotriol"
  // finds only the plain drug, and a calcipotriol ointment stayed on it.
  const { withRouteVariants } = await import('../db/products.js');
  const drugs = [{ id: 260, name: 'Calcipotriol' }, { id: 261, name: 'Calcipotriol (topical)' }, { id: 7, name: 'Paracetamol' }];
  const matches = withRouteVariants(new Map([['calcipotriol', [drugs[0]]], ['paracetamol', [drugs[2]]]]), drugs);
  assert.deepStrictEqual(matches.get('calcipotriol').map((d) => d.id), [260, 261]);
  assert.deepStrictEqual(matches.get('paracetamol').map((d) => d.id), [7]);
  const { complete } = partitionProducts([
    { brand: 'Daivonex', ingredients: ['calcipotriol'], presentations: [as('topical', 'ointment')] },
    { brand: 'Plain', ingredients: ['calcipotriol'], presentations: [as(null, 'solution')] },
  ], new Map([['calcipotriol', 260]]), matches);
  assert.deepStrictEqual(complete.map((p) => p.drugIds), [[261], [260]]);
});

test('a drug only the website added never displaces one the files named', async () => {
  // DDInter's site added a plain "Dinoprostone" with 2 rows beside the files' "Dinoprostone
  // (topical)", which holds the Major rows with oxytocin. Plain-before-variant would move
  // Propess onto the plain one and lose them.
  const { preferFileNamed } = await import('../db/products.js');
  const site = { id: 9, name: 'Dinoprostone', fileNamed: false };
  const topical = { id: 4, name: 'Dinoprostone (topical)', fileNamed: true };
  assert.deepStrictEqual(preferFileNamed([site, topical]), [topical]);
  assert.strictEqual(pickDrug(preferFileNamed([site, topical])), 4);
  // Only site drugs, or only file drugs: unchanged.
  const a = { id: 1, name: 'Mometasone', fileNamed: false };
  const b = { id: 2, name: 'Mometasone (nasal)', fileNamed: false };
  assert.deepStrictEqual(preferFileNamed([a, b]), [a, b]);
});

test('a key whose salts DDInter holds is never reviewed absent', async () => {
  // DDInter has zinc sulfate, gluconate and chloride, so "contains zinc, which DDInter has no
  // data for" would be false; it says the register's text could not be matched instead.
  const { mayBeAbsent } = await import('../db/held-back.js');
  const names = ['zinc sulfate', 'zinc gluconate', 'mycophenolate mofetil', 'dexamethasone (nasal)'];
  assert.strictEqual(mayBeAbsent('zinc', names), false);
  assert.strictEqual(mayBeAbsent('mycophenolate', names), false);
  assert.strictEqual(mayBeAbsent('carbocisteine', names), true);
  // A route variant is not a salt: it does not make its bare name a stem.
  assert.strictEqual(mayBeAbsent('dexamethasone', names), true);
});
