#!/usr/bin/env node
// US labels by RxNorm code into db/data/openfda-labels.json. All or nothing; not in db:rebuild.
// npm run db:openfda-harvest
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { labelFacts, OPENFDA_FILE } from './openfda.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'data', OPENFDA_FILE);
const API = 'https://api.fda.gov/drug/label.json';
const USER_AGENT = 'MedGuard/1.0 (non-commercial student project; https://medguard-516004.web.app)';

const BATCH = 50;
const PAGE = 100;
const MAX_SKIP = 25000;
const PACE_MS = 300;
const LIMIT_WAIT_MS = 60000;
const ERROR_WAIT_MS = 10000;
const ATTEMPTS = 3;

async function harvest({ rxcuis, fetch = globalThis.fetch, write, wait = sleep, log = console.log }) {
  const wanted = new Set(rxcuis);
  const codes = [...wanted].sort();
  const batches = [];
  for (let i = 0; i < codes.length; i += BATCH) batches.push(codes.slice(i, i + BATCH));

  // openFDA answers no match with 404, which is an empty page.
  async function pageOf(url, what) {
    for (let attempt = 1; ; attempt++) {
      await wait(PACE_MS);
      let why;
      try {
        const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(120000) });
        const body = await res.json().catch(() => null);
        if (res.status === 200 && Array.isArray(body?.results)) return body;
        if (res.status === 404 && body?.error?.code === 'NOT_FOUND') return { meta: { results: { total: 0 } }, results: [] };
        why = `HTTP ${res.status}`;
        if (res.status === 429) { if (attempt < ATTEMPTS) await wait(LIMIT_WAIT_MS); }
        else if (attempt < ATTEMPTS) await wait(ERROR_WAIT_MS * attempt);
      } catch (err) {
        why = err.message;
        if (attempt < ATTEMPTS) await wait(ERROR_WAIT_MS * attempt);
      }
      if (attempt === ATTEMPTS) throw new Error(`${what} failed ${ATTEMPTS} times (last: ${why}); nothing was written`);
      log(`${what}: ${why}, attempt ${attempt} of ${ATTEMPTS}`);
    }
  }

  const labels = new Map();
  let requests = 0;
  let skipped = 0;
  for (const [i, batch] of batches.entries()) {
    const what = `batch ${i + 1} of ${batches.length}`;
    let total = Infinity;
    for (let skip = 0; skip < total; skip += PAGE) {
      if (skip > MAX_SKIP) throw new Error(`${what}: ${total} labels, more than openFDA pages through; nothing was written`);
      const body = await pageOf(`${API}?search=openfda.rxcui:(${batch.join('+')})&limit=${PAGE}&skip=${skip}`, what);
      requests += 1;
      total = body.meta?.results?.total ?? 0;
      for (const result of body.results) {
        if (!result.set_id || !/^\d{8}$/.test(result.effective_time ?? '')) { skipped += 1; continue; }
        const facts = labelFacts(result);
        facts.rxcuis = facts.rxcuis.filter((c) => wanted.has(c));
        const seen = labels.get(facts.setId);
        if (facts.rxcuis.length && (!seen || facts.effective > seen.effective)) labels.set(facts.setId, facts);
      }
      if (!body.results.length) break;
    }
    if ((i + 1) % 20 === 0) log(`${i + 1}/${batches.length} batches, ${labels.size} labels so far`);
  }
  const sorted = [...labels.values()].sort((a, b) => (a.setId < b.setId ? -1 : a.setId > b.setId ? 1 : 0));
  write({ source: 'openFDA drug label API', api: API, harvested: new Date().toISOString().slice(0, 10), requests, skipped, labels: sorted });
}

function serialise({ source, api, harvested, requests, skipped, labels }) {
  return [
    '{',
    ` "source": ${JSON.stringify(source)},`,
    ` "api": ${JSON.stringify(api)},`,
    ` "harvested": ${JSON.stringify(harvested)},`,
    ` "requests": ${requests},`,
    ` "skipped": ${skipped},`,
    ' "labels": [',
    labels.map((l) => JSON.stringify(l)).join(',\n'),
    ']',
    '}',
    '',
  ].join('\n');
}

async function main() {
  const brands = JSON.parse(fs.readFileSync(path.join(here, 'data', 'rxnorm-products.json'), 'utf8'));
  const rxcuis = Object.values(brands).flatMap((sets) => sets.flatMap((s) => s.sbds));
  console.log(`${new Set(rxcuis).size} RxNorm branded drugs to ask openFDA about.`);
  let doc;
  await harvest({
    rxcuis,
    write: (d) => {
      doc = d;
      fs.writeFileSync(`${OUT}.tmp`, serialise(d));
      fs.renameSync(`${OUT}.tmp`, OUT);
    },
  });
  const covered = new Set(doc.labels.flatMap((l) => l.rxcuis));
  console.log(`\nWrote ${OUT} (${doc.requests} requests; ${doc.skipped} labels with no set id or date, skipped)`);
  console.log(`labels ${doc.labels.length}; with a boxed warning ${doc.labels.filter((l) => l.boxedWarning).length}; `
    + `with storage ${doc.labels.filter((l) => l.storage).length}`);
  console.log(`branded drugs with a label ${covered.size} of ${new Set(rxcuis).size}`);
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (entry && import.meta.url === entry) {
  main().catch((err) => {
    console.error(`Harvest stopped, nothing written: ${err.message}`);
    process.exit(1);
  });
}

export { harvest };
