import { test } from 'node:test';
import assert from 'node:assert';
import { rxnormIdentity, searchNames, misdirected } from '../db/pndf-names.js';

// MedGuard drugs as db/pndf-aliases.js builds them: the rxcui from rxnorm-cache.json and
// the level-4 classes from drug_classes. RxNorm ids are real (spec §3) except 5493.
const drugs = [
  { drug_id: 1, drug_name: 'Acyclovir', rxcui: '281', classes: ['J05AB'] },
  { drug_id: 2, drug_name: 'Leucovorin', rxcui: '6313', classes: ['V03AF'] },
  { drug_id: 3, drug_name: 'Hydrocortisone', rxcui: '5492', classes: ['H02AB'] },
  { drug_id: 4, drug_name: 'Hydrocortisone butyrate', rxcui: '103468', classes: ['D07AB'] },
  // The route variant has the LOWER id, so only the name rule can choose the base drug.
  { drug_id: 5, drug_name: 'Conjugated estrogens (topical)', rxcui: '4099', classes: ['G03CA'] },
  { drug_id: 6, drug_name: 'Conjugated estrogens', rxcui: '4099', classes: ['G03CA'] },
  { drug_id: 7, drug_name: 'Medroxyprogesterone acetate', rxcui: '1000112', classes: ['G03AC'] },
  { drug_id: 8, drug_name: 'Asparaginase Erwinia chrysanthemi', rxcui: '1431738', classes: ['L01XX'] },
  { drug_id: 9, drug_name: 'Asparaginase Escherichia coli', rxcui: null, classes: [] },
  { drug_id: 10, drug_name: 'Scopolamine', rxcui: '9601', classes: ['A04AD', 'N05CM', 'S01FA'] },
  { drug_id: 11, drug_name: 'Isosorbide', rxcui: '28004', classes: ['C01DA'] },
  { drug_id: 12, drug_name: 'Isosorbide mononitrate', rxcui: '28004', classes: ['C01DA'] },
  { drug_id: 13, drug_name: 'Edetate calcium disodium anhydrous', rxcui: '1368950', classes: [] },
];
// What RxNorm's exact match returns for each lower-cased name.
const concepts = new Map([
  ['aciclovir', [{ rxcui: '281', tty: 'IN', ingredient: null }]],
  ['calcium folinate', [{ rxcui: '225852', tty: 'PIN', ingredient: '6313' }]],
  ['hydrocortisone sodium succinate', [{ rxcui: '5493', tty: 'PIN', ingredient: '5492' }]],
  ['conjugated estrogen', [{ rxcui: '4099', tty: 'IN', ingredient: null }]],
  ['medroxyprogesterone', [{ rxcui: '6691', tty: 'IN', ingredient: null }]],
  ['asparaginase', [{ rxcui: '1156', tty: 'IN', ingredient: null }]],
  ['hyoscine', [{ rxcui: '9601', tty: 'IN', ingredient: null }]],
  ['isosorbide 5-mononitrate', [{ rxcui: '28004', tty: 'PIN', ingredient: '6057' }]],
  ['sodium calcium edetate', [{ rxcui: '1903', tty: 'PIN', ingredient: '1368950' }]],
]);
// Each ingredient (IN) with its precise ingredients (PINs).
const families = new Map([
  ['6313', new Set(['6313', '225852'])],
  ['5492', new Set(['5492', '103468', '5493'])],
  ['6691', new Set(['6691', '1000112'])],
  ['1156', new Set(['1156', '1431738'])],
  ['6057', new Set(['6057', '28004', '6058'])],
  ['1368950', new Set(['1368950', '1903'])],
]);
const rx = rxnormIdentity({ drugs, concepts, families });
const entry = (name, extra = {}) => ({
  id: 'SM0000', name, salt: null, suffix: null, otherNames: [], atc: [], ...extra,
});

test('a name RxNorm knows as the drug\'s own concept', () => {
  assert.deepEqual(rx.identify(entry('Aciclovir', { atc: ['J05AB01'] })), { drugId: 1, via: 'Aciclovir' });
});

test('a salt is its moiety\'s drug when MedGuard holds only one', () => {
  assert.equal(rx.identify(entry('Calcium Folinate', { atc: ['V03AF03'] })).drugId, 2);
});

test('among a moiety\'s drugs, the one holding the ingredient itself', () => {
  // Hydrocortisone sodium succinate is hydrocortisone; the butyrate is a separate drug.
  assert.equal(rx.identify(entry('Hydrocortisone', { salt: 'Sodium Succinate', atc: ['H02AB09'] })).drugId, 3);
});

test('route variants sharing a concept go to the base drug', () => {
  assert.equal(rx.identify(entry('Conjugated Estrogen', { atc: ['G03CA57'] })).drugId, 6);
});

test('the bare name of a salted generic is never tried', () => {
  // RxNorm knows "medroxyprogesterone", and its family holds the acetate; the enanthate is
  // a different product.
  assert.equal(rx.identify(entry('Medroxyprogesterone', { salt: 'Enanthate', atc: ['G03AC06'] })).drugId, null);
  // Here no other rule would stop it: Isosorbide is a drug in its own right, so it is not
  // a family name, and MedGuard currently files it under the nitrates, so the class agrees.
  const alone = rxnormIdentity({
    drugs: [{ drug_id: 1, drug_name: 'Isosorbide', rxcui: '6057', classes: ['C01DA'] }],
    concepts: new Map([['isosorbide', [{ rxcui: '6057', tty: 'IN', ingredient: null }]]]),
    families: new Map(),
  });
  assert.equal(alone.identify(entry('Isosorbide', { salt: '5-Mononitrate', atc: ['C01DA14'] })).drugId, null);
});

test('a name that begins other drugs\' names is a family, not a drug', () => {
  // Without this rule the moiety step would pick the Erwinia product, the only one of the
  // two with an RxNorm identity.
  const found = rx.identify(entry('Asparaginase', { atc: ['L01XX02'] }));
  assert.equal(found.drugId, null);
  assert.match(found.reason, /family name/);
});

test('the PNDF\'s own class must agree', () => {
  // Hyoscine butylbromide is butylscopolamine (A03BB01), not scopolamine.
  assert.deepEqual(rx.resolves('Hyoscine', entry('Hyoscine', { atc: ['A03BB01'] })), { reason: 'class disagrees' });
});

test('a concept two drugs claim is ambiguous', () => {
  const found = rx.identify(entry('Isosorbide', { salt: '5-Mononitrate', atc: ['C01DA14'] }));
  assert.equal(found.drugId, null);
  assert.match(found.reason, /ambiguous/);
});

test('no class on the drug means no confirmation', () => {
  const found = rx.identify(entry('Sodium Calcium Edetate', { atc: ['V03AB03'] }));
  assert.equal(found.drugId, null);
  assert.match(found.reason, /class disagrees/);
});

// ---------- search names ----------

// resolves() stubbed: RxNorm (with the class check) confirms exactly these names.
const confirms = (table) => (name) => (name in table ? { drugId: table[name] } : { reason: 'no RxNorm route' });

test('a salt form and an other name RxNorm confirms are added, sorted', () => {
  const { names, collisions } = searchNames(
    [{ entry: entry('Amlodipine', { salt: 'Besilate', otherNames: ['Amlodipine Besylate'] }), drugId: 12 }],
    { resolves: confirms({ 'Amlodipine Besylate': 12, 'Amlodipine Besilate': 12 }), known: new Map() }
  );
  assert.deepEqual(names.get(12), ['Amlodipine Besilate', 'Amlodipine Besylate']);
  assert.deepEqual(collisions, []);
});

test('a name the drug already has is not added, whatever its case', () => {
  const { names, collisions } = searchNames(
    [{ entry: entry('Amlodipine', { salt: 'Besilate' }), drugId: 12 }],
    { resolves: confirms({ 'Amlodipine Besilate': 12 }), known: new Map([['amlodipine besilate', new Set([12])]]) }
  );
  assert.equal(names.size, 0);
  assert.deepEqual(collisions, []);
});

test('a name another drug carries is a collision, not an alias', () => {
  const { names, collisions } = searchNames(
    [{ entry: entry('Calcium Folinate'), drugId: 7 }],
    { resolves: confirms({ 'Calcium Folinate': 7 }), known: new Map([['calcium folinate', new Set([99])]]) }
  );
  assert.equal(names.size, 0);
  assert.deepEqual(collisions, [{ name: 'Calcium Folinate', drugId: 7 }]);
});

test('nothing RxNorm does not confirm is added', () => {
  const { names } = searchNames(
    [{ entry: entry('Amlodipine', { salt: 'Camsylate' }), drugId: 12 }],
    { resolves: confirms({}), known: new Map() }
  );
  assert.equal(names.size, 0);
});

test('a vaccine is named with its suffix, never by the disease alone', () => {
  const asked = [];
  searchNames(
    [{ entry: entry('Yellow Fever', { suffix: 'Vaccine' }), drugId: 11 }],
    { resolves: (name) => { asked.push(name); return { reason: 'no RxNorm route' }; }, known: new Map() }
  );
  assert.deepEqual(asked, ['Yellow Fever Vaccine']);
});

test('a name confirmed for two drugs goes to neither', () => {
  const a = entry('Heparin', { id: 'SM0001', salt: 'Sodium' });
  const b = entry('Heparin', { id: 'SM0002', salt: 'Sodium' });
  const { names, collisions } = searchNames(
    [{ entry: a, drugId: 1 }, { entry: b, drugId: 2 }],
    { resolves: (name, e) => ({ drugId: e === a ? 1 : 2 }), known: new Map() }
  );
  assert.equal(names.size, 0);
  assert.deepEqual(collisions, [{ name: 'Heparin Sodium', drugId: 1 }, { name: 'Heparin Sodium', drugId: 2 }]);
});

test('the self-check finds a generic the new names would send elsewhere', () => {
  const kept = entry('Abacavir', { id: 'SM0001' });
  const moved = entry('Lagundi', { id: 'SM0002' });
  const intended = new Map([[kept.id, 3], [moved.id, null]]);
  assert.deepEqual(misdirected([kept, moved], intended, (e) => (e === moved ? 5 : 3)), [moved]);
  assert.deepEqual(misdirected([kept, moved], intended, (e) => (e === moved ? null : 3)), []);
});
