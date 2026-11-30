#!/usr/bin/env node
// Searches the PH FDA portal once per name MedGuard knows (it has no bulk file); writes
// db/data/phfda-products.json.
// One request at a time, resumable, all or nothing. Not in db:rebuild (about 12 hours). npm run
// db:phfda-harvest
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

// A last line cut off mid-write is dropped and its term searched again.
function readProgress(file) {
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  const raw = text.split('\n').filter((l) => l.trim());
  const lines = [];
  raw.forEach((l, i) => {
    try {
      lines.push(JSON.parse(l));
    } catch (err) {
      if (i < raw.length - 1) throw new Error(`${file}: line ${i + 1} is corrupt; delete the file to start over`, { cause: err });
    }
  });
  if (lines.length < raw.length || (text && !text.endsWith('\n'))) {
    fs.writeFileSync(file, lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  }
  return lines;
}

const isRefusal = (status) => status === 400 || status === 422;

// Rejects, keeping the progress, when a term fails ATTEMPTS times or the feed changes shape.
async function harvest({ terms, search, progressFile, wait = sleep, log = console.log }) {
  const lines = readProgress(progressFile);
  const done = new Set(lines.map((l) => l.term));
  const todo = terms.filter((t) => !done.has(t));
  const started = Date.now();
  let pending = null;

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

async function portalSearch(term) {
  const res = await fetch(`${PORTAL}/api/search?q=${encodeURIComponent(term)}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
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
