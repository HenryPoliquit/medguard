import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ingredientKey, partitionProducts, productSets } from '../db/products.js';
import { writeMissingIngredients } from '../db/missing-ingredients.js';
import { productCandidates } from '../db/hsa-normalise.js';
import { attributePairs, sameIngredient } from '../src/services/attribution.js';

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
  assert.deepStrictEqual(candidates, [
    { brand: 'Panadol Cold & FLU DAY', ingredients: ['paracetamol', 'caffeine'] },
    { brand: 'Biogesic', ingredients: ['paracetamol'] },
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

test('one ingredient through two products is a same-ingredient finding', () => {
  assert.deepStrictEqual(sameIngredient(workedExample), [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Neozep'] }]);
});
