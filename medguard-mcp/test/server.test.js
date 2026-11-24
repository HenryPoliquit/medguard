// Tool-level tests against a stubbed MedGuard REST client.
//
// These are the assertions that moved out of medguard-api when the MCP server became
// its own package. They matter more here, not less: the tools now reach their data
// across a network boundary, so every grounding rule has one more layer to survive.
import { test } from 'node:test';
import assert from 'node:assert';
import {
  stubClient, failingClient, connect, CRITICAL_ROW, CAUTION_ROW,
} from './helper.js';

const KNOWN = ['warfarin', 'acetylsalicylic acid', 'simvastatin'];

test('exposes the ten reference tools', async () => {
  const client = await connect(stubClient({}));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'checkInteraction', 'checkInteractions', 'getDrugInfo', 'getMedicineRecord', 'getProductRecord',
    'listBrands', 'listClassMembers', 'listInteractionsBySeverity', 'listMedicines', 'searchDrugs',
  ]);
  await client.close();
});

test('every tool is annotated read-only with a title', async () => {
  const client = await connect(stubClient({}));
  const { tools } = await client.listTools();
  for (const t of tools) {
    assert.equal(t.annotations?.readOnlyHint, true, `${t.name} must be readOnlyHint`);
    assert.equal(t.annotations?.destructiveHint, false, `${t.name} must not be destructive`);
    assert.ok(t.title, `${t.name} must have a title`); // top-level per the MCP schema
  }
  await client.close();
});

test('server instructions carry the grounding rule', async () => {
  // Read them the way a real client does — off the initialize result. This is the
  // text an agent's system prompt actually receives.
  const client = await connect(stubClient({}));
  const instructions = client.getInstructions();
  assert.match(instructions, /not generated clinical advice/);
  assert.match(instructions, /not in the reference data/);
  await client.close();
});

// ---------- checkInteraction (pair) ----------

test('checkInteraction reports the looked-up severity', async () => {
  const client = await connect(stubClient({ rows: [CRITICAL_ROW], known: KNOWN }));
  const res = await client.callTool({
    name: 'checkInteraction',
    arguments: { drugA: 'Warfarin', drugB: 'Acetylsalicylic acid' },
  });
  assert.match(res.content[0].text, /CRITICAL/);
  assert.match(res.content[0].text, /DDInter level: Major/);
  await client.close();
});

test('checkInteraction reports compatible when both drugs are known and no row exists', async () => {
  const client = await connect(stubClient({ rows: [], known: ['a', 'b'] }));
  const res = await client.callTool({ name: 'checkInteraction', arguments: { drugA: 'A', drugB: 'B' } });
  assert.match(res.content[0].text, /compatible/i);
  await client.close();
});

test('checkInteraction never calls an unrecognised drug compatible', async () => {
  const client = await connect(stubClient({ rows: [], known: ['warfarin'] }));
  const res = await client.callTool({
    name: 'checkInteraction',
    arguments: { drugA: 'Warfarin', drugB: 'Notadrug' },
  });
  const text = res.content[0].text;
  assert.match(text, /not in the reference data/i);
  assert.match(text, /Notadrug/);
  assert.match(text, /NOT a finding of compatibility/);
  assert.equal(/\bcompatible\b/i.test(text), false, 'must not describe an unknown drug as compatible');
  assert.deepEqual(res.structuredContent.unresolved, ['Notadrug']);
  await client.close();
});

test('checkInteraction asks the API for exactly the two drugs given', async () => {
  // There is no pairwise REST endpoint; the pair tool rides on the regimen one.
  const stub = stubClient({ rows: [CRITICAL_ROW], known: KNOWN });
  const client = await connect(stub);
  await client.callTool({
    name: 'checkInteraction',
    arguments: { drugA: 'Warfarin', drugB: 'Acetylsalicylic acid' },
  });
  assert.deepEqual(stub.calls[0], ['checkInteractions', ['Warfarin', 'Acetylsalicylic acid']]);
  await client.close();
});

// ---------- checkInteractions (regimen) ----------

test('checkInteractions summarises a regimen with criticals called out first', async () => {
  const client = await connect(stubClient({ rows: [CRITICAL_ROW, CAUTION_ROW], known: KNOWN }));
  const res = await client.callTool({
    name: 'checkInteractions',
    arguments: { drugs: ['Warfarin', 'Acetylsalicylic acid', 'Simvastatin'] },
  });
  const text = res.content[0].text;
  assert.match(text, /Checked 3 of 3 drugs/);
  assert.match(text, /1 critical, 1 caution/);
  assert.ok(text.indexOf('CRITICAL:') < text.indexOf('CAUTION:'), 'criticals must come first');
  assert.equal(res.structuredContent.criticalCount, 1);
  assert.deepEqual(res.structuredContent.unresolved, []);
  await client.close();
});

test('checkInteractions reports a clean regimen as compatible', async () => {
  const client = await connect(stubClient({ rows: [], known: ['a', 'b'] }));
  const res = await client.callTool({ name: 'checkInteractions', arguments: { drugs: ['A', 'B'] } });
  assert.match(res.content[0].text, /compatible/i);
  await client.close();
});

test('checkInteractions never calls a partially-checked regimen compatible', async () => {
  const client = await connect(stubClient({ rows: [CRITICAL_ROW], known: KNOWN }));
  const res = await client.callTool({
    name: 'checkInteractions',
    arguments: { drugs: ['Warfarin', 'Acetylsalicylic acid', 'Notadrug'] },
  });
  const text = res.content[0].text;
  assert.match(text, /Checked 2 of 3 drugs/);
  assert.match(text, /not in the reference data/i);
  assert.match(text, /Notadrug/);
  assert.equal(/\bcompatible\b/i.test(text), false, 'a partially-checked regimen is not compatible');
  await client.close();
});

test('checkInteractions rejects a single drug and an over-long list', async () => {
  const client = await connect(stubClient({ known: KNOWN }));

  const tooFew = await client.callTool({ name: 'checkInteractions', arguments: { drugs: ['OnlyOne'] } });
  assert.equal(tooFew.isError, true);
  assert.equal(/\bcompatible\b/i.test(tooFew.content[0].text), false);

  const tooMany = await client.callTool({
    name: 'checkInteractions',
    arguments: { drugs: Array.from({ length: 26 }, (_, i) => `Drug${i}`) },
  });
  assert.equal(tooMany.isError, true);

  await client.close();
});

// ---------- searchDrugs ----------

test('searchDrugs maps a brand hit back to its canonical name', async () => {
  const client = await connect(stubClient({
    searchRows: [{ drug_name: 'Acetaminophen', generic_name: 'acetaminophen', matched_brand: 'Panadol' }],
  }));
  const res = await client.callTool({ name: 'searchDrugs', arguments: { q: 'panad' } });
  assert.match(res.content[0].text, /Panadol -> Acetaminophen/);
  assert.equal(res.structuredContent.count, 1);
  await client.close();
});

test('searchDrugs says so when nothing matches', async () => {
  const client = await connect(stubClient({ searchRows: [] }));
  const res = await client.callTool({ name: 'searchDrugs', arguments: { q: 'zzzz' } });
  assert.match(res.content[0].text, /No drug in the reference data matches/);
  await client.close();
});

test('searchDrugs defaults the limit rather than pulling the whole table', async () => {
  const stub = stubClient({ searchRows: [] });
  const client = await connect(stub);
  await client.callTool({ name: 'searchDrugs', arguments: { q: 'war' } });
  assert.deepEqual(stub.calls[0], ['searchDrugs', 'war', 10]);
  await client.close();
});

// ---------- getDrugInfo ----------

test('getDrugInfo renders identity and class tags', async () => {
  const client = await connect(stubClient({
    drug: {
      drug_name: 'Panadol', generic_name: 'acetaminophen',
      brand_names: ['Tylenol', 'Biogesic'],
      classes: [{ atc_code: 'N02BE01', class_name: 'Analgesics' }],
    },
  }));
  const res = await client.callTool({ name: 'getDrugInfo', arguments: { name: 'Panadol' } });
  assert.match(res.content[0].text, /generic: acetaminophen/);
  assert.match(res.content[0].text, /Analgesics \(N02BE01\)/);
  await client.close();
});

test('getDrugInfo says when it shows only some of the brands', async () => {
  const drug = {
    kind: 'drug', drug_name: 'Acetaminophen', generic_name: 'acetaminophen',
    brand_names: ['Biogesic', 'Tylenol'], brand_count: 503, classes: [],
  };
  let client = await connect(stubClient({ drug }));
  let res = await client.callTool({ name: 'getDrugInfo', arguments: { name: 'Acetaminophen' } });
  assert.ok(res.content[0].text.includes('brands: Biogesic, Tylenol (2 of 503; searchDrugs finds any one)'), res.content[0].text);
  await client.close();

  client = await connect(stubClient({ drug: { ...drug, brand_count: 2 } }));
  res = await client.callTool({ name: 'getDrugInfo', arguments: { name: 'Acetaminophen' } });
  assert.ok(res.content[0].text.includes('brands: Biogesic, Tylenol;'), res.content[0].text);
  assert.doesNotMatch(res.content[0].text, /\bof\b/);
  await client.close();
});

test('getDrugInfo turns the API 404 into a plain not-found answer, not an error', async () => {
  const client = await connect(stubClient({ drug: null }));
  const res = await client.callTool({ name: 'getDrugInfo', arguments: { name: 'Notadrug' } });
  assert.notEqual(res.isError, true, 'an absent drug is an answer, not a failure');
  assert.match(res.content[0].text, /No drug found matching/);
  await client.close();
});

// ---------- listInteractionsBySeverity ----------

// Rows as the paged endpoint returns them: the OTHER drug only, the queried one implicit.
const LIST_ROWS = [
  { drug: 'Amiodarone', class_atc: 'C01BD', class_name: 'Antiarrhythmics', severity: 'critical', level: 'Major' },
  { drug: 'Simvastatin', class_atc: 'C10AA', class_name: 'Statins', severity: 'caution', level: 'Minor' },
];

test('listInteractionsBySeverity leads with totals and the severity split', async () => {
  const client = await connect(stubClient({ listRows: LIST_ROWS, known: KNOWN }));
  const res = await client.callTool({
    name: 'listInteractionsBySeverity',
    arguments: { drug: 'Warfarin' },
  });
  const text = res.content[0].text;
  assert.match(text, /Warfarin: 2 interaction\(s\) on record/);
  assert.match(text, /1 critical, 1 caution/);
  assert.deepEqual(res.structuredContent.counts, { critical: 1, caution: 1 });
  await client.close();
});

// DDInter's Unknown is a pair listed without a grade; the website says Not graded, so the tool does too.
test('listInteractionsBySeverity says an Unknown level is not graded', async () => {
  const rows = [{ drug: 'Omeprazole', class_atc: 'A02BC', class_name: 'Proton pump inhibitors', severity: 'caution', level: 'Unknown' }];
  const client = await connect(stubClient({ listRows: rows, known: KNOWN }));
  const res = await client.callTool({ name: 'listInteractionsBySeverity', arguments: { drug: 'Warfarin' } });
  assert.match(res.content[0].text, /Omeprazole \(caution\/not graded, A02BC\)/);
  await client.close();
});

test('listInteractionsBySeverity filters by severity', async () => {
  const client = await connect(stubClient({ listRows: LIST_ROWS, known: KNOWN }));
  const res = await client.callTool({
    name: 'listInteractionsBySeverity',
    arguments: { drug: 'Warfarin', level: 'critical' },
  });
  assert.match(res.content[0].text, /1 interaction\(s\) on record at severity critical/);
  assert.equal(res.structuredContent.shown.length, 1);
  await client.close();
});

// The load-bearing one. A capped page that doesn't say it is capped reads as the
// complete list, and a model will reason from 20 rows as if they were all 864.
test('a capped page announces the cap and how to get more', async () => {
  const client = await connect(stubClient({
    listRows: LIST_ROWS, known: KNOWN,
    listTotal: 864, listCounts: { critical: 133, caution: 731 },
  }));
  const res = await client.callTool({
    name: 'listInteractionsBySeverity',
    arguments: { drug: 'Warfarin', limit: 2 },
  });
  const text = res.content[0].text;
  assert.match(text, /864 interaction\(s\) on record/);
  assert.match(text, /133 critical, 731 caution/);
  assert.match(text, /Showing 2 of 864/);
  assert.match(text, /use offset 2 for more/);
  await client.close();
});

test('structuredContent carries only the shown page, never the whole set', async () => {
  const client = await connect(stubClient({
    listRows: LIST_ROWS, known: KNOWN, listTotal: 864,
  }));
  const res = await client.callTool({
    name: 'listInteractionsBySeverity',
    arguments: { drug: 'Warfarin', limit: 1 },
  });
  assert.equal(res.structuredContent.shown.length, 1);
  assert.equal(res.structuredContent.total, 864);
  // Both result fields are billable and clients disagree about which they read, so
  // neither may balloon: the mirror must not grow past the page.
  assert.ok(JSON.stringify(res.structuredContent).length < 500);
  await client.close();
});

test('offset is passed through to the API for paging', async () => {
  const stub = stubClient({ listRows: LIST_ROWS, known: KNOWN, listTotal: 864 });
  const client = await connect(stub);
  await client.callTool({
    name: 'listInteractionsBySeverity',
    arguments: { drug: 'Warfarin', limit: 1, offset: 1 },
  });
  assert.deepEqual(stub.calls[0], ['listForDrug', 'Warfarin', { severity: undefined, limit: 1, offset: 1 }]);
  await client.close();
});

test('the last page does not invite further paging', async () => {
  const client = await connect(stubClient({ listRows: LIST_ROWS, known: KNOWN }));
  const res = await client.callTool({
    name: 'listInteractionsBySeverity',
    arguments: { drug: 'Warfarin' },
  });
  assert.doesNotMatch(res.content[0].text, /use offset/);
  await client.close();
});

// The API answers 404 for an absent drug. That 404 IS the finding, so it must become
// the not-in-reference-data message — surfacing it as an error would invite a model
// to retry or hedge instead of reporting it.
test('listInteractionsBySeverity turns the API 404 into the not-in-data answer', async () => {
  const client = await connect(stubClient({ rows: [], known: ['warfarin'] }));
  const res = await client.callTool({
    name: 'listInteractionsBySeverity',
    arguments: { drug: 'Notadrug' },
  });
  assert.notEqual(res.isError, true);
  assert.match(res.content[0].text, /not in the reference data/i);
  assert.match(res.content[0].text, /NOT a finding/);
  assert.equal(/\bcompatible\b/i.test(res.content[0].text), false);
  assert.deepEqual(res.structuredContent.unresolved, ['Notadrug']);
  await client.close();
});

test('a known drug with nothing on record reads as none, not as unknown', async () => {
  const client = await connect(stubClient({ listRows: [], known: ['warfarin'] }));
  const res = await client.callTool({
    name: 'listInteractionsBySeverity',
    arguments: { drug: 'Warfarin' },
  });
  assert.match(res.content[0].text, /no interactions on record/i);
  assert.doesNotMatch(res.content[0].text, /not in the reference data/i);
  await client.close();
});

// ---------- upstream failure ----------

// The new failure mode this package introduces: the API is unreachable. A model handed
// a bare empty result would summarise it as "nothing found" — for an interaction
// checker that is the dangerous direction, so it has to read as a failure.
test('an unreachable API is an error, never an absence of findings', async () => {
  const client = await connect(failingClient());
  for (const [name, args] of [
    ['checkInteraction', { drugA: 'A', drugB: 'B' }],
    ['checkInteractions', { drugs: ['A', 'B'] }],
    ['searchDrugs', { q: 'a' }],
    ['getDrugInfo', { name: 'A' }],
    ['listInteractionsBySeverity', { drug: 'A' }],
  ]) {
    const res = await client.callTool({ name, arguments: args });
    assert.equal(res.isError, true, `${name} must report an upstream failure as an error`);
    const text = res.content[0].text;
    assert.match(text, /No lookup was performed/i, `${name} must say no lookup happened`);
    assert.equal(/\bcompatible\b/i.test(text), false, `${name} must not imply compatibility`);
  }
  await client.close();
});

test('checkInteractions reports a shared class without grading it', async () => {
  // A duplication is a classification, not an interaction. The tool text has to make
  // that unmistakable, because the consumer is a model that will otherwise attach a
  // severity to anything sitting next to one.
  const client = await connect(stubClient({
    rows: [], known: ['simvastatin', 'atorvastatin'],
    duplications: [{
      atc_code: 'C10AA', class_name: 'HMG CoA reductase inhibitors',
      drugs: ['Atorvastatin', 'Simvastatin'],
    }],
  }));
  const res = await client.callTool({
    name: 'checkInteractions', arguments: { drugs: ['Simvastatin', 'Atorvastatin'] },
  });
  const text = res.content[0].text;
  assert.match(text, /SAME CLASS/);
  assert.match(text, /not an interaction, and not graded/);
  assert.match(text, /HMG CoA reductase inhibitors/);
  assert.equal(res.structuredContent.duplications.length, 1);
  assert.equal(res.structuredContent.count, 0, 'a shared class is not counted as an interaction');
  await client.close();
});

test('a shared class never suppresses the compatible finding it sits beside', async () => {
  const client = await connect(stubClient({
    rows: [], known: ['a', 'b'],
    duplications: [{ atc_code: 'X01AA', class_name: 'Test class', drugs: ['A', 'B'] }],
  }));
  const res = await client.callTool({ name: 'checkInteractions', arguments: { drugs: ['A', 'B'] } });
  assert.match(res.content[0].text, /compatible/i);
  assert.match(res.content[0].text, /SAME CLASS/);
  await client.close();
});

// ---------- the third negative: absence that carries no information ----------
//
// DDInter publishes no bulk file for ATC C, G, J, M, N or S. Its website covers them, so
// the API reports a pair in `unpublished` only when DDInter holds nothing for either drug,
// in its files or on its website; the tools must never let a model turn one
// into an all-clear, because a model relays whichever word it is handed.

const DIGOXIN_AMIODARONE = [{ drug_1: 'Digoxin', drug_2: 'Amiodarone' }];

test('checkInteraction does not call an unpublishable pair compatible', async () => {
  const client = await connect(stubClient({
    rows: [], known: ['digoxin', 'amiodarone'], unpublished: DIGOXIN_AMIODARONE,
  }));
  const res = await client.callTool({
    name: 'checkInteraction', arguments: { drugA: 'Digoxin', drugB: 'Amiodarone' },
  });
  const text = res.content[0].text;
  assert.doesNotMatch(text, /compatible/i, 'the word that must never appear for a non-finding');
  assert.doesNotMatch(text, /no known interaction/i, 'that phrasing is a finding; this is not one');
  assert.match(text, /neither in its files nor on its website/i, 'it must say the SOURCE holds nothing');
  await client.close();
});

test('checkInteractions reports the gap without grading it', async () => {
  const client = await connect(stubClient({
    rows: [], known: ['digoxin', 'amiodarone'], unpublished: DIGOXIN_AMIODARONE,
  }));
  const res = await client.callTool({
    name: 'checkInteractions', arguments: { drugs: ['Digoxin', 'Amiodarone'] },
  });
  const text = res.content[0].text;
  assert.doesNotMatch(text, /compatible/i);
  assert.match(text, /Digoxin \+ Amiodarone/);
  assert.deepEqual(res.structuredContent.unpublished, DIGOXIN_AMIODARONE,
    'both channels must carry it: clients disagree about which they forward');
  await client.close();
});

test('a pair the source could have published is still reported as compatible', async () => {
  // The caveat must not leak onto ordinary empty results, or it stops meaning anything.
  const client = await connect(stubClient({ rows: [], known: ['a', 'b'], unpublished: [] }));
  const res = await client.callTool({ name: 'checkInteractions', arguments: { drugs: ['A', 'B'] } });
  assert.match(res.content[0].text, /compatible/i);
  await client.close();
});

test('the server instructions name all four negatives', async () => {
  const client = await connect(stubClient({}));
  const instructions = client.getInstructions();
  assert.match(instructions, /Four negative results/i);
  assert.match(instructions, /neither in its files nor on its website/i);
  await client.close();
});

// ---------- products (docs/audit/2026-10-21-combination-products-spec.md) ----------

const unknownRow = (drug1, drug2, between, inside) => ({
  drug_1: drug1, drug_2: drug2, severity: 'caution', level: 'Unknown', mechanism: null, between, inside,
});
// The spec's worked example: Biogesic + Neozep + Medicol.
const VIA_ROW = unknownRow('Acetaminophen', 'Ibuprofen', [['Biogesic', 'Medicol'], ['Medicol', 'Neozep']], []);
const ALSO_INSIDE_ROW = unknownRow('Acetaminophen', 'Chlorpheniramine', [['Biogesic', 'Neozep']], ['Neozep']);
const INSIDE_ROW = unknownRow('Phenylephrine', 'Chlorpheniramine', [], ['Neozep']);
// The sentence of `text` that starts at `head`.
const sentence = (text, head) => text.slice(text.indexOf(head)).split(/(?<=\.) /)[0];

test('checkInteractions passes product ids through to the API', async () => {
  const stub = stubClient({ rows: [], known: ['medicol'] });
  const client = await connect(stub);
  await client.callTool({ name: 'checkInteractions', arguments: { drugs: ['Medicol'], products: [12] } });
  assert.deepEqual(stub.calls[0], ['checkInteractions', ['Medicol'], [12]]);
  await client.close();
});

test('checkInteractions names the products that bring each pair together', async () => {
  const client = await connect(stubClient({ rows: [VIA_ROW, ALSO_INSIDE_ROW], known: ['biogesic', 'neozep', 'medicol'] }));
  const res = await client.callTool({ name: 'checkInteractions', arguments: { drugs: ['Biogesic', 'Neozep', 'Medicol'] } });
  const text = res.content[0].text;
  assert.match(text, /Acetaminophen \+ Ibuprofen \(DDInter level: Unknown, not graded\) — via Biogesic \+ Medicol, Medicol \+ Neozep/);
  assert.match(text, /Acetaminophen \+ Chlorpheniramine \(DDInter level: Unknown, not graded\) — via Biogesic \+ Neozep \(also inside Neozep\)/);
  await client.close();
});

test('one ingredient through two products is reported, never graded, never an all-clear', async () => {
  const sameIngredient = [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Tylenol'] }];
  const client = await connect(stubClient({ rows: [], known: ['tylenol', 'biogesic'], sameIngredient }));
  const res = await client.callTool({ name: 'checkInteractions', arguments: { drugs: ['Tylenol', 'Biogesic'] } });
  const text = res.content[0].text;
  assert.match(text, /SAME INGREDIENT \(not an interaction, and not graded\): Acetaminophen is in Biogesic and Tylenol\./);
  assert.doesNotMatch(sentence(text, 'SAME INGREDIENT'), /compatible|critical|caution/i);
  assert.doesNotMatch(text, /compatible/i, 'the same drug twice is not an all-clear');
  assert.deepEqual(res.structuredContent.sameIngredient, sameIngredient);
  await client.close();
});

test('pairs found only inside one product are reported apart, never among the findings', async () => {
  const client = await connect(stubClient({ rows: [INSIDE_ROW], known: ['neozep', 'medicol'] }));
  const res = await client.callTool({ name: 'checkInteractions', arguments: { drugs: ['Neozep', 'Medicol'] } });
  const text = res.content[0].text;
  assert.match(text, /ONLY INSIDE ONE COMBINATION \(the maker combined these; not something to change at the counter\): Phenylephrine \+ Chlorpheniramine in Neozep \(DDInter level: Unknown, not graded\)\./);
  assert.doesNotMatch(text, /CAUTION:/, 'a pair the maker combined is not listed as a finding between products');
  assert.doesNotMatch(text, /compatible/i);
  await client.close();
});

test('an ambiguous name is reported with its candidates, and nothing is called compatible', async () => {
  const ambiguous = [{
    name: 'Zz',
    candidates: [
      { productId: 3, brand: 'Zz', countryCodes: ['US'], ingredients: ['Acetaminophen'] },
      { productId: 4, brand: 'Zz', countryCodes: ['SG'], ingredients: ['Acetaminophen', 'Ibuprofen'] },
    ],
  }];
  const client = await connect(stubClient({ rows: [], known: ['warfarin'], ambiguous }));
  const res = await client.callTool({ name: 'checkInteractions', arguments: { drugs: ['Zz', 'Warfarin'] } });
  const text = res.content[0].text;
  // Each candidate names its country: one brand string can be a different medicine in each.
  assert.match(text, /AMBIGUOUS: "Zz" matches several products \(Zz: Acetaminophen \[US; product 3\]; Zz: Acetaminophen \+ Ibuprofen \[SG; product 4\]\)\. Nothing was checked for it; call again with its product id\./);
  assert.doesNotMatch(text, /compatible/i);
  await client.close();
});

test('checkInteraction never calls two sources of one ingredient compatible', async () => {
  const sameIngredient = [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Tylenol'] }];
  const client = await connect(stubClient({ rows: [], known: ['tylenol', 'biogesic'], sameIngredient }));
  const res = await client.callTool({ name: 'checkInteraction', arguments: { drugA: 'Tylenol', drugB: 'Biogesic' } });
  assert.match(res.content[0].text, /SAME INGREDIENT/);
  assert.doesNotMatch(res.content[0].text, /compatible/i);
  await client.close();
});

test('checkInteraction reports every pair a combination brings, not just the first', async () => {
  const entries = [
    { name: 'Neozep', kind: 'product', productId: 12, ingredients: ['Acetaminophen', 'Chlorpheniramine', 'Phenylephrine'] },
    { name: 'Medicol', kind: 'product', productId: 13, ingredients: ['Ibuprofen'] },
  ];
  const rows = [
    unknownRow('Acetaminophen', 'Ibuprofen', [['Medicol', 'Neozep']], []),
    unknownRow('Chlorpheniramine', 'Ibuprofen', [['Medicol', 'Neozep']], []),
  ];
  const client = await connect(stubClient({ rows, known: ['neozep', 'medicol'], entries }));
  const res = await client.callTool({ name: 'checkInteraction', arguments: { drugA: 'Neozep', drugB: 'Medicol' } });
  assert.match(res.content[0].text, /Acetaminophen \+ Ibuprofen/);
  assert.match(res.content[0].text, /Chlorpheniramine \+ Ibuprofen/);
  await client.close();
});

test('searchDrugs lists a product with its ingredients and its id', async () => {
  const searchRows = [
    { kind: 'drug', drug_name: 'Acetaminophen', generic_name: 'acetaminophen', matched_alias: 'Paracetamol' },
    { kind: 'product', product_id: 12, brand: 'Neozep', country_codes: ['PH'], ingredients: ['Acetaminophen', 'Chlorpheniramine', 'Phenylephrine'] },
  ];
  const client = await connect(stubClient({ searchRows }));
  const res = await client.callTool({ name: 'searchDrugs', arguments: { q: 'neo' } });
  assert.match(res.content[0].text, /Paracetamol -> Acetaminophen/);
  assert.match(res.content[0].text, /Neozep \(Acetaminophen \+ Chlorpheniramine \+ Phenylephrine\) \[PH; product 12\]/);
  await client.close();
});

test("getDrugInfo names each country's brands and supply class in that country's words", async () => {
  const drug = {
    kind: 'drug', drug_name: 'Acetaminophen', generic_name: 'acetaminophen', classes: [],
    brand_names: ['4Fever'], brand_count: 479,
    markets: [
      { country: 'PH', brands: ['Biogesic'], brand_count: 416, legal_statuses: ['otc', 'rx'] },
      { country: 'SG', brands: ['Panadol'], brand_count: 52, legal_statuses: ['general'] },
      { country: 'US', brands: ['Tylenol'], brand_count: 11, legal_statuses: [] },
    ],
  };
  const client = await connect(stubClient({ drug }));
  const res = await client.callTool({ name: 'getDrugInfo', arguments: { name: 'Acetaminophen' } });
  const text = res.content[0].text;
  assert.ok(text.includes('Philippines: registered as Biogesic (1 of 416); supply class varies by preparation: Over-the-counter, Prescription drug.'), text);
  assert.ok(text.includes('Singapore: registered as Panadol (1 of 52); supply class: General sale.'), text);
  assert.ok(text.includes('United States: sold as Tylenol (1 of 11); no supply class on file.'), text);
  assert.doesNotMatch(text, /4Fever/, 'the pooled list gives way to the per-country one');
  await client.close();
});

test('getDrugInfo says a combination has no supply class on file, never an ingredient’s', async () => {
  const drug = {
    kind: 'product', product_id: 12, brand: 'Neozep', country_codes: ['PH'],
    ingredients: [{ drug_name: 'Acetaminophen', generic_name: 'acetaminophen', class_atc: 'N02BE', class_name: 'Anilides' }],
  };
  const client = await connect(stubClient({ drug }));
  const res = await client.callTool({ name: 'getDrugInfo', arguments: { name: 'Neozep' } });
  assert.match(res.content[0].text, /No supply class is on file for a combination product/);
  await client.close();
});

test('getDrugInfo describes a combination product by its ingredients', async () => {
  const drug = {
    kind: 'product', product_id: 7, brand: 'Augmentin', country_codes: ['US'],
    ingredients: [
      { drug_name: 'Amoxicillin', generic_name: 'amoxicillin', class_atc: 'J01CA', class_name: 'Penicillins with extended spectrum' },
      { drug_name: 'Clavulanic acid', generic_name: 'clavulanic acid', class_atc: null, class_name: null },
    ],
  };
  const client = await connect(stubClient({ drug }));
  const res = await client.callTool({ name: 'getDrugInfo', arguments: { name: 'Augmentin' } });
  assert.match(res.content[0].text, /Augmentin \(US\) — a product containing Amoxicillin \(Penicillins with extended spectrum, J01CA\) and Clavulanic acid \(no class on file\)/);
  await client.close();
});

test('getDrugInfo reports an ambiguous name with its candidates', async () => {
  const ambiguousDrug = [
    { productId: 3, brand: 'Zz', countryCodes: ['US'], ingredients: ['Acetaminophen'] },
    { productId: 4, brand: 'Zz', countryCodes: ['SG'], ingredients: ['Acetaminophen', 'Ibuprofen'] },
  ];
  const client = await connect(stubClient({ ambiguousDrug }));
  const res = await client.callTool({ name: 'getDrugInfo', arguments: { name: 'Zz' } });
  assert.match(res.content[0].text, /AMBIGUOUS: "Zz" matches several products/);
  assert.equal(res.isError, undefined, 'an ambiguity is an answer, not an upstream failure');
  await client.close();
});

test('listInteractionsBySeverity reports an ambiguous brand as ambiguous, never as missing', async () => {
  // The brand is on file twice. "Not in the reference data" would be false, and so would
  // any list: nothing was looked up for it.
  const ambiguousDrug = [
    { productId: 11, brand: 'Norgesic', countryCodes: ['US'], ingredients: ['Acetylsalicylic acid', 'Caffeine', 'Orphenadrine'] },
    { productId: 12, brand: 'Norgesic', countryCodes: ['SG'], ingredients: ['Acetaminophen', 'Orphenadrine'] },
  ];
  const client = await connect(stubClient({ known: ['norgesic'], ambiguousDrug }));
  const res = await client.callTool({ name: 'listInteractionsBySeverity', arguments: { drug: 'Norgesic' } });
  const text = res.content[0].text;
  assert.match(text, /AMBIGUOUS: "Norgesic" matches several products/);
  assert.doesNotMatch(text, /not in the reference data/i);
  assert.equal(res.isError, undefined, 'an ambiguity is an answer, not an upstream failure');
  await client.close();
});

test('listInteractionsBySeverity answers a combination with its ingredients', async () => {
  const combination = { name: 'Neozep', ingredients: ['Acetaminophen', 'Chlorpheniramine', 'Phenylephrine'] };
  const client = await connect(stubClient({ known: ['neozep'], combination }));
  const res = await client.callTool({ name: 'listInteractionsBySeverity', arguments: { drug: 'Neozep' } });
  assert.equal(res.content[0].text,
    'Neozep is a combination of Acetaminophen, Chlorpheniramine and Phenylephrine. '
    + 'Ask about each ingredient by name, or check them together with checkInteractions.');
  await client.close();
});

// ---------- held-back products (data-completion spec §6.3) ----------

const SOLMUX = {
  name: 'Solmux',
  products: [{
    brand: 'Solmux', country_code: 'PH', source: 'phfda', ingredients_known: [],
    ingredients_missing: [{ name: 'carbocisteine', reason: 'not-in-ddinter' }],
  }],
};

test('a held-back name says why it was not checked', async () => {
  const client = await connect(stubClient({ known: ['salbutamol'], heldBack: [SOLMUX] }));
  const res = await client.callTool({ name: 'checkInteraction', arguments: { drugA: 'Solmux', drugB: 'Salbutamol' } });
  const text = res.content[0].text;
  assert.match(text, /NOT IN THE REFERENCE DATA: Solmux — registered in the Philippines; contains carbocisteine, which DDInter has no data for/);
  assert.doesNotMatch(text, /compatible/i);
  const info = await client.callTool({ name: 'getDrugInfo', arguments: { name: 'Solmux' } });
  assert.match(info.content[0].text, /NOT IN THE REFERENCE DATA: Solmux — registered in the Philippines/);
  const list = await client.callTool({ name: 'listInteractionsBySeverity', arguments: { drug: 'Solmux' } });
  assert.match(list.content[0].text, /which DDInter has no data for/);
  await client.close();
});

test('a search that finds nothing says when the name is a held-back product, and why', async () => {
  // searchDrugs is the recovery path the agent is told to take, so it must reach the reason.
  const client = await connect(stubClient({ searchRows: [], heldBack: [{ ...SOLMUX, name: 'Solmux Broncho', products: SOLMUX.products.map((p) => ({ ...p, brand: 'Solmux Broncho' })) }] }));
  const res = await client.callTool({ name: 'searchDrugs', arguments: { q: 'Solmux Broncho' } });
  const text = res.content[0].text;
  assert.match(text, /No drug in the reference data matches "Solmux Broncho"/);
  assert.match(text, /NOT IN THE REFERENCE DATA: Solmux Broncho — registered in the Philippines; contains carbocisteine, which DDInter has no data for/);
  await client.close();
});

test('an unmatched register text never claims the drug is missing from DDInter', async () => {
  const held = { name: 'Odd', products: [{ brand: 'Odd', country_code: 'SG', source: 'hsa', ingredients_known: ['Losartan'],
    ingredients_missing: [{ name: 'losartan 45 8mg x', reason: 'unmatched-text' }, { name: 'insulin aspart', reason: 'variants-only' }] }] };
  const client = await connect(stubClient({ known: ['salbutamol'], heldBack: [held] }));
  const res = await client.callTool({ name: 'checkInteractions', arguments: { drugs: ['Odd', 'Salbutamol'] } });
  const text = res.content[0].text;
  assert.match(text, /NOT IN THE REFERENCE DATA: Odd — registered in Singapore;/);
  assert.match(text, /MedGuard could not match the register's ingredient text \(losartan 45 8mg x\)/);
  assert.match(text, /insulin aspart, which DDInter holds only as several route or form variants/);
  assert.doesNotMatch(text, /no data for/);
  await client.close();
});

// Combination names (docs/audit/2026-10-27-combination-names-spec.md §4): a generic name for a
// fixed set of ingredients, named as one, with the countries that have products of the set.
test('searchDrugs names a combination name as one, with its ingredients and countries', async () => {
  const searchRows = [
    { kind: 'combination', name: 'Co-amoxiclav', ingredients: ['Amoxicillin', 'Clavulanic acid'], country_codes: ['PH', 'US'] },
    { kind: 'combination', name: 'Co-dydramol', ingredients: ['Acetaminophen', 'Dihydrocodeine'], country_codes: [] },
  ];
  const client = await connect(stubClient({ searchRows }));
  const res = await client.callTool({ name: 'searchDrugs', arguments: { q: 'co' } });
  const text = res.content[0].text;
  assert.ok(text.includes('Co-amoxiclav (Amoxicillin + Clavulanic acid) [combination name; PH, US]'), text);
  assert.ok(text.includes('Co-dydramol (Acetaminophen + Dihydrocodeine) [combination name; no product on file]'), text);
  await client.close();
});

test('getDrugInfo describes a combination name by its ingredients, with no supply class', async () => {
  const drug = {
    kind: 'combination', name: 'Co-amoxiclav', country_codes: ['PH', 'US'],
    ingredients: [
      { drug_name: 'Amoxicillin', generic_name: 'amoxicillin', class_atc: 'J01CA', class_name: 'Penicillins with extended spectrum' },
      { drug_name: 'Clavulanic acid', generic_name: 'clavulanic acid', class_atc: null, class_name: null },
    ],
  };
  const client = await connect(stubClient({ drug }));
  const res = await client.callTool({ name: 'getDrugInfo', arguments: { name: 'co-amoxiclav' } });
  const text = res.content[0].text;
  assert.ok(text.startsWith('Co-amoxiclav — a combination name for Amoxicillin (Penicillins with extended spectrum, J01CA) and Clavulanic acid (no class on file); products of it are on file in PH, US.'), text);
  assert.match(text, /No supply class is on file for a combination/);
  assert.doesNotMatch(text, /undefined/);
  await client.close();
});
