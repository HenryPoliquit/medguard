// The lists and records: everything MedGuard holds about a medicine beyond its interactions.
// A model relays whichever words it is handed, so these pin the words as well as the facts:
// a list says it is no ranking and no list of alternatives, and nothing here reads as a choice.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { stubClient, failingClient, connect } from './helper.js';
import { MODIFIED_RELEASE } from '../src/server.js';

const ask = async (stub, name, args) => {
  const client = await connect(stub);
  const res = await client.callTool({ name, arguments: args });
  await client.close();
  return { res, text: res.content[0].text };
};

const pres = (label, country, dosage_form, route, strength) => ({
  label, country, dosage_form, route, strengths: strength ? [{ ingredient: 'x', strength }] : null,
});

const section = (over = {}) => ({
  section: null,
  drugName: 'Acetaminophen',
  formulary: true,
  countries: [
    {
      country: 'PH', supply: ['otc'], singles: 3, combinations: 1,
      brands: [
        { product_id: 12, brand: 'Aeknil', presentations: [pres('325 mg Tablet', 'PH', 'tablet', 'oral', '325 mg'), pres('125 mg/5 mL Syrup', 'PH', 'syrup', null, '125 mg/5 mL')] },
        { product_id: 11, brand: 'Biogesic', presentations: [pres('500 mg Tablet', 'PH', 'tablet', 'oral', '500 mg'), pres('500mg tablet', 'PH', 'tablet', 'oral', '500 mg')] },
        { product_id: 13, brand: 'Tempra', presentations: [pres('650 mg Extended-Release Tablet', 'PH', 'tablet', 'oral', '650 mg'), pres('Something unread', 'PH', null, null, null)] },
      ],
      combos: [{ product_id: 21, brand: 'Neozep', others: ['Chlorphenamine', 'Phenylephrine'] }],
    },
    { country: 'SG', supply: ['pharmacy', 'general'], singles: 0, combinations: 0, brands: [], combos: [] },
    { country: 'US', supply: [], singles: 1, combinations: 0, brands: [{ product_id: 31, brand: 'Tylenol', presentations: [pres('Tylenol 500 MG Oral Tablet', 'US', 'tablet', 'oral', '500 mg')] }], combos: [] },
  ],
  ...over,
});

const MEDICINE = {
  slug: 'acetaminophen',
  name: 'Acetaminophen',
  phName: 'Paracetamol',
  aliases: ['Paracetamol'],
  classes: [{ atc_code: 'N02BE', class_name: 'Anilides' }],
  formulary: true,
  formularyRecord: { editions: [{ source: 'pndf-2022-11', label: 'November 2022' }, { source: 'pndf', label: 'September 2026' }], added: null },
  usBoxedWarning: null,
  requested: null,
  sections: [section()],
};

// ---------- a class ----------

const CLASS = {
  atc_code: 'M01AE',
  total: 8,
  drugs: [
    { drug_id: 1, drug_name: 'Ibuprofen', generic_name: 'ibuprofen', atc_code: 'M01AE', class_name: 'Propionic acid derivatives' },
    { drug_id: 2, drug_name: 'Naproxen', generic_name: 'naproxen', atc_code: 'M01AE', class_name: 'Propionic acid derivatives' },
  ],
};

test('a class lists its medicines, says how many and how to see more', async () => {
  const { text } = await ask(stubClient({ classList: CLASS }), 'listClassMembers', { atc: 'M01AE', limit: 2 });
  assert.match(text, /M01AE Propionic acid derivatives: Ibuprofen, Naproxen/);
  assert.match(text, /Showing 2 of 8/);
  assert.match(text, /use offset 2 for more/);
});

test('a class list says it is no ranking and no list of alternatives', async () => {
  const { text } = await ask(stubClient({ classList: CLASS }), 'listClassMembers', { atc: 'M01AE' });
  assert.match(text, /not a ranking/i);
  assert.match(text, /does not make medicines interchangeable/);
});

test('a class list passes the country through and names it', async () => {
  const stub = stubClient({ classList: CLASS });
  const { text } = await ask(stub, 'listClassMembers', { atc: 'M01AE', country: 'PH' });
  assert.deepEqual(stub.calls[0], ['listClass', 'M01AE', { country: 'PH', limit: 50, offset: 0 }]);
  assert.match(text, /with a product on file in the Philippines/);
});

test('a prefix groups its medicines by class', async () => {
  const classList = {
    atc_code: 'N02B',
    total: 2,
    drugs: [
      { drug_id: 1, drug_name: 'Acetaminophen', atc_code: 'N02BE', class_name: 'Anilides' },
      { drug_id: 2, drug_name: 'Gabapentin', atc_code: 'N02BF', class_name: 'Gabapentinoids' },
    ],
  };
  const { text } = await ask(stubClient({ classList }), 'listClassMembers', { atc: 'N02B' });
  assert.match(text, /N02BE Anilides: Acetaminophen\. N02BF Gabapentinoids: Gabapentin/);
});

test('a class with nothing in a country says so, and never that the class is missing', async () => {
  const { text } = await ask(stubClient({ classList: { atc_code: 'M01AE', total: 0, drugs: [] } }), 'listClassMembers', { atc: 'M01AE', country: 'SG' });
  assert.match(text, /No medicine under M01AE has a product on file in Singapore/);
});

test('a class not on file says so', async () => {
  const { text, res } = await ask(stubClient({}), 'listClassMembers', { atc: 'ZZ99' });
  assert.match(text, /No class on file for ATC code ZZ99/);
  assert.ok(!res.isError);
});

// ---------- a body system ----------

const LIST = {
  data: [
    { slug: 'acetaminophen', name: 'Acetaminophen', phName: 'Paracetamol', aliases: ['Paracetamol'], className: 'Anilides', classAtc: 'N02BE', formulary: true, singles: 414, combinations: 371 },
    { slug: 'alprazolam', name: 'Alprazolam', phName: null, aliases: [], className: 'Benzodiazepine derivatives', classAtc: 'N05BA', formulary: true, singles: 11, combinations: 0 },
  ],
  total: 105,
  counts: { ALL: 282, PH: 105, SG: 112, US: 188 },
};

test('a body system lists its medicines by name, with the total', async () => {
  const stub = stubClient({ medicineList: LIST });
  const { text } = await ask(stub, 'listMedicines', { bodySystem: 'N', country: 'PH' });
  assert.deepEqual(stub.calls[0], ['listMedicines', { group: 'N', country: 'PH', letter: undefined, limit: 50, offset: 0 }]);
  assert.match(text, /Nervous system, Philippines: 105 medicine/);
  assert.match(text, /Paracetamol \(Acetaminophen; Anilides, N02BE\)/);
  assert.match(text, /Alprazolam \(Benzodiazepine derivatives, N05BA\)/);
  assert.match(text, /use offset 2 for more/);
});

test('a body system says one medicine is filed once, and is no ranking', async () => {
  const { text } = await ask(stubClient({ medicineList: LIST }), 'listMedicines', { bodySystem: 'N' });
  assert.match(text, /filed under one body system/);
  assert.match(text, /not a ranking/i);
});

// Counted products would read as popularity, which is exactly the ranking this must not imply.
test('a medicine list never hands the model product counts', async () => {
  const { text, res } = await ask(stubClient({ medicineList: LIST }), 'listMedicines', { bodySystem: 'N' });
  assert.doesNotMatch(text, /414/);
  assert.doesNotMatch(JSON.stringify(res.structuredContent), /414|singles/);
});

// ---------- one medicine's record ----------

test('a record reads each form once, however the register spelt it', async () => {
  const { text } = await ask(stubClient({ medicine: MEDICINE }), 'getMedicineRecord', { name: 'paracetamol' });
  assert.match(text, /tablet \(oral\): 325 mg, 500 mg/);
  assert.match(text, /syrup: 125 mg\/5 mL/);
});

test('a modified release is never filed under a plain strength', async () => {
  const { text } = await ask(stubClient({ medicine: MEDICINE }), 'getMedicineRecord', { name: 'paracetamol' });
  assert.doesNotMatch(text, /tablet \(oral\): [^;.]*650 mg/);
  assert.match(text, /650 mg Extended-Release Tablet/);
  assert.match(text, /Something unread/);
});

test('a brand that names a modified release keeps its strengths as written', async () => {
  const medicine = {
    ...MEDICINE,
    sections: [section({
      countries: [{
        country: 'SG', supply: [], singles: 1, combinations: 0, combos: [],
        brands: [{ product_id: 1, brand: 'Tegretol CR 200', presentations: [pres('200 mg tablet, film coated', 'SG', 'tablet', 'oral', '200 mg')] }],
      }],
    })],
  };
  const { text } = await ask(stubClient({ medicine }), 'getMedicineRecord', { name: 'carbamazepine' });
  assert.doesNotMatch(text, /tablet \(oral\): 200 mg/);
  assert.match(text, /200 mg tablet, film coated/);
});

test("the one modified-release word list is the website's", () => {
  const site = fs.readFileSync(new URL('../../medguard/src/util/presentation.js', import.meta.url), 'utf8');
  const theirs = /const MODIFIED_RELEASE = \/(.+)\/i\r?\n/.exec(site)[1];
  assert.equal(MODIFIED_RELEASE.source, theirs);
});

test('a record says each country in its own words, and never registered for the US', async () => {
  const { text } = await ask(stubClient({ medicine: MEDICINE }), 'getMedicineRecord', { name: 'paracetamol' });
  assert.match(text, /Philippines: Over-the-counter/);
  assert.match(text, /Singapore: varies by preparation: Pharmacy only, General sale/);
  assert.match(text, /United States: none on file/);
  assert.match(text, /Philippines, registered: 3 product\(s\) with it alone and 1 combination\(s\) containing it/);
  assert.match(text, /Singapore: no products on file/);
  assert.match(text, /United States, sold: 1 product/);
  assert.doesNotMatch(text, /United States, registered/);
});

test('a record can keep to one country', async () => {
  const { text } = await ask(stubClient({ medicine: MEDICINE }), 'getMedicineRecord', { name: 'paracetamol', country: 'PH' });
  assert.match(text, /Philippines, registered/);
  assert.doesNotMatch(text, /United States/);
  assert.doesNotMatch(text, /Singapore/);
});

test('a record gives the formulary what the documents show', async () => {
  const both = await ask(stubClient({ medicine: MEDICINE }), 'getMedicineRecord', { name: 'x' });
  assert.match(both.text, /Listed in the Philippine National Drug Formulary in November 2022 and in September 2026/);

  const added = { ...MEDICINE, formularyRecord: { editions: [], added: { circular: 'DC 2023-0169', issued: '2023-04-11', url: 'u' } } };
  const circular = await ask(stubClient({ medicine: added }), 'getMedicineRecord', { name: 'x' });
  assert.match(circular.text, /Added to the Philippine National Drug Formulary by DOH Department Circular 2023-0169, dated 2023-04-11/);

  const none = await ask(stubClient({ medicine: { ...MEDICINE, formulary: false } }), 'getMedicineRecord', { name: 'x' });
  assert.match(none.text, /does not mean it is unlisted/);
  assert.doesNotMatch(none.text, /removed|discontinued|delisted/i);
});

test('a boxed warning is quoted as published, and says it is the US label', async () => {
  const medicine = { ...MEDICINE, usBoxedWarning: { setId: 'abc', effective: '2024-01-02', text: 'WARNING: BLEEDING RISK.' } };
  const { text } = await ask(stubClient({ medicine }), 'getMedicineRecord', { name: 'warfarin' });
  assert.match(text, /WARNING: BLEEDING RISK\./);
  assert.match(text, /From the US prescribing label \(FDA\)\. Labels in the Philippines and Singapore may differ\./);
  assert.match(text, /2024-01-02/);
});

test('no boxed warning is not a statement that none exists', async () => {
  const { text } = await ask(stubClient({ medicine: MEDICINE }), 'getMedicineRecord', { name: 'x' });
  assert.match(text, /No US boxed warning on file/);
});

test('a medicine by route reads the supply class once, for the whole medicine', async () => {
  const medicine = {
    ...MEDICINE,
    name: 'Hydrocortisone',
    phName: null,
    sections: [section({ drugName: 'Hydrocortisone' }), section({
      section: 'topical', drugName: 'Hydrocortisone (topical)', formulary: true,
      countries: [{ country: 'PH', supply: [], singles: 2, combinations: 0, combos: [], brands: [] }],
    })],
  };
  const { text } = await ask(stubClient({ medicine }), 'getMedicineRecord', { name: 'hydrocortisone' });
  assert.equal(text.match(/Philippines: Over-the-counter/g).length, 1);
  assert.match(text, /Other forms:/);
  assert.match(text, /Topical \(listed in the formulary\):/);
});

test('a record sends the model its findings, not every brand', async () => {
  const { res } = await ask(stubClient({ medicine: MEDICINE }), 'getMedicineRecord', { name: 'x' });
  assert.doesNotMatch(JSON.stringify(res.structuredContent), /Biogesic|product_id/);
});

test('a brand is not a medicine: the answer says how to find its record', async () => {
  const { text, res } = await ask(stubClient({}), 'getMedicineRecord', { name: 'Biogesic' });
  assert.match(text, /No medicine named "Biogesic"/);
  assert.match(text, /searchDrugs/);
  assert.ok(!res.isError);
});

// ---------- brands ----------

test('brands come whole, alphabetically, with their products and country', async () => {
  const { text } = await ask(stubClient({ medicine: MEDICINE }), 'listBrands', { name: 'paracetamol', country: 'PH' });
  assert.match(text, /Paracetamol \(Acetaminophen\), Philippines: 3 registered product\(s\) with it alone/);
  assert.match(text, /Aeknil \[PH; product 12\]; Biogesic \[PH; product 11\]; Tempra \[PH; product 13\]/);
  assert.match(text, /not a ranking/i);
});

test('brands page, and a capped page says so', async () => {
  const { text } = await ask(stubClient({ medicine: MEDICINE }), 'listBrands', { name: 'paracetamol', country: 'PH', limit: 1, offset: 1 });
  assert.match(text, /Showing 1 of 3, from offset 1; use offset 2 for more/);
  assert.match(text, /Biogesic/);
  assert.doesNotMatch(text, /Aeknil|Tempra/);
});

test('combinations list what else they hold', async () => {
  const { text } = await ask(stubClient({ medicine: MEDICINE }), 'listBrands', { name: 'paracetamol', country: 'PH', combinations: true });
  assert.match(text, /1 registered combination\(s\) containing it/);
  assert.match(text, /Neozep \[PH; product 21\] with Chlorphenamine and Phenylephrine/);
});

test('US brands are sold, not registered', async () => {
  const { text } = await ask(stubClient({ medicine: MEDICINE }), 'listBrands', { name: 'paracetamol', country: 'US' });
  assert.match(text, /United States: 1 sold product/);
  assert.doesNotMatch(text, /registered/);
});

test('a route section is named beside its brand, and a product in two sections counts once', async () => {
  const brand = { product_id: 41, brand: 'Betnovate', presentations: [] };
  const medicine = {
    ...MEDICINE,
    phName: null,
    name: 'Betamethasone',
    sections: [
      section({ countries: [{ country: 'PH', supply: [], singles: 1, combinations: 0, combos: [], brands: [{ ...brand, product_id: 42, brand: 'Celestone' }] }] }),
      section({ section: 'topical', countries: [{ country: 'PH', supply: [], singles: 1, combinations: 0, combos: [], brands: [brand] }] }),
      section({ section: 'otic', countries: [{ country: 'PH', supply: [], singles: 1, combinations: 0, combos: [], brands: [brand] }] }),
    ],
  };
  const { text } = await ask(stubClient({ medicine }), 'listBrands', { name: 'betamethasone', country: 'PH' });
  assert.match(text, /2 registered product/);
  assert.match(text, /Betnovate \[PH; product 41\] \(topical\); Celestone \[PH; product 42\]/);
});

test('none on file reads as none on file', async () => {
  const { text } = await ask(stubClient({ medicine: MEDICINE }), 'listBrands', { name: 'paracetamol', country: 'SG' });
  assert.match(text, /no products with it alone on file in Singapore/);
});

// ---------- one product's record ----------

const PRODUCT = {
  kind: 'drug',
  brand: 'Biogesic',
  productId: 28928,
  countryCodes: ['PH', 'SG'],
  ingredients: [{ drugName: 'Acetaminophen', genericName: 'acetaminophen', phName: 'Paracetamol', className: 'Anilides', classAtc: 'N02BE' }],
  presentations: [pres('500 mg Tablet', 'PH', 'tablet', 'oral', '500 mg'), pres('500 mg && 65 mg Tablet', 'SG', 'tablet', 'oral', null)],
  registrations: [
    { ref: 'DR-153', kind: 'fda-ph', presentation: '500 mg Tablet', holder: null, manufacturer: 'UNILAB, Inc.', manufacturerCountry: 'Philippines', importer: null, distributor: null, trader: null, packaging: 'Blister (Box of 10s)', issued: '2023-01-05', expires: '2028-04-02', application: 'Renewal', leaflets: [{ version: 'PI_1', link: 'https://example.org/pi.pdf' }, { version: 'bad', link: 'javascript:alert(1)' }] },
    { ref: 'SIN123', kind: 'hsa', presentation: '500 mg tablet', holder: 'A Holder', manufacturer: 'A Maker', manufacturerCountry: 'Singapore', importer: null, distributor: null, trader: null, packaging: null, issued: '2020-02-03', expires: null, application: null, leaflets: null },
  ],
  registerDate: '2026-10-30',
  sameBrand: [{ productId: 7, countryCodes: ['US'], ingredients: ['Caffeine'] }],
  usLabel: null,
  formularies: ['pndf', 'pndf-2022-11'],
};

test("a product's record is each register's own words, leaving out what it does not state", async () => {
  const { text } = await ask(stubClient({ product: PRODUCT }), 'getProductRecord', { productId: 28928 });
  assert.match(text, /Biogesic \[PH, SG; product 28928\] contains Paracetamol \(Acetaminophen; Anilides, N02BE\)/);
  assert.match(text, /Philippine FDA registration DR-153 \(as of 2026-10-30\): 500 mg Tablet; manufacturer UNILAB, Inc\., Philippines; packaging Blister \(Box of 10s\); issued 2023-01-05; expires 2028-04-02; application Renewal/);
  assert.match(text, /Singapore licence SIN123: 500 mg tablet; holder A Holder/);
  assert.doesNotMatch(text, /importer|trader|null/);
});

test('a leaflet link must be https', async () => {
  const { text } = await ask(stubClient({ product: PRODUCT }), 'getProductRecord', { productId: 1 });
  assert.match(text, /https:\/\/example\.org\/pi\.pdf/);
  assert.doesNotMatch(text, /javascript:/);
});

test("HSA's delimiter never reaches the reader", async () => {
  const { text } = await ask(stubClient({ product: PRODUCT }), 'getProductRecord', { productId: 1 });
  assert.match(text, /500 mg \+ 65 mg Tablet/);
  assert.doesNotMatch(text, /&&/);
});

test('another medicine under the same brand is named, with its country', async () => {
  const { text } = await ask(stubClient({ product: PRODUCT }), 'getProductRecord', { productId: 1 });
  assert.match(text, /Also on record under this name: Caffeine \[US; product 7\]/);
});

test('a combination says its strengths read by position', async () => {
  const product = {
    ...PRODUCT,
    ingredients: [
      { drugName: 'Acetaminophen', phName: 'Paracetamol', className: 'Anilides', classAtc: 'N02BE' },
      { drugName: 'Ibuprofen', phName: null, className: 'Propionic acid derivatives', classAtc: 'M01AE' },
    ],
    presentations: [pres('200 mg/325 mg Tablet', 'PH', 'tablet', 'oral', null)],
    registrations: [],
  };
  const { text } = await ask(stubClient({ product }), 'getProductRecord', { productId: 1 });
  assert.match(text, /A strength that names no ingredient is as the register writes it\. Its order may not match the ingredients here\./);
});

test('a US product reads as an RxNorm product with its own label, never a registration', async () => {
  const product = {
    ...PRODUCT,
    brand: 'Zestril',
    countryCodes: ['US'],
    presentations: [],
    registrations: [{ ref: '123', kind: 'rxnorm' }],
    registerDate: null,
    sameBrand: [],
    usLabel: { setId: 'abc', effective: '2024-04-15', boxedWarning: 'WARNING: FETAL TOXICITY.', storage: 'Store at 20-25C.' },
  };
  const { text } = await ask(stubClient({ product }), 'getProductRecord', { productId: 1 });
  assert.match(text, /RxNorm product 123/);
  assert.match(text, /US boxed warning .*WARNING: FETAL TOXICITY\./);
  assert.match(text, /Storage \(US label\): Store at 20-25C\./);
  assert.match(text, /Labels in the Philippines and Singapore may differ/);
  assert.doesNotMatch(text, /registered|registration/i);
});

test('a long record is capped, and says so', async () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ ref: `DR-${i}`, kind: 'fda-ph', presentation: null }));
  const first = await ask(stubClient({ product: { ...PRODUCT, registrations: many } }), 'getProductRecord', { productId: 1 });
  assert.match(first.text, /Showing 10 of 12 records; use offset 10 for more/);
  const second = await ask(stubClient({ product: { ...PRODUCT, registrations: many } }), 'getProductRecord', { productId: 1, offset: 10 });
  assert.match(second.text, /DR-11/);
  assert.doesNotMatch(second.text, /DR-9\b/);
});

test('a product not on file says so', async () => {
  const { text, res } = await ask(stubClient({}), 'getProductRecord', { productId: 999 });
  assert.match(text, /No product on file with id 999/);
  assert.ok(!res.isError);
});

test('the server says it records no uses, and that a list is no choice', async () => {
  const client = await connect(stubClient({}));
  const instructions = client.getInstructions();
  await client.close();
  assert.match(instructions, /records no uses of a medicine/);
  assert.match(instructions, /never a\s+ranking/);
  assert.match(instructions, /not alternatives/);
});

// ---------- failures read as failures ----------

for (const [name, args] of [
  ['listClassMembers', { atc: 'M01AE' }],
  ['listMedicines', { bodySystem: 'N' }],
  ['getMedicineRecord', { name: 'x' }],
  ['listBrands', { name: 'x', country: 'PH' }],
  ['getProductRecord', { productId: 1 }],
]) {
  test(`${name}: an unreachable API is a failure, never an absence`, async () => {
    const { res, text } = await ask(failingClient(), name, args);
    assert.equal(res.isError, true);
    assert.match(text, /No lookup was performed/);
  });
}

test('getDrugInfo points to the whole brand list', async () => {
  const drug = { drug_name: 'Warfarin', generic_name: 'warfarin', classes: [], markets: [{ country: 'PH', brands: ['A'], brand_count: 4, legal_statuses: [] }] };
  const { text } = await ask(stubClient({ drug }), 'getDrugInfo', { name: 'warfarin' });
  assert.match(text, /listBrands/);
});
