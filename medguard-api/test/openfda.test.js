// The US label facts: what one openFDA label result gives, and the harvest's batching,
// paging and failure rules against a fake API. No network.
import test from 'node:test';
import assert from 'node:assert';
import { labelFacts } from '../db/openfda.js';
import { harvest } from '../db/openfda-harvest.js';

// Trimmed from real openFDA results (2026-10-31): Jantoven's label, set 19a69a72-….
const warfarin = {
  set_id: '19a69a72-ac5d-45d5-a94d-a5aaecbe4730',
  effective_time: '20250708',
  boxed_warning: ['WARNING: BLEEDING RISK Warfarin Sodium can cause major or fatal bleeding [see Warnings and Precautions (5.1) ].'],
  how_supplied: ['16 HOW SUPPLIED/STORAGE AND HANDLING Tablets JANTOVEN tablets are single scored. Store at 20° to 25°C (68° to 77°F). '
    + 'Excursions permitted to 15° to 30°C (59° to 86°F). [See USP Controlled Room Temperature.] Protect from light and moisture. '
    + 'Dispense in a tight, light-resistant container with a child-resistant closure. Do not freeze. Do not use if the seal is broken.'],
  openfda: { product_type: ['HUMAN PRESCRIPTION DRUG'], substance_name: ['WARFARIN SODIUM'], rxcui: ['855288', '855292'] },
};
const howSuppliedOnly = {
  set_id: 'b0000000-0000-0000-0000-000000000002',
  effective_time: '20240415',
  how_supplied: ['HOW SUPPLIED Bottles of 90, NDC 58151-155-77, white tablets debossed “10”. Store at 20° to 25°C (68° to 77°F). Protect from light.'],
  openfda: { substance_name: ['ATORVASTATIN CALCIUM TRIHYDRATE'], rxcui: ['617314'] },
};
const neither = {
  set_id: 'c0000000-0000-0000-0000-000000000003',
  effective_time: '20230101',
  how_supplied: ['Bottles of 100 tablets, NDC 0000-0000-00.'],
  openfda: { substance_name: ['IBUPROFEN', 'FAMOTIDINE'], rxcui: ['999'] },
};
const withStorageField = {
  ...howSuppliedOnly,
  storage_and_handling: ['Store refrigerated at 2°C to 8°C (36°F to 46°F). Do not freeze.'],
};

test('a label with a boxed warning gives it as published, its date, codes and ingredients', () => {
  const f = labelFacts(warfarin);
  assert.ok(f.boxedWarning.startsWith('WARNING: BLEEDING RISK'));
  assert.deepStrictEqual(
    { setId: f.setId, effective: f.effective, rxcuis: f.rxcuis, ingredients: f.ingredients },
    { setId: warfarin.set_id, effective: '2025-07-08', rxcuis: ['855288', '855292'], ingredients: ['WARFARIN SODIUM'] },
  );
  // Its storage sentences, the excursion range and dispensing container included; not the
  // description, and not "Do not use…", which is not storage.
  assert.strictEqual(f.storage, 'Store at 20° to 25°C (68° to 77°F). Excursions permitted to 15° to 30°C (59° to 86°F). '
    + 'Protect from light and moisture. Dispense in a tight, light-resistant container with a child-resistant closure. Do not freeze.');
});

test("with no storage field, storage is the storage sentences of how-supplied, never the whole section", () => {
  const f = labelFacts(howSuppliedOnly);
  assert.strictEqual(f.storage, 'Store at 20° to 25°C (68° to 77°F). Protect from light.');
  assert.strictEqual(f.boxedWarning, null);
});

test('the storage field, when the label has one, is storage as published', () => {
  assert.strictEqual(labelFacts(withStorageField).storage, 'Store refrigerated at 2°C to 8°C (36°F to 46°F). Do not freeze.');
});

// CounterAct Pain's label (set 7faf76b4-…), an over-the-counter label whose boxed-warning field
// holds a tamper notice. A boxed warning is a prescription label's (21 CFR 201.57).
test("an over-the-counter label's boxed field is no boxed warning, and its storage still reads", () => {
  const otc = {
    ...howSuppliedOnly,
    boxed_warning: ['TAMPER EVIDENT: DO NOT USE IF IMPRINTED SAFETY SEAL UNDER CAP IS BROKEN OR MISSING'],
    openfda: { product_type: ['HUMAN OTC DRUG'], substance_name: ['ACETAMINOPHEN'], rxcui: ['1'] },
  }
  assert.strictEqual(labelFacts(otc).boxedWarning, null);
  assert.strictEqual(labelFacts(otc).storage, 'Store at 20° to 25°C (68° to 77°F). Protect from light.');
  assert.ok(labelFacts(warfarin).boxedWarning);
  // A biologic's label is a prescription label too: Yescarta's is typed CELLULAR THERAPY.
  const yescarta = { ...warfarin, openfda: { ...warfarin.openfda, product_type: ['CELLULAR THERAPY'] } };
  assert.ok(labelFacts(yescarta).boxedWarning);
});

test('keeping out of the reach of children is not storage', () => {
  const f = labelFacts({ ...neither, how_supplied: ['Bottles of 100. Keep out of reach of children. Store below 25°C. '
    + 'Keep this and all medications out of the reach of children. Keep tightly closed.'] });
  assert.strictEqual(f.storage, 'Store below 25°C. Keep tightly closed.');
});

test('a label with neither gives null for both', () => {
  const f = labelFacts(neither);
  assert.strictEqual(f.storage, null);
  assert.strictEqual(f.boxedWarning, null);
});

// A fake openFDA: each call answers with the next item of `answers` (a Response-like object).
const page = (results, total = results.length) => ({ status: 200, json: async () => ({ meta: { results: { total } }, results }) });
const notFound = { status: 404, json: async () => ({ error: { code: 'NOT_FOUND', message: 'No matches found!' } }) };
function api(answers) {
  const urls = [];
  return { urls, fetch: async (url) => { urls.push(url); const a = answers.shift(); if (a instanceof Error) throw a; return a; } };
}
const quiet = () => {};
const noWait = async () => {};

test('asks in batches of 50 codes, keeps only the codes MedGuard holds, and writes the labels sorted by set id', async () => {
  const codes = Array.from({ length: 51 }, (_, i) => String(1000 + i));
  const label = (id, rxcui) => ({ ...neither, set_id: id, openfda: { ...neither.openfda, rxcui: [rxcui, '424242'] } });
  const { urls, fetch } = api([page([label('z-set', '1000'), label('a-set', '1049')]), notFound]);
  let written = null;
  await harvest({ rxcuis: codes, fetch, write: (doc) => { written = doc; }, wait: noWait, log: quiet });
  assert.strictEqual(urls.length, 2);
  assert.ok(decodeURIComponent(urls[0]).includes('openfda.rxcui:(1000+1001+'));
  assert.ok(decodeURIComponent(urls[1]).includes('openfda.rxcui:(1050)'));
  assert.deepStrictEqual(written.labels.map((l) => [l.setId, l.rxcuis]), [['a-set', ['1049']], ['z-set', ['1000']]]);
  assert.strictEqual(written.source, 'openFDA drug label API');
});

test('pages through a batch with more labels than one answer holds', async () => {
  const many = (from, n) => Array.from({ length: n }, (_, i) => ({ ...neither, set_id: `s${from + i}`, openfda: { rxcui: ['1'] } }));
  const { urls, fetch } = api([page(many(0, 100), 150), page(many(100, 50), 150)]);
  let written = null;
  await harvest({ rxcuis: ['1'], fetch, write: (doc) => { written = doc; }, wait: noWait, log: quiet });
  assert.strictEqual(urls.length, 2);
  assert.ok(urls[1].includes('skip=100'));
  assert.strictEqual(written.labels.length, 150);
});

test('a label with no date or set id is skipped and counted, never a crash', async () => {
  const good = { ...neither, set_id: 'a-set', openfda: { rxcui: ['1'] } };
  const undated = { ...neither, set_id: 'b-set', effective_time: undefined, openfda: { rxcui: ['1'] } };
  const unnamed = { ...neither, set_id: undefined, openfda: { rxcui: ['1'] } };
  const { fetch } = api([page([good, undated, unnamed])]);
  let written = null;
  await harvest({ rxcuis: ['1'], fetch, write: (doc) => { written = doc; }, wait: noWait, log: quiet });
  assert.deepStrictEqual([written.labels.map((l) => l.setId), written.skipped], [['a-set'], 2]);
});

test('a batch that keeps failing rejects, names the batch, and writes nothing', async () => {
  const codes = Array.from({ length: 60 }, (_, i) => String(i));
  const down = { status: 503, json: async () => ({}) };
  const { fetch } = api([page([]), down, down, down]);
  let writes = 0;
  await assert.rejects(
    harvest({ rxcuis: codes, fetch, write: () => { writes += 1; }, wait: noWait, log: quiet }),
    /batch 2 of 2/,
  );
  assert.strictEqual(writes, 0);
});
