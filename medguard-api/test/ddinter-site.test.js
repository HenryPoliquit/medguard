// DDInter's website harvest: parsing its answers, merging both sides of a pair, proving the
// level mapping, and the harvester's queue, resuming and failure rules. No network.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseInteractResponse, mergeSitePairs, provenSiteLevels } from '../db/ddinter-site.js';
import { harvestSite } from '../db/ddinter-site-harvest.js';

const flags = (set = []) => Object.fromEntries(
  ['excretion', 'absorption', 'others', 'antagonistic_effect', 'distribution', 'metabolism', 'synergistic_effect']
    .map((f) => [f, set.includes(f) ? '1' : '0']));
const siteRow = (id, name, level, mech) => ({ drug_id: id, drug_name: name, interaction_id: 1, level, ...flags(mech) });
const row = (partnerId, level, partnerName = partnerId) => ({ partnerId, partnerName, level, mechanism: [] });

test('a site answer reads as partners, levels and mechanisms', () => {
  // Digoxin's answer, captured on 2026-10-24 (shape and the amiodarone row verbatim).
  const json = {
    draw: 1, recordsTotal: 733, recordsFiltered: 733,
    data: [{
      drug_id: 'DDInter76', drug_name: 'Amiodarone', interaction_id: 21453, level: 3,
      excretion: '0', absorption: '0', others: '0', antagonistic_effect: '0', distribution: '1', metabolism: '0', synergistic_effect: '0',
    }, siteRow('DDInter31', 'Adenosine', 3, ['synergistic_effect', 'absorption'])],
  };
  const { total, rows } = parseInteractResponse(json);
  assert.strictEqual(total, 733);
  assert.deepStrictEqual(rows[0], { partnerId: 'DDInter76', partnerName: 'Amiodarone', level: 3, mechanism: ['distribution'] });
  assert.deepStrictEqual(rows[1].mechanism, ['absorption', 'synergistic_effect']);
  assert.throws(() => parseInteractResponse({ recordsTotal: 1 }), /shape/);
});

test('one pair per two drugs, ordered by id', () => {
  const byDrug = new Map([
    ['DDInter554', [row('DDInter76', 3, 'Amiodarone')]],
    ['DDInter76', [row('DDInter554', 3, 'Digoxin')]],
  ]);
  const { pairs, conflicts, names } = mergeSitePairs(byDrug);
  assert.deepStrictEqual(pairs, [{ a: 'DDInter76', b: 'DDInter554', level: 3, mechanism: [] }]);
  assert.strictEqual(conflicts.length, 0);
  assert.strictEqual(names.get('DDInter76'), 'Amiodarone');
});

test('a pair the site lists at two levels is set aside, not stored', () => {
  const byDrug = new Map([
    ['DDInter554', [row('DDInter76', 3)]],
    ['DDInter76', [row('DDInter554', 2)]],
  ]);
  const { pairs, conflicts } = mergeSitePairs(byDrug);
  assert.strictEqual(conflicts.length, 1);
  assert.deepStrictEqual(conflicts[0], { a: 'DDInter76', b: 'DDInter554', levels: [2, 3] });
  assert.strictEqual(pairs.length, 0);
});

test('a pair set aside for two levels is kept at the worse of them', async () => {
  // Dropping it would read as "no known interaction" for a pair DDInter lists at Moderate AND
  // Major. Both are DDInter's own levels; the worse is kept, as the files' tie-break does.
  const { conflictRows } = await import('../db/ddinter-site.js');
  const mapping = new Map([[3, 'Major'], [2, 'Moderate'], [1, 'Minor'], [0, 'Unknown']]);
  assert.deepStrictEqual(conflictRows([{ a: 'DDInter281', b: 'DDInter1297', levels: [2, 3] }], mapping),
    [{ a: 'DDInter281', b: 'DDInter1297', level: 'Major', levels: 'Moderate;Major' }]);
  assert.deepStrictEqual(conflictRows([{ a: 'DDInter1', b: 'DDInter2', levels: [0, 1] }], mapping)[0].level, 'Minor');
});

test('the level mapping is proven, not assumed', () => {
  const o = (siteLevel, fileLevel, pairs) => ({ siteLevel, fileLevel, pairs });
  const mapping = provenSiteLevels([o(3, 'Major', 990), o(3, 'Moderate', 10), o(2, 'Moderate', 500), o(1, 'Minor', 40)]);
  assert.deepStrictEqual([...mapping].sort(), [[1, 'Minor'], [2, 'Moderate'], [3, 'Major']]);
  assert.throws(() => provenSiteLevels([o(3, 'Major', 90), o(3, 'Moderate', 10)]), /98%/);
  assert.throws(() => provenSiteLevels([o(3, 'Moderate', 100), o(2, 'Moderate', 100)]), /both/);
  // A level the site uses that no shared pair ever shows cannot be mapped.
  assert.throws(() => provenSiteLevels([o(3, 'Major', 100)], [3, 0]), /no pair/);
});

// --- the harvester ---

const progressPath = () => path.join(os.tmpdir(), `ddsite-progress-${process.pid}-${Math.random().toString(36).slice(2)}.jsonl`);
const ok = (rows) => ({ status: 200, rows });
function site(answers) {
  const calls = [];
  const fetchDrug = async (id) => {
    calls.push(id);
    const next = answers[id].shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetchDrug, calls };
}
const noWait = async () => {};
const quiet = () => {};

test('a drug found only as a partner is harvested too', async () => {
  const progressFile = progressPath();
  const { fetchDrug, calls } = site({
    DDInter554: [ok([row('DDInter76', 3)])],
    DDInter76: [ok([row('DDInter554', 3)])],
  });
  const byDrug = await harvestSite({ ids: ['DDInter554'], fetchDrug, progressFile, wait: noWait, log: quiet });
  assert.deepStrictEqual(calls, ['DDInter554', 'DDInter76']);
  assert.deepStrictEqual([...byDrug.keys()], ['DDInter554', 'DDInter76']);
  fs.rmSync(progressFile);
});

test('a half-written last line is fetched again', async () => {
  const progressFile = progressPath();
  fs.writeFileSync(progressFile, `${JSON.stringify({ id: 'DDInter1', status: 200, total: 0, rows: [] })}\n{"id":"DDInter2","sta`);
  const { fetchDrug, calls } = site({ DDInter2: [ok([])] });
  const byDrug = await harvestSite({ ids: ['DDInter1', 'DDInter2'], fetchDrug, progressFile, wait: noWait, log: quiet });
  assert.deepStrictEqual(calls, ['DDInter2']);
  assert.strictEqual(byDrug.size, 2);
  assert.strictEqual(fs.readFileSync(progressFile, 'utf8').trim().split('\n').length, 2);
  fs.rmSync(progressFile);
});

test('a drug the site has no page for is recorded unanswered, and the run goes on', async () => {
  const progressFile = progressPath();
  const { fetchDrug, calls } = site({ DDInter1: [{ status: 404, rows: null }], DDInter2: [ok([])] });
  const byDrug = await harvestSite({ ids: ['DDInter1', 'DDInter2'], fetchDrug, progressFile, wait: noWait, log: quiet });
  assert.deepStrictEqual(calls, ['DDInter1', 'DDInter2']);
  assert.strictEqual(byDrug.get('DDInter1'), null);
  assert.deepStrictEqual(byDrug.get('DDInter2'), []);
  fs.rmSync(progressFile);
});

test('three failures at one drug stop the run, and what was answered is kept', async () => {
  const progressFile = progressPath();
  const fail = { status: 500, rows: null };
  const { fetchDrug } = site({ DDInter1: [ok([])], DDInter2: [fail, new Error('socket hang up'), fail] });
  await assert.rejects(
    harvestSite({ ids: ['DDInter1', 'DDInter2'], fetchDrug, progressFile, wait: noWait, log: quiet }),
    /DDInter2/);
  const lines = fs.readFileSync(progressFile, 'utf8').trim().split('\n');
  assert.strictEqual(lines.length, 1);
  assert.strictEqual(JSON.parse(lines[0]).id, 'DDInter1');
  fs.rmSync(progressFile);
});

test('requests are spaced PACE_MS apart', async () => {
  const progressFile = progressPath();
  const waits = [];
  const { fetchDrug } = site({ DDInter1: [ok([])], DDInter2: [ok([])] });
  await harvestSite({ ids: ['DDInter1', 'DDInter2'], fetchDrug, progressFile, wait: async (ms) => { waits.push(ms); }, log: quiet });
  assert.deepStrictEqual(waits, [2000]);
  fs.rmSync(progressFile);
});
