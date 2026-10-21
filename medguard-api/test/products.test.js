import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ingredientKey, partitionProducts } from '../db/products.js';
import { writeMissingIngredients } from '../db/missing-ingredients.js';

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
