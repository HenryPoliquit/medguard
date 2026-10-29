#!/usr/bin/env node
// The Philippine FDA's drug registrations for every name MedGuard knows: writes
// db/data/phfda-products.json, which db/import-phfda.js turns into Philippine products.
//
// The FDA Verification Portal (https://verification.fda.gov.ph) has no bulk file, and its
// search feed refuses an empty query and anything under three characters, so the register
// cannot be listed. It is searched instead, once per name in medguard.drugs (DDInter names,
// generics, curated and PNDF aliases). A product with no known ingredient at all is not
// found; its ingredients still reach the held-back list through a sibling that is.
//
// Polite, resumable and all or nothing:
// - one request every PACE_MS, and a minute when the portal's budget (15 a minute) is
//   nearly spent; Retry-After is honoured;
// - each answered term is appended to db/data/phfda-harvest.progress.jsonl (git-ignored);
// - three failed attempts at one term stop the run, keep the progress and write nothing;
// - the committed file is written only when every term has answered.
// Requests name MedGuard's website, never a person.
//
// It calls the portal (about 12 hours: each answer takes some 15 s), so it is NOT part of db:rebuild: the committed
// file keeps the rebuild offline and reproducible. Run it by hand when fresher data is
// wanted, and read the diff before committing.
//
// Usage: node db/phfda-harvest.js     (npm run db:phfda-harvest)
//   To resume after a stop, run it again. To start over, delete the progress file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import { PHFDA_FILE, projectRow, projectLeaflet, attachLeaflets, mergeRegistrations, searchTerms } from './phfda-normalise.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'data', PHFDA_FILE);
const PROGRESS = path.join(here, 'data', 'phfda-harvest.progress.jsonl');
const PORTAL = 'https://verification.fda.gov.ph';
const USER_AGENT = 'MedGuard/1.0 (non-commercial student project; https://medguard-501507.web.app)';

const PACE_MS = 5000;
const BUDGET_WAIT_MS = 60000;
const ERROR_WAIT_MS = 30000;
const ATTEMPTS = 3;

/**
 * The answered lines of a progress file. A last line that does not parse was cut off
 * mid-write: it is dropped, and the file rewritten without it, so its term is searched
 * again and the next line does not land after the fragment.
 */
function readProgress(file) {
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  const raw = text.split('\n').filter((l) => l.trim());
  const lines = [];
  raw.forEach((l, i) => {
    try {
      lines.push(JSON.parse(l));
    } catch (err) {
      if (i < raw.length - 1) throw new Error(`${file}: line ${i + 1} is corrupt; delete the file to start over`);
    }
  });
  if (lines.length < raw.length || (text && !text.endsWith('\n'))) {
    fs.writeFileSync(file, lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  }
  return lines;
}

const isRefusal = (status) => status === 400 || status === 422;

/**
 * Searches every term not yet in the progress file, and resolves with the merged rows of
 * every answered term and the terms the feed refused. Rejects, keeping the progress, when
 * one term fails ATTEMPTS times or the feed changes shape.
 */
async function harvest({ terms, search, progressFile, wait = sleep, log = console.log }) {
  const lines = readProgress(progressFile);
  const done = new Set(lines.map((l) => l.term));
  const todo = terms.filter((t) => !done.has(t));
  const started = Date.now();
  let pending = null; // the wait the previous answer asks for, before the next request
  let answered = 0;

  // One term's answer, retried: a 429 waits as Retry-After asks, anything else 30 s times
  // the attempt. Every request but the run's first waits for what the last answer asked.
  async function answerFor(term) {
    for (let attempt = 1; ; attempt++) {
      if (pending !== null) await wait(pending);
      let answer;
      try {
        answer = await search(term);
      } catch (err) {
        answer = { status: null, error: err };
      }
      if (answer.status === 200) {
        if (!Array.isArray(answer.rows)) throw new Error(`"${term}": the feed changed shape (no drug results array)`);
        if (!Array.isArray(answer.leaflets)) throw new Error(`"${term}": the feed changed shape (no leaflet results array)`);
        pending = answer.remaining !== null && answer.remaining <= 1 ? BUDGET_WAIT_MS : PACE_MS;
        return answer;
      }
      if (isRefusal(answer.status)) {
        pending = PACE_MS;
        return { ...answer, rows: [], leaflets: [] };
      }
      const why = answer.error?.message ?? `HTTP ${answer.status}`;
      pending = answer.status === 429 ? (answer.retryAfter ?? BUDGET_WAIT_MS / 1000) * 1000 : ERROR_WAIT_MS * attempt;
      if (attempt === ATTEMPTS) {
        throw new Error(`"${term}" failed ${ATTEMPTS} times (last: ${why}); progress is kept, run again to resume`);
      }
      log(`"${term}": ${why}, attempt ${attempt} of ${ATTEMPTS}; waiting ${pending / 1000} s`);
    }
  }

  let rowsSoFar = lines.reduce((n, l) => n + l.rows.length, 0);
  for (const [i, term] of todo.entries()) {
    const answer = await answerFor(term);
    const leaflets = answer.leaflets.map(projectLeaflet);
    if (leaflets.includes(null)) log(`"${term}": ${leaflets.filter((l) => !l).length} leaflet link(s) not https, left out`);
    const line = { term, status: answer.status, rows: answer.rows.map(projectRow), leaflets: leaflets.filter(Boolean) };
    fs.appendFileSync(progressFile, `${JSON.stringify(line)}\n`);
    lines.push(line);
    rowsSoFar += line.rows.length;
    if ((i + 1) % 50 === 0) {
      const mins = ((Date.now() - started) / 60000).toFixed(1);
      log(`${lines.length}/${terms.length} terms, ${rowsSoFar} rows so far, ${mins} min`);
    }
  }
  const { rows, unmatched } = attachLeaflets(mergeRegistrations(lines.flatMap((l) => l.rows)),
    lines.flatMap((l) => l.leaflets ?? []));
  return { rows, unmatched, refused: lines.filter((l) => isRefusal(l.status)).map((l) => l.term) };
}

/** One search of the portal's feed, reduced to what harvest() reads. */
async function portalSearch(term) {
  const res = await fetch(`${PORTAL}/api/search?q=${encodeURIComponent(term)}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    // A hung connection would stall the run forever; a timeout is a failed attempt.
    signal: AbortSignal.timeout(120000),
  });
  const num = (h) => {
    const v = res.headers.get(h);
    return v === null || v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v);
  };
  let rows = null;
  let leaflets = null;
  if (res.status === 200) {
    const body = await res.json();
    rows = Array.isArray(body?.cdrr) ? body.cdrr : null;
    leaflets = Array.isArray(body?.cdrr_PIPIL) ? body.cdrr_PIPIL : null;
  } else {
    await res.arrayBuffer();
  }
  return { status: res.status, retryAfter: num('retry-after'), remaining: num('x-ratelimit-remaining'), rows, leaflets };
}

// One registration per line, so the committed file's diff reads by row.
function serialise({ harvested, terms, refused, rows }) {
  return [
    '{',
    ` "source": ${JSON.stringify('Food and Drug Administration, Republic of the Philippines: Verification Portal search feed, drug (cdrr) results and their package inserts and leaflets (cdrr_PIPIL)')},`,
    ` "portal": ${JSON.stringify(PORTAL)},`,
    ` "harvested": ${JSON.stringify(harvested)},`,
    ` "terms": ${terms},`,
    ` "refused": ${JSON.stringify(refused)},`,
    ' "rows": [',
    rows.map((r) => JSON.stringify(r)).join(',\n'),
    ']',
    '}',
    '',
  ].join('\n');
}

const tally = (values) => [...values.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map())]
  .sort((a, b) => b[1] - a[1]);

async function main() {
  loadEnv(path.join(here, '..', '.env'));
  const pool = new pg.Pool(adminPoolConfig());
  let drugs;
  try {
    ({ rows: drugs } = await pool.query('SELECT drug_name, generic_name, alt_names FROM medguard.drugs'));
  } finally {
    await pool.end();
  }
  const terms = searchTerms(drugs);
  console.log(`${terms.length} search terms; resuming from ${PROGRESS} if present.`);

  const { rows, refused, unmatched } = await harvest({ terms, search: portalSearch, progressFile: PROGRESS });
  const perTerm = readProgress(PROGRESS).map((l) => [l.term, l.rows.length]).sort((a, b) => b[1] - a[1]);
  const harvested = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(`${OUT}.tmp`, serialise({ harvested, terms: terms.length, refused, rows }));
  fs.renameSync(`${OUT}.tmp`, OUT);
  fs.rmSync(PROGRESS);

  console.log(`\nWrote ${OUT}`);
  console.log(`terms ${terms.length}, refused ${refused.length}${refused.length ? ` (${refused.join(', ')})` : ''}`);
  console.log(`registrations ${rows.length}, distinct brands ${new Set(rows.map((r) => r.brand.toLowerCase())).size}`);
  console.log('terms with the most rows (a round number would suggest a cap):');
  for (const [term, n] of perTerm.slice(0, 10)) console.log(`  ${n}\t${term}`);
  console.log(`rows with no readable expiry: ${rows.filter((r) => !r.expires).length}`);
  console.log(`registrations with a package insert or leaflet: ${rows.filter((r) => r.leaflets).length}; `
    + `registrations a leaflet names that no search returned: ${unmatched}`);
  console.log('classification spellings:');
  for (const [spelling, n] of tally(rows.map((r) => r.classification))) console.log(`  ${n}\t${JSON.stringify(spelling)}`);
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (entry && import.meta.url === entry) {
  main().catch((err) => {
    console.error(`Harvest stopped, nothing written: ${err.message}`);
    process.exit(1);
  });
}

export { harvest, readProgress, PACE_MS };
