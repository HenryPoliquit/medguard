// The Philippine FDA register's reading rules, tested against rows shaped as the
// Verification Portal's feed sends them. No database, no network.
import test from 'node:test';
import assert from 'node:assert';
import {
  isoDate,
  projectRow,
  projectLeaflet,
  attachLeaflets,
  mergeRegistrations,
  searchTerms,
  skipReason,
  brandOf,
  ingredientsOf,
  supplyStatus,
  productCandidates,
  supplyStatuses,
  staleCorrections,
  CORRECTIONS,
  pairingKey,
  confirmPairings,
} from '../db/phfda-normalise.js';
import { normaliseIngredient } from '../db/hsa-normalise.js';

// A kept row: current, domestic, human. Tests override what they are about.
const row = (over = {}) => ({
  reg: 'DR-1', brand: 'Biogesic', generic: 'Paracetamol', form: '500 mg Tablet',
  classification: 'Over-the-Counter (OTC) Drug', issued: '2024-01-01', expires: '2030-01-01',
  app: 'Renewal', ...over,
});
const HARVESTED = '2026-10-22';

// ---------- shapes ----------

test('dates read as the register writes them', () => {
  assert.equal(isoDate('06 August 2027'), '2027-08-06');
  assert.equal(isoDate('6 August 2027'), '2027-08-06');
  assert.equal(isoDate('2027-08-06'), null);
  assert.equal(isoDate(''), null);
});

test('a raw row is projected clean', () => {
  const raw = {
    registration_number: 'DRP-15620', brand_name: 'Biogesic IV \n', generic_name: 'Paracetamol \n',
    dosage_strength_form: '10 mg/mL Solution for IV Infusion \n', classification: 'Prescription Drug (Rx)',
    issuance_date: '14 August 2024', expiry_date: '14 August 2029', app_type: 'Initial',
    packaging: 'x', importer: null,
  };
  assert.deepStrictEqual(projectRow(raw), {
    reg: 'DRP-15620', brand: 'Biogesic IV', generic: 'Paracetamol', form: '10 mg/mL Solution for IV Infusion',
    classification: 'Prescription Drug (Rx)', issued: '2024-08-14', expires: '2029-08-14', app: 'Initial',
    manufacturer: null, madeIn: null, importer: null, distributor: null, trader: null, packaging: 'x', category: null,
  });
  assert.strictEqual(projectRow({ ...raw, brand_name: null }).brand, '');
  assert.strictEqual(projectRow({ ...raw, manufacturer: ' Taro Pharmaceutical Industries Ltd. \n' }).manufacturer,
    'Taro Pharmaceutical Industries Ltd.');
});

test('a package insert or leaflet is kept only with an https link', () => {
  const raw = { registration_number: 'DR-XY45639 ', version: 'PIL_01', brand_name: 'Biogesic',
    file_link: 'https://drive.google.com/file/d/17IR/view?usp=drivesdk' };
  assert.deepStrictEqual(projectLeaflet(raw),
    { reg: 'DR-XY45639', version: 'PIL_01', link: 'https://drive.google.com/file/d/17IR/view?usp=drivesdk' });
  assert.strictEqual(projectLeaflet({ ...raw, file_link: 'javascript:alert(1)' }), null);
  assert.strictEqual(projectLeaflet({ ...raw, file_link: 'http://drive.google.com/x' }), null);
  assert.strictEqual(projectLeaflet({ ...raw, file_link: null }), null);
});

test('leaflets attach to their registration once each, and the rest are counted', () => {
  const pi = (reg, version, link) => ({ reg, version, link: `https://x/${link}` });
  const { rows, unmatched } = attachLeaflets([row({ reg: 'DR-1' }), row({ reg: 'DR-2' })], [
    pi('DR-1', 'PI_02', 'b'), pi('DR-1', 'PI_01', 'c'), pi('DR-1', 'PI_02', 'b'), pi('DR-9', 'PI_01', 'd'),
  ]);
  assert.deepStrictEqual(rows[0].leaflets,
    [{ version: 'PI_01', link: 'https://x/c' }, { version: 'PI_02', link: 'https://x/b' }]);
  assert.strictEqual('leaflets' in rows[1], false);
  assert.strictEqual(unmatched, 1);
});

test('a registration seen twice is kept once, at its latest issue', () => {
  const merged = mergeRegistrations([
    row({ reg: 'DR-1', issued: '2025-10-26' }),
    row({ reg: 'DR-1', issued: '2023-01-05' }),
  ]);
  assert.strictEqual(merged.length, 1);
  assert.strictEqual(merged[0].issued, '2025-10-26');
});

test('search terms are every name once, variants folded into their drug', () => {
  assert.deepStrictEqual(searchTerms([
    { drug_name: 'Acyclovir (topical)', generic_name: 'acyclovir', alt_names: null },
    { drug_name: 'Acetaminophen', generic_name: 'acetaminophen', alt_names: ['Paracetamol'] },
    { drug_name: 'Zn', generic_name: null, alt_names: null },
  ]), ['acetaminophen', 'acyclovir', 'paracetamol']);
});

// ---------- kept or skipped ----------

test('only a current, domestic, human registration is kept', () => {
  const cases = [
    [{ reg: 'DR-XY24987 (For Export Only)' }, 'export only'],
    [{ generic: 'Carbocisteine (For Export Only)' }, 'export only'],
    [{ reg: 'VRP-061' }, 'veterinary'],
    [{ reg: 'VR-4040' }, 'veterinary'],
    [{ generic: 'Paracetamol + Bromhexine hydrochloride (Vet)' }, 'veterinary'],
    [{ app: 'Initial [Vet.]' }, 'veterinary'],
    [{ expires: null }, 'no expiry date'],
    [{ expires: '2026-10-21' }, 'expired'],
    [{ expires: '2026-10-22' }, null],
  ];
  for (const [over, reason] of cases) {
    assert.strictEqual(skipReason(row(over), HARVESTED), reason, JSON.stringify(over));
  }
});

test('expiry is judged against the harvest date, never the clock', () => {
  assert.strictEqual(skipReason(row({ expires: '2020-01-02' }), '2020-01-01'), null);
});

// ---------- brands ----------

test('a bracketed flavour leaves the brand, and other brackets stay', () => {
  const cases = [
    ['Biogesic (Strawberry Flavor)', 'Biogesic'],
    ['Tempra Forte (Orange Flavor)', 'Tempra Forte'],
    ['No-Drowse Decolgen (Reformulated)', 'No-Drowse Decolgen (Reformulated)'],
    ['Neozep Z+ Forte', 'Neozep Z+ Forte'],
    ['Biogesic 325', 'Biogesic 325'],
    ['BIOGESIC', 'Biogesic'],
  ];
  for (const [brand, expected] of cases) assert.strictEqual(brandOf(row({ brand })), expected, brand);
});

test('a placeholder is not a brand', () => {
  for (const brand of ['Unbranded', 'None', 'none', '', null]) {
    assert.strictEqual(brandOf(row({ brand })), null, String(brand));
  }
});

// ---------- ingredients ----------

test('a combination splits on "+" or "/", however it is spaced', () => {
  const cases = [
    ['Phenylephrine Hydrochloride + Chlorphenamine Maleate+ Paracetamol', ['phenylephrine', 'chlorphenamine', 'paracetamol']],
    ['Ibuprofen/Paracetamol', ['ibuprofen', 'paracetamol']],
    ['Paracetamol/ Vitamin B1/ Vitamin B6/ Vitamin B12', ['paracetamol', 'vitamin b1', 'vitamin b6', 'vitamin b12']],
  ];
  for (const [generic, keys] of cases) assert.deepStrictEqual(ingredientsOf(row({ generic })), keys, generic);
});

test("salts, and the register's typings of them, are stripped", () => {
  const cases = [
    ['Phenylephrine HCl', 'phenylephrine'],
    ['Phenylephrine HCI', 'phenylephrine'],
    ['Phenylephrine HC1', 'phenylephrine'],
    ['Dextromethorphan HBr', 'dextromethorphan'],
    ['Salbutamol (as sulfate)', 'salbutamol'],
    ['Warfarin Sodium (as Clathrate)', 'warfarin'],
    ['Paracetamol (Alcohol Free)', 'paracetamol'],
  ];
  for (const [generic, key] of cases) assert.deepStrictEqual(ingredientsOf(row({ generic })), [key], generic);
});

test('a salt that names its own drug is never reduced to the moiety', () => {
  const isSaltStem = (n) => n === 'isosorbide';
  const cases = [
    ['Isosorbide (as Mononitrate)', 'isosorbide mononitrate'],
    ['Isosorbide Nitrate', 'isosorbide nitrate'],
    ['Isosorbide Mononitrate', 'isosorbide mononitrate'],
    ['Hyoscine N-Butylbromide', 'hyoscine n-butylbromide'],
  ];
  for (const [generic, key] of cases) {
    assert.deepStrictEqual(ingredientsOf(row({ generic }), { isSaltStem }), [key], generic);
  }
  assert.deepStrictEqual(ingredientsOf(row({ generic: 'Hyoscine N-Butylbromide' })), ['hyoscine n-butylbromide']);
});

test('a correction replaces a spelling, and can restore a missing "+"', () => {
  const corrections = {
    dextromethophan: 'dextromethorphan',
    'phenylephrine hydrochloride chlorphenamine': 'phenylephrine + chlorphenamine',
  };
  assert.deepStrictEqual(
    ingredientsOf(row({ generic: 'Paracetamol +Dextromethophan Hydrobromide' }), { corrections }),
    ['paracetamol', 'dextromethorphan']);
  assert.deepStrictEqual(
    ingredientsOf(row({ generic: 'Paracetamol + Phenylephrine Hydrochloride Chlorphenamine Maleate' }), { corrections }),
    ['paracetamol', 'phenylephrine', 'chlorphenamine']);
});

test('a stale correction is reported', () => {
  assert.deepStrictEqual(
    staleCorrections([{ generic: 'Paracetamol' }], { corrections: { dextromethophan: 'dextromethorphan' } }),
    ['dextromethophan']);
});

// ---------- classes ----------

test('every spelling of the three classes reads as one code', () => {
  const cases = [
    ['Prescription Drug (Rx)', 'rx'], ['Prescription Drug (RX)', 'rx'], ['Prescription (Rx) Drug', 'rx'],
    ['Over-the-Counter (OTC) Drug', 'otc'], ['Over-The-Counter (OTC) Drug', 'otc'],
    ['Over-the-Counter Drug (OTC)', 'otc'], ['Over-the-Counter (OTC)', 'otc'],
    ['Over-the-counter (OTC)', 'otc'], ['Over-the-Counter (OTC) Drug ', 'otc'],
    ['Household Remedy (HR)', 'hr'], ['Household Remedy (HR) \n', 'hr'],
  ];
  for (const [spelling, code] of cases) assert.strictEqual(supplyStatus(spelling), code, spelling);
  assert.strictEqual(supplyStatus('Prescription Drug (Rx) / OTC'), null);
  assert.strictEqual(supplyStatus(''), null);
});

// ---------- rows to candidates ----------

test('a product candidate is every kept row with a brand, combinations included', () => {
  const { candidates, counts } = productCandidates([
    row({ reg: 'DR-1' }),
    row({ reg: 'DR-2', brand: 'Neozep', generic: 'Phenylephrine HCl + Chlorphenamine Maleate + Paracetamol' }),
    row({ reg: 'DR-3', brand: 'Unbranded', generic: 'Warfarin Sodium' }),
    row({ reg: 'DR-4 (For Export Only)', brand: 'Exportol' }),
    row({ reg: 'DR-5', brand: 'Oldgesic', expires: '2026-01-01' }),
  ], HARVESTED);
  assert.deepStrictEqual(candidates.map(({ registrations, ...c }) => c), [
    { brand: 'Biogesic', ingredients: ['paracetamol'], presentations: [{ label: '500 mg Tablet', dosageForm: 'tablet', route: 'oral', strengths: ['500 mg'] }] },
    // One strength for three ingredients: not paired.
    { brand: 'Neozep', ingredients: ['phenylephrine', 'chlorphenamine', 'paracetamol'], presentations: [{ label: '500 mg Tablet', dosageForm: 'tablet', route: 'oral', strengths: null }] },
  ]);
  assert.strictEqual(counts.rows, 5);
  assert.strictEqual(counts.single, 1);
  assert.strictEqual(counts.combination, 1);
  assert.strictEqual(counts['no brand'], 1);
  assert.strictEqual(counts['export only'], 1);
  assert.strictEqual(counts.expired, 1);
});

test('a candidate carries its registration as the register wrote it, absent fields null', () => {
  const leaflets = [{ version: 'PI_01', link: 'https://drive.google.com/file/d/x/view' }];
  const { candidates } = productCandidates([row({
    reg: 'DR-3745', brand: 'Coumadin', generic: 'Warfarin Sodium', form: '5 mg Tablet',
    issued: '2025-05-25', expires: '2031-08-23', app: 'Renewal',
    manufacturer: 'Taro Pharmaceutical Industries Ltd.', madeIn: 'Israel',
    importer: 'A. Menarini Philippines, Inc.', distributor: null, trader: null,
    packaging: 'HDPE Bottle (with Polypropylene Cap) x 100’s', category: 'Anticoagulant', leaflets,
  })], HARVESTED);
  assert.deepStrictEqual(candidates[0].registrations, [{
    ref: 'DR-3745', kind: 'fda-ph', presentation: '5 mg Tablet', issued: '2025-05-25', expires: '2031-08-23', application: 'Renewal',
    manufacturer: 'Taro Pharmaceutical Industries Ltd.', manufacturerCountry: 'Israel',
    importer: 'A. Menarini Philippines, Inc.', distributor: null, trader: null,
    packaging: 'HDPE Bottle (with Polypropylene Cap) x 100’s', leaflets, asOf: HARVESTED,
  }]);
  // A row from before the re-harvest has none of the new fields.
  const [old] = productCandidates([row()], HARVESTED).candidates;
  assert.deepStrictEqual(old.registrations, [{
    ref: 'DR-1', kind: 'fda-ph', presentation: '500 mg Tablet', issued: '2024-01-01', expires: '2030-01-01', application: 'Renewal',
    manufacturer: null, manufacturerCountry: null, importer: null, distributor: null, trader: null,
    packaging: null, leaflets: null, asOf: HARVESTED,
  }]);
});

test('a Philippine combination carries its strengths in register order', () => {
  const { candidates } = productCandidates([
    row({ brand: 'Neozep', generic: 'Phenylephrine Hydrochloride + Chlorphenamine Maleate + Paracetamol', form: '10 mg/ 2 mg/ 500 mg Tablet' }),
  ], HARVESTED);
  assert.deepStrictEqual(candidates[0].ingredients, ['phenylephrine', 'chlorphenamine', 'paracetamol']);
  assert.deepStrictEqual(candidates[0].presentations[0].strengths, ['10 mg', '2 mg', '500 mg']);
});

test('a Philippine part that a correction expands or a repeat merges leaves strengths null', () => {
  const strengths = (generic, form) => productCandidates([row({ brand: 'Xyz', generic, form })], HARVESTED)
    .candidates[0].presentations[0].strengths;
  // "Co-amoxiclav" is one register part and two ingredients: the strengths cannot be aligned.
  assert.strictEqual(strengths('Co-amoxiclav', '875 mg/125 mg Tablet'), null);
  // Two parts that name one ingredient merge into one key.
  assert.strictEqual(strengths('Paracetamol + Paracetamol', '500 mg/500 mg Tablet'), null);
  // The same shapes, aligned, are paired.
  assert.deepStrictEqual(strengths('Amoxicillin + Clavulanic Acid', '875 mg/125 mg Tablet'), ['875 mg', '125 mg']);
});

test('a registration whose strength order contradicts its ingredients is left unpaired', () => {
  // Saphdecon is "Phenylpropanolamine + Paracetamol" at "500mg/25 mg": the register lists the
  // strengths in the reverse of its ingredient order, and pairing by position would give
  // paracetamol 25 mg and phenylpropanolamine 500 mg.
  const saphdecon = { brand: 'Saphdecon', generic: 'Phenylpropanolamine + Paracetamol', form: '500mg/25 mg Tablet' };
  const strengths = (over) => productCandidates([row({ ...saphdecon, ...over })], HARVESTED)
    .candidates[0].presentations[0].strengths;
  assert.strictEqual(strengths({ reg: 'DRP-13874' }), null);
  // The same text under any other registration is paired as written.
  assert.deepStrictEqual(strengths({ reg: 'DRP-1' }), ['500 mg', '25 mg']);
});

test('a Philippine combination keeps its pairing only when another source confirms it or all strengths are equal', () => {
  const pr = (label, strengths) => ({ label, strengths: strengths && strengths.map(([drugId, strength]) => ({ drugId, strength })) });
  const products = [
    // Saphrefen-Plus: "Ibuprofen + Paracetamol" at "325 mg/200 mg", by position ibuprofen 325 mg.
    { brand: 'Saphrefen-Plus', drugIds: [14, 867], presentations: [pr('325 mg/200 mg Capsule', [[867, '325 mg'], [14, '200 mg']])] },
    // Decolgen, confirmed by Singapore in another order and another spelling of one amount.
    { brand: 'Decolgen', drugIds: [14, 354, 1410], presentations: [pr('10 mg/2 mg/500 mg Tablet', [[1410, '10 mg'], [354, '2 mg'], [14, '500 mg']])] },
    // All equal: position cannot matter.
    { brand: 'Clopel-A', drugIds: [20, 404], presentations: [pr('75 mg/75 mg Capsule', [[404, '75 mg'], [20, '75.0 mg']])] },
    // A single is never touched, confirmed or not.
    { brand: 'Biogesic', drugIds: [14], presentations: [pr('500 mg Tablet', [[14, '500 mg']])] },
  ];
  const confirmed = new Set([pairingKey([{ drugId: 14, strength: '500.0 mg' }, { drugId: 354, strength: '2 mg' }, { drugId: 1410, strength: '10 mg' }])]);
  const { products: out, counts } = confirmPairings(products, confirmed);
  const strengthsOf = (brand) => out.find((p) => p.brand === brand).presentations[0].strengths;
  assert.strictEqual(strengthsOf('Saphrefen-Plus'), null);
  assert.deepStrictEqual(strengthsOf('Decolgen'), products[1].presentations[0].strengths);
  assert.deepStrictEqual(strengthsOf('Clopel-A'), products[2].presentations[0].strengths);
  assert.deepStrictEqual(strengthsOf('Biogesic'), products[3].presentations[0].strengths);
  assert.deepStrictEqual(counts, { confirmed: 1, equal: 1, unconfirmed: 1 });
  // The same ingredients and amounts on the other drugs are not a confirmation.
  const swapped = new Set([pairingKey([{ drugId: 867, strength: '200 mg' }, { drugId: 14, strength: '325 mg' }])]);
  assert.strictEqual(confirmPairings([products[0]], swapped).products[0].presentations[0].strengths, null);
  const right = new Set([pairingKey([{ drugId: 867, strength: '325 mg' }, { drugId: 14, strength: '200 mg' }])]);
  assert.notStrictEqual(confirmPairings([products[0]], right).products[0].presentations[0].strengths, null);
});

test('supply classes come from single-ingredient registrations only, branded or not', () => {
  const { statuses, unknown } = supplyStatuses([
    row({ reg: 'DR-1' }),
    row({ reg: 'DR-2', brand: 'Unbranded', generic: 'Warfarin Sodium', classification: 'Prescription Drug (Rx)' }),
    row({ reg: 'DR-3', brand: 'Neozep', generic: 'Phenylephrine HCl + Chlorphenamine Maleate + Paracetamol' }),
    row({ reg: 'DR-4 (For Export Only)', generic: 'Ibuprofen', classification: 'Prescription Drug (Rx)' }),
    row({ reg: 'DR-5', generic: 'Morphine Sulfate', classification: 'Dangerous Drug' }),
  ], HARVESTED);
  assert.deepStrictEqual([...statuses.keys()].sort(), ['paracetamol', 'warfarin']);
  assert.deepStrictEqual([...statuses.get('paracetamol')], ['otc']);
  assert.deepStrictEqual([...statuses.get('warfarin')], ['rx']);
  assert.deepStrictEqual([...unknown], [['Dangerous Drug', 1]]);
});

test('every correction is a final name, and differs from its key', () => {
  for (const [key, value] of Object.entries(CORRECTIONS)) {
    assert.notStrictEqual(key, value);
    for (const part of value.split(' + ')) {
      assert.ok(part, `${key}: empty part`);
      assert.strictEqual(normaliseIngredient(part), part, `${key} -> ${value}`);
    }
  }
});

test('a substance named in "(as …)" is never reduced to the element it is counted as', () => {
  // "Iodine (as Iohexol)" states a contrast agent's iodine content: the medicine is iohexol,
  // and storing it as Iodine turned Iohexol + Metformin, graded Major, into an all-clear.
  const ids = { iohexol: [7], iodine: [3], 'sodium valproate': [5], 'valproic acid': [5] };
  const drugsNamed = (n) => new Set(ids[n] ?? []);
  assert.deepStrictEqual(ingredientsOf(row({ generic: 'Iodine (as Iohexol)' }), { drugsNamed }), ['iodine iohexol']);
  assert.deepStrictEqual(ingredientsOf(row({ generic: 'Valproic Acid (as Sodium Valproate)' }), { drugsNamed }), ['valproic acid']);
  assert.deepStrictEqual(ingredientsOf(row({ generic: 'Salbutamol (as sulfate)' }), { drugsNamed }), ['salbutamol']);
});

test('a compound named in "(as …)" after its own element is that compound', () => {
  // "Iron (as Iron Sucrose)": the register counts the iron, and the medicine is iron sucrose.
  const ids = { 'iron sucrose': [1], iron: [2], iohexol: [7], iodine: [3] };
  const drugsNamed = (n) => new Set(ids[n] ?? []);
  assert.deepStrictEqual(ingredientsOf(row({ generic: 'Iron (as Iron Sucrose)' }), { drugsNamed }), ['iron sucrose']);
  assert.deepStrictEqual(ingredientsOf(row({ generic: 'Iodine (as Iohexol)' }), { drugsNamed }), ['iodine iohexol']);
  assert.deepStrictEqual(ingredientsOf(row({ generic: 'Glucosamine Sulfate (as sodium chloride)' }), { drugsNamed }), ['glucosamine']);
});

test("the iron salts and Neozep's paracetamol are named as RxNorm names them", () => {
  // Each checked on 2026-10-24: RxNorm's exact match for the register's text is the target.
  const isSaltStem = (n) => n === 'iron';
  const key = (generic) => ingredientsOf(row({ generic }), { isSaltStem });
  assert.deepStrictEqual(key('Iron (as Ferric Hydroxide Sucrose Complex)'), ['iron sucrose']);
  assert.deepStrictEqual(key('Iron (as Ferric Carboxymaltose)'), ['ferric carboxymaltose']);
  assert.deepStrictEqual(key('N-Acetyl-P-Aminophenol + Salicylamide'), ['acetaminophen', 'salicylamide']);
  // An iron salt DDInter does not hold is held back, never reduced to Iron.
  assert.deepStrictEqual(key('Iron [equivalent to 250 mg Ferrous Sulfate (Dried)]'), ['iron 250 mg ferrous sulfate']);
});

test("the website's new drugs are reached by the register's own spellings", () => {
  const key = (generic) => ingredientsOf(row({ generic }));
  assert.deepStrictEqual(key('Povidone Iodine'), ['povidone-iodine']);
  assert.deepStrictEqual(key('Coenzyme Q10'), ['ubidecarenone']);
  assert.deepStrictEqual(key('Dapagliflozin Metformin'), ['dapagliflozin', 'metformin']);
});

test('Omeprazole (as sodium) is not a brand', () => {
  // A brand that reads as the row's own ingredient is the generic name, not a trade name.
  const { candidates, counts } = productCandidates([
    row({ reg: 'DR-1', brand: 'Omeprazole (as sodium)', generic: 'Omeprazole (as sodium)' }),
    row({ reg: 'DR-2', brand: 'Losec', generic: 'Omeprazole (as sodium)' }),
  ], HARVESTED);
  assert.deepStrictEqual(candidates.map((c) => c.brand), ['Losec']);
  assert.strictEqual(counts['no brand'], 1);
});

test('130/0.4 stays inside one ingredient', () => {
  // A "/" between two numbers is a strength or a grade, never a second ingredient: splitting
  // "Hydroxyethyl Starch 130/0.4" left a key "0 4" on the held-back list.
  const keys = ingredientsOf(row({ generic: 'Hydroxyethyl Starch 130/0.4 + Sodium Chloride' }));
  assert.strictEqual(keys.length, 2);
  assert.ok(!keys.includes('0 4'), keys.join(', '));
  assert.deepStrictEqual(ingredientsOf(row({ generic: 'Hydroxyethyl Starch (200 / 0.5) + Sodium Chloride' })).length, 2);
  // Nor is the "/" of w/v: it left a key "v" for Precedex Premix.
  assert.ok(!ingredientsOf(row({ generic: 'Dexmedetomidine (as hydrochloride) in 0.9% w/v Sodium Chloride' })).includes('v'));
  // A "/" between names still splits.
  assert.deepStrictEqual(ingredientsOf(row({ generic: 'Paracetamol/Phenylephrine' })), ['paracetamol', 'phenylephrine']);
});

test('a hydrate is not a different salt', () => {
  // DDInter holds Mometasone furoate as its own drug, so the salt is kept; the water of
  // crystallisation is not part of it.
  const isSaltStem = (n) => n === 'mometasone';
  for (const generic of ['Mometasone furoate (as monohydrate)', 'Mometasone Furoate(As Monohydrate)', 'Mometasone Furoate']) {
    assert.deepStrictEqual(ingredientsOf(row({ generic }), { isSaltStem }), ['mometasone furoate'], generic);
  }
});

test('"For Export Use Only" is export only too', () => {
  assert.strictEqual(skipReason(row({ reg: 'DR-XY47971 (For Export Use Only)' }), HARVESTED), 'export only');
});
