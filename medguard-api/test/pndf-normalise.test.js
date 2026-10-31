import { test } from 'node:test';
import assert from 'node:assert';
import {
  tableOf, componentsOf, singleGenerics, matcher, classesToAdd, CORRECTIONS, staleCorrections, routeOfAtc, routeOfPreparation,
  editionName, editionNames, additionRows,
} from '../db/pndf-normalise.js';

test("a preparation's ATC group names the route DDInter's variants are named for", () => {
  // Betamethasone cream D07AC01, Latanoprost + Timolol eye drops S01ED51, codes from the release.
  assert.strictEqual(routeOfAtc('D07AC01'), 'topical');
  assert.strictEqual(routeOfAtc('S01ED51'), 'ophthalmic');
  assert.strictEqual(routeOfAtc('S02AA01'), 'otic');
  assert.strictEqual(routeOfAtc('R01AD08'), 'nasal');
  // Systemic groups, and S03 (eye and ear together), name no single route.
  assert.strictEqual(routeOfAtc('H02AB01'), null);
  assert.strictEqual(routeOfAtc('S03CA01'), null);
  assert.strictEqual(routeOfAtc('R03BA05'), null);
  assert.strictEqual(routeOfAtc(null), null);
});

test("a preparation's route is its ATC group's, else its dosage form's", () => {
  // The release codes fluticasone's "Nasal Aqueous Solution" R03BA05, the inhaled group.
  assert.strictEqual(routeOfPreparation({ ATC: 'R03BA05', 'Dosage Form': 'Nasal Aqueous Solution' }), 'nasal');
  assert.strictEqual(routeOfPreparation({ ATC: 'D07AC01', 'Dosage Form': 'Cream' }), 'topical');
  assert.strictEqual(routeOfPreparation({ ATC: 'R03BA02', 'Dosage Form': 'Respiratory Solution' }), null);
  assert.strictEqual(routeOfPreparation({ ATC: 'J01FF01', 'Dosage Form': 'Capsule' }), 'oral');
});

// Rows copied from the September 2026 release.
const amoxicillin = { s_genID: '031', s_genname: 'Amoxicillin', s_othname: null, so_genname: 'Amoxicillin' };
const clavulanic = { s_genID: '126', s_genname: 'Clavulanic Acid', s_othname: null, so_genname: 'Clavulanic Acid' };
const suxamethonium = {
  s_genID: '553', s_genname: 'Suxamethonium', s_othname: 'Succinylcholine', so_genname: 'Suxamethonium (Succinylcholine)',
};
const salts = [
  { salthy_ID: '055', salt_hydration: 'Potassium Clavulanate' },
  { salthy_ID: '066', salt_hydration: 'Trihydrate' },
];
const generic = (c_genID, RefGen_ID, co_genname, extra = {}) => ({
  c_genID, RefGen_ID, SubMisc_ID: '000000', co_genname, Miscellaneous: null, c_othname: null, Suffix: null,
  c_subgen: null, ...extra,
});
const preparation = (hprodid_short, ATC, name) => ({ hprodid_short, ATC, 'Generic Name': name });

test('a table starts at the row that names its key column, and blank rows are skipped', () => {
  const rows = [
    [null, null], ['PNDF', 'GENLVL1'], [], [null, null],
    ['s_genID', 's_genname'], ['031', 'Amoxicillin'], [null, null], ['126', 'Clavulanic Acid'],
  ];
  assert.deepEqual(tableOf(rows, 's_genID'), [
    { s_genID: '031', s_genname: 'Amoxicillin' },
    { s_genID: '126', s_genname: 'Clavulanic Acid' },
  ]);
  assert.throws(() => tableOf(rows, 'c_genID'), /c_genID/);
});

test('a generic code splits into its ingredients and their salts', () => {
  assert.deepEqual(componentsOf('00310000660126000055x'), [
    { ingredient: 31, salt: 66 },
    { ingredient: 126, salt: 55 },
  ]);
  assert.deepEqual(componentsOf('0344000014x'), [{ ingredient: 344, salt: 14 }]);
  assert.throws(() => componentsOf('0031000066'), /0031000066/, 'no terminator');
  assert.throws(() => componentsOf('003100006x'), /003100006x/, 'not ten characters per ingredient');
});

test('only a generic listed on its own is returned, never the ingredients of a combination', () => {
  // The formulary lists co-amoxiclav, not clavulanic acid. Flagging clavulanic acid as
  // listed would say something the formulary does not.
  const singles = singleGenerics({
    masterlist: [
      preparation('SM0056-01', 'J01CA04', 'Amoxicillin (as Trihydrate)'),
      preparation('SM0056-02', 'J01CA04', 'Amoxicillin (as Trihydrate)'),
      preparation('CM0658-01', 'J01CR02', 'Amoxicillin (as Trihydrate) + Clavulanic Acid (as Potassium Clavulanate) (Co-Amoxiclav)'),
    ],
    generics: [
      generic('SM0056', '0031000066x', 'Amoxicillin (as Trihydrate)'),
      generic('CM0658', '00310000660126000055x', 'Amoxicillin (as Trihydrate) + Clavulanic Acid (as Potassium Clavulanate) (Co-Amoxiclav)'),
      // In genlvl2 but with no preparation in the Masterlist: not listed.
      generic('SM0553', '0553000000x', 'Suxamethonium (Succinylcholine)'),
    ],
    ingredients: [amoxicillin, clavulanic, suxamethonium],
    salts,
  });
  assert.deepEqual(singles, [{
    id: 'SM0056', name: 'Amoxicillin', salt: 'Trihydrate', suffix: null, otherNames: [], atc: ['J01CA04'], routes: [],
  }]);
});

// Release rows that carry a misspelling in each field the import reads.
const propylthiouracyl = { s_genID: '474', s_genname: 'Propylthiouracyl', s_othname: '', so_genname: 'Propylthiouracyl' };
const ceftazidime = { s_genID: '109', s_genname: 'Ceftazidime', s_othname: 'Ceftaxidime', so_genname: 'Ceftazidime (Ceftaxidime)' };
const ketorolac = { s_genID: '324', s_genname: 'Ketorolac', s_othname: '', so_genname: 'Ketorolac' };
const petrolatum = { s_genID: '448', s_genname: 'Petrolatum', s_othname: 'Petroleum', so_genname: 'Petrolatum (Petroleum)' };

test('every name a generic carries is corrected as the release is read', () => {
  const entries = singleGenerics({
    masterlist: [
      preparation('SM0523-01', 'H03BA02', 'Propylthiouracyl'),
      preparation('SM0136-01', 'J01DD02', 'Ceftazidime (Ceftaxidime) (as Pentahydrate)'),
      preparation('SM0366-01', 'M01AB15', 'Ketorolac (as Tromethamol)'),
      preparation('SM0018-01', 'D02AX', 'Petrolatum (Petroleum)'),
    ],
    generics: [
      generic('SM0523', '0474000000x', 'Propylthiouracyl'),
      generic('SM0136', '0109000052x', 'Ceftazidime (Ceftaxidime) (as Pentahydrate)'),
      generic('SM0366', '0324000067x', 'Ketorolac (as Tromethamol)'),
      generic('SM0018', '0448000000x', 'Petrolatum (Petroleum)'),
    ],
    ingredients: [propylthiouracyl, ceftazidime, ketorolac, petrolatum],
    salts: [{ salthy_ID: '052', salt_hydration: 'Pentahydrate' }, { salthy_ID: '067', salt_hydration: 'Tromethamol' }],
  });
  assert.equal(entries[0].name, 'Propylthiouracil');
  assert.deepEqual(entries[1].otherNames, ['Ceftazidime']);
  assert.equal(entries[2].salt, 'Trometamol');
  assert.deepEqual(entries[3].otherNames, ['Petroleum Jelly']);
  // Whole values, not substrings: "Petroleum Jelly" rightly contains "Petroleum".
  const values = entries.flatMap((e) => [e.name, e.salt, ...e.otherNames]);
  for (const wrong of Object.keys(CORRECTIONS)) assert.ok(!values.includes(wrong), `"${wrong}" survived`);
});

test('a correction the release no longer needs is reported', () => {
  assert.deepEqual(
    staleCorrections({ ingredients: [propylthiouracyl], salts: [] }),
    Object.keys(CORRECTIONS).filter((k) => k !== 'Propylthiouracyl')
  );
});

test('a correction the November 2022 list needs is not stale', () => {
  // Its own misspellings, each checked against RxNorm and WHO's ATC index.
  for (const [wrong, right] of [['Anastrazole', 'Anastrozole'], ['Latanoporst', 'Latanoprost'], ['Polymixin B', 'Polymyxin B'], ['benyzylpenicillin', 'benzylpenicillin'], ['tromethamol', 'trometamol']]) {
    assert.equal(CORRECTIONS[wrong], right);
  }
  assert.ok(!staleCorrections({ ingredients: [], salts: [] }, ['Anastrazole']).includes('Anastrazole'));
  assert.ok(staleCorrections({ ingredients: [], salts: [] }, []).includes('Anastrazole'));
});

test('a preparation whose generic is missing from genlvl2 stops the import', () => {
  assert.throws(() => singleGenerics({
    masterlist: [preparation('SM9999-01', 'A01AA01', 'Nothing')], generics: [], ingredients: [], salts,
  }), /SM9999/);
});

// MedGuard rows, shaped as the importer reads them. The route variant has the LOWER id,
// so only the name rule, not row order, can choose the base drug.
const drugs = [
  { drug_id: 1, drug_name: 'Acetaminophen', generic_name: 'acetaminophen', alt_names: ['Paracetamol'] },
  { drug_id: 2, drug_name: 'Dexamethasone (nasal)', generic_name: 'dexamethasone', alt_names: null },
  { drug_id: 3, drug_name: 'Dexamethasone', generic_name: 'dexamethasone', alt_names: null },
  { drug_id: 4, drug_name: 'Lithium carbonate', generic_name: 'lithium carbonate', alt_names: null },
  { drug_id: 5, drug_name: 'Isosorbide', generic_name: 'isosorbide', alt_names: null },
  { drug_id: 6, drug_name: 'Isosorbide mononitrate', generic_name: 'isosorbide mononitrate', alt_names: null },
  { drug_id: 7, drug_name: 'Succinylcholine', generic_name: 'succinylcholine', alt_names: null },
  { drug_id: 8, drug_name: 'Interferon alfa-2b', generic_name: 'interferon alfa-2b', alt_names: null },
  { drug_id: 9, drug_name: 'Propylthiouracil', generic_name: 'propylthiouracil', alt_names: null },
  { drug_id: 10, drug_name: 'Somatotropin', generic_name: 'somatropin', alt_names: null },
  { drug_id: 11, drug_name: 'Hepatitis A Vaccine', generic_name: null, alt_names: null },
  { drug_id: 12, drug_name: 'Abacavir', generic_name: 'abacavir', alt_names: null },
];
const match = matcher(drugs);
const entry = (name, extra = {}) => ({
  id: 'SM0000', name, salt: null, suffix: null, otherNames: [], atc: [], ...extra,
});

test('a PNDF name resolves on a drug name, an alias or a generic', () => {
  assert.equal(match(entry('Paracetamol')), 1);
  assert.equal(match(entry('Abacavir', { salt: 'Sulfate' })), 12, 'a salt the reference data does not name');
});

test('the drug of exactly that name wins over a route variant sharing its generic', () => {
  assert.equal(match(entry('Dexamethasone')), 3);
});

test('a salted entry is matched to its salt form first', () => {
  assert.equal(match(entry('Lithium', { salt: 'Carbonate' })), 4);
});

test('the bare moiety is not used when another salt form of it is a drug of its own', () => {
  // "Isosorbide 5-Mononitrate" is not spelled the way the reference data spells it, and
  // Isosorbide on its own is another DDInter drug: falling back would flag the wrong drug.
  assert.equal(match(entry('Isosorbide', { salt: '5-Mononitrate' })), null);
});

test('spacing and hyphens do not matter, letters do', () => {
  assert.equal(match(entry('Interferon Alfa 2B')), 8);
  assert.equal(match(entry('Somatostatin')), null, 'never a near miss: somatostatin is not somatotropin');
});

test('the other names the PNDF records are tried, and a vaccine with its suffix', () => {
  assert.equal(match(entry('Suxamethonium', { salt: 'Chloride', otherNames: ['Succinylcholine'] })), 7);
  assert.equal(match(entry('Hepatitis A', { suffix: 'Vaccine' })), 11);
});

test('a name nothing matches is null, never a guess', () => {
  assert.equal(match(entry('Lagundi')), null);
});

test('a class is added only to a drug with none, at level 4, under the name the code already has', () => {
  const classNames = new Map([['L04AA', 'Selective immunosuppressants'], ['N05AN', 'Lithium']]);
  const { rows, unnamed } = classesToAdd([
    { drugId: 20, atc: ['L04AA06'] },
    { drugId: 20, atc: ['L04AA06'] }, // a second PNDF entry for the same drug adds nothing
    { drugId: 21, atc: ['N05AN01'] }, // already classed
    { drugId: 22, atc: ['J05AR', 'B05A'] }, // level 4 kept as is; level 3 cannot give a level-4 class
    { drugId: 23, atc: ['V08CA02'] }, // no name on file for the code
  ], new Set([21]), new Map([...classNames, ['J05AR', 'Antivirals for treatment of HIV infections, combinations']]));
  assert.deepEqual(rows, [
    { drugId: 20, code: 'L04AA', name: 'Selective immunosuppressants' },
    { drugId: 22, code: 'J05AR', name: 'Antivirals for treatment of HIV infections, combinations' },
  ]);
  assert.deepEqual(unnamed, ['V08CA']);
});

test('a combination generic keeps its parts, corrected, and is named from them', async () => {
  // On the committed release: CM0658 is co-amoxiclav. The stored name is built from the
  // corrected parts rather than copied from co_genname, which is uncorrected text.
  const { readWorkbook } = await import('../db/xlsx.js');
  const { pndfTables, combinationGenerics, PNDF_FILE } = await import('../db/pndf-normalise.js');
  const tables = pndfTables(readWorkbook(new URL(`../db/data/${PNDF_FILE}`, import.meta.url)));
  const combos = combinationGenerics(tables);
  const coAmoxiclav = combos.find((c) => c.id === 'CM0658');
  assert.deepStrictEqual(coAmoxiclav.parts.map((p) => p.name), ['Amoxicillin', 'Clavulanic Acid']);
  assert.strictEqual(coAmoxiclav.name, 'Amoxicillin + Clavulanic Acid');
  assert.ok(combos.every((c) => c.parts.length > 1));
});

// Each edition's names, as the Formulary page lists them (docs/audit/2026-10-31-formulary-record-spec.md §2).
test('an edition writes a name with its suffix and salt, a combination by its parts', () => {
  assert.strictEqual(editionName({ name: 'Alendronate', salt: 'Sodium', suffix: null }), 'Alendronate (as Sodium)');
  assert.strictEqual(editionName({ name: 'Hepatitis A', salt: null, suffix: 'Vaccine' }), 'Hepatitis A Vaccine');
  assert.strictEqual(
    editionName({ name: 'A + B', parts: [{ name: 'Amoxicillin', salt: null }, { name: 'Clavulanic Acid', salt: 'Potassium' }] }),
    'Amoxicillin + Clavulanic Acid (as Potassium)',
  );
});

test("an edition lists a name once, and a combination with each part's own drug", () => {
  const match = (e) => ({ Amoxicillin: 1, 'Clavulanic Acid': 2 })[e.name] ?? null;
  assert.deepStrictEqual(editionNames([
    { name: 'Amoxicillin', salt: null, suffix: null },
    { name: 'amoxicillin', salt: null, suffix: null },
    { name: 'x', parts: [{ name: 'Amoxicillin', salt: null }, { name: 'Clavulanic Acid', salt: 'Potassium' }] },
    { name: 'Calcium', salt: null, suffix: null },
  ], match), [
    { name: 'Amoxicillin', drugId: 1, parts: null },
    {
      name: 'Amoxicillin + Clavulanic Acid (as Potassium)', drugId: null,
      parts: [{ name: 'Amoxicillin', drugId: 1 }, { name: 'Clavulanic Acid (as Potassium)', drugId: 2 }],
    },
    { name: 'Calcium', drugId: null, parts: null },
  ]);
});

// The circulars' additions (db/data/pndf-changes.json): each must be a name the edition writes,
// and the curator's drug is a check on the drug that name matched, never a second copy.
const EDITION = new Map([
  ['dapagliflozin', { name: 'Dapagliflozin', drugName: 'Dapagliflozin' }],
  ['dabigatran', { name: 'Dabigatran', drugName: null }],
]);

test('a recorded medicine is a name in the edition, with the drug that name matched', () => {
  assert.deepStrictEqual(additionRows([
    { circular: 'DC 2023-0169', added: [{ name: 'dapagliflozin', drug: 'Dapagliflozin' }] },
    { circular: 'DC 2023-0282', added: [{ name: 'Dabigatran', drug: null }] },
  ], EDITION, 'September 2026'), [
    { circular: 'DC 2023-0169', name: 'Dapagliflozin' },
    { circular: 'DC 2023-0282', name: 'Dabigatran' },
  ]);
});

test('a recorded medicine the edition does not name fails the import', () => {
  assert.throws(
    () => additionRows([{ circular: 'DC 2023-0169', added: [{ name: 'Dapaglifozin', drug: 'Dapagliflozin' }] }], EDITION, 'September 2026'),
    /"Dapaglifozin" \(DC 2023-0169\) is not a name in the September 2026 edition/,
  );
});

test('a recorded drug that is not the drug its name matched fails the import', () => {
  assert.throws(
    () => additionRows([{ circular: 'DC 2023-0169', added: [{ name: 'Dapagliflozin', drug: 'Empagliflozin' }] }], EDITION, 'September 2026'),
    /DC 2023-0169: "Dapagliflozin" matched Dapagliflozin, not Empagliflozin/,
  );
  assert.throws(
    () => additionRows([{ circular: 'DC 2023-0282', added: [{ name: 'Dabigatran', drug: 'Dabigatran etexilate' }] }], EDITION, 'September 2026'),
    /DC 2023-0282: "Dabigatran" matched no drug, not Dabigatran etexilate/,
  );
});
