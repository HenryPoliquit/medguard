// The FDA harvest's pacing, resuming and failure rules, against a fake feed. No network.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { harvest, PACE_MS } from '../db/phfda-harvest.js';

const progressPath = () => path.join(os.tmpdir(), `phfda-progress-${process.pid}-${Math.random().toString(36).slice(2)}.jsonl`);
const raw = (reg, brand) => ({
  registration_number: reg, brand_name: brand, generic_name: 'Paracetamol', dosage_strength_form: '500 mg Tablet',
  classification: 'Over-the-Counter (OTC) Drug', issuance_date: '1 January 2024', expiry_date: '1 January 2030', app_type: 'Renewal',
});
const ok = (rows, remaining = 14, leaflets = []) => ({ status: 200, retryAfter: null, remaining, rows, leaflets });

// A fake feed: answers[term] is a list of answers, one per call; records every call.
function feed(answers) {
  const calls = [];
  const search = async (term) => {
    calls.push(term);
    const next = answers[term].shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { search, calls };
}
const recorder = () => {
  const waits = [];
  return { waits, wait: async (ms) => { waits.push(ms); } };
};
const quiet = () => {};

test('a term already answered is not searched again', async () => {
  const progressFile = progressPath();
  const warfarinRow = { reg: 'DR-9', brand: 'Coumadin', generic: 'Warfarin', form: '', classification: '', issued: null, expires: '2030-01-01', app: '' };
  fs.writeFileSync(progressFile, `${JSON.stringify({ term: 'warfarin', status: 200, rows: [warfarinRow] })}\n`);
  const { search, calls } = feed({ neozep: [ok([raw('DR-1', 'Neozep')])] });
  const { rows } = await harvest({ terms: ['warfarin', 'neozep'], search, progressFile, wait: recorder().wait, log: quiet });
  assert.deepStrictEqual(calls, ['neozep']);
  assert.deepStrictEqual(rows.map((r) => r.reg), ['DR-1', 'DR-9']);
  fs.rmSync(progressFile);
});

test('a half-written last line is searched again', async () => {
  const progressFile = progressPath();
  fs.writeFileSync(progressFile, `${JSON.stringify({ term: 'warfarin', status: 200, rows: [] })}\n{"term":"neoz`);
  const { search, calls } = feed({ neozep: [ok([raw('DR-1', 'Neozep')])] });
  const { rows } = await harvest({ terms: ['warfarin', 'neozep'], search, progressFile, wait: recorder().wait, log: quiet });
  assert.deepStrictEqual(calls, ['neozep']);
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(fs.readFileSync(progressFile, 'utf8').trim().split('\n').length, 2);
  fs.rmSync(progressFile);
});

test('searches are spaced at least PACE_MS apart, and a minute when the budget is nearly spent', async () => {
  const progressFile = progressPath();
  const { search } = feed({ a: [ok([], 14)], b: [ok([], 1)], c: [ok([], 13)] });
  const { waits, wait } = recorder();
  await harvest({ terms: ['a', 'b', 'c'], search, progressFile, wait, log: quiet });
  assert.strictEqual(PACE_MS, 5000);
  assert.deepStrictEqual(waits, [5000, 60000]);
  fs.rmSync(progressFile);
});

test('a 429 waits as long as Retry-After asks, then retries the same term', async () => {
  const progressFile = progressPath();
  const { search, calls } = feed({ a: [{ status: 429, retryAfter: 42, remaining: 0, rows: null }, ok([])] });
  const { waits, wait } = recorder();
  await harvest({ terms: ['a'], search, progressFile, wait, log: quiet });
  assert.deepStrictEqual(calls, ['a', 'a']);
  assert.ok(waits.includes(42000), `waits were ${waits}`);
  fs.rmSync(progressFile);
});

test('a refused term is recorded and the run goes on', async () => {
  const progressFile = progressPath();
  const { search, calls } = feed({ abc: [{ status: 422, retryAfter: null, remaining: 10, rows: null }], neozep: [ok([])] });
  const { refused } = await harvest({ terms: ['abc', 'neozep'], search, progressFile, wait: recorder().wait, log: quiet });
  assert.deepStrictEqual(refused, ['abc']);
  assert.deepStrictEqual(calls, ['abc', 'neozep']);
  fs.rmSync(progressFile);
});

test('a leaflet found by one term reaches a registration found by another', async () => {
  const progressFile = progressPath();
  const leaflet = { registration_number: 'DR-1', version: 'PIL_01', file_link: 'https://drive.google.com/file/d/1/view' };
  const { search } = feed({ biogesic: [ok([raw('DR-1', 'Biogesic')])], paracetamol: [ok([], 14, [leaflet])] });
  const { rows } = await harvest({ terms: ['biogesic', 'paracetamol'], search, progressFile, wait: recorder().wait, log: quiet });
  assert.deepStrictEqual(rows[0].leaflets, [{ version: 'PIL_01', link: 'https://drive.google.com/file/d/1/view' }]);
  fs.rmSync(progressFile);
});

test('a feed answer with no leaflet list stops the run', async () => {
  const progressFile = progressPath();
  const { search } = feed({ a: [{ ...ok([]), leaflets: null }] });
  await assert.rejects(harvest({ terms: ['a'], search, progressFile, wait: recorder().wait, log: quiet }), /changed shape/);
  fs.rmSync(progressFile, { force: true });
});

test('three failures at one term stop the run, and what was answered is kept', async () => {
  const progressFile = progressPath();
  const fail = { status: 500, retryAfter: null, remaining: null, rows: null };
  const { search } = feed({ a: [ok([raw('DR-1', 'Biogesic')])], b: [fail, fail, fail] });
  await assert.rejects(
    harvest({ terms: ['a', 'b'], search, progressFile, wait: recorder().wait, log: quiet }),
    /\bb\b/);
  const lines = fs.readFileSync(progressFile, 'utf8').trim().split('\n');
  assert.strictEqual(lines.length, 1);
  assert.strictEqual(JSON.parse(lines[0]).term, 'a');
  fs.rmSync(progressFile);
});
