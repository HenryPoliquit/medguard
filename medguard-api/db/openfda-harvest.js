#!/usr/bin/env node
// The US labels of MedGuard's US products: writes db/data/openfda-labels.json, which
// db/import-openfda.js turns into each product's boxed warning and storage text.
//
// openFDA's drug label API (https://open.fda.gov/apis/drug/label/) lists every label with
// the RxNorm codes it covers. MedGuard's US products are RxNorm branded drugs
// (rxnorm-products.json), so the labels are asked for by those codes, 50 to a request, one
// request every PACE_MS. Without a key openFDA allows 240 requests a minute and 1,000 a day;
// a run takes some 150 to 300. All or nothing: a request that fails ATTEMPTS times stops
// the run and writes nothing, naming the batch. Requests name MedGuard's website.
//
// It calls openFDA, so it is NOT part of db:rebuild: the committed file keeps the rebuild
// offline and reproducible. Run it by hand, and read the diff before committing.
//
// Usage: node db/openfda-harvest.js     (npm run db:openfda-harvest)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { labelFacts, OPENFDA_FILE } from './openfda.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'data', OPENFDA_FILE);
const API = 'https://api.fda.gov/drug/label.json';
const USER_AGENT = 'MedGuard/1.0 (non-commercial student project; https://medguard-501507.web.app)';

const BATCH = 50;
const PAGE = 100; // labels are large (up to some 200 KB each), so pages stay small
const MAX_SKIP = 25000; // openFDA refuses a skip beyond this
const PACE_MS = 300;
const LIMIT_WAIT_MS = 60000;
const ERROR_WAIT_MS = 10000;
const ATTEMPTS = 3;

/**
 * Asks openFDA for every label covering one of `rxcuis`, and hands `write` the document to
 * commit: the labels sorted by set id, each with only the codes MedGuard holds. Rejects,
 * having written nothing, when a request fails ATTEMPTS times.
 */
async function harvest({ rxcuis, fetch = globalThis.fetch, write, wait = sleep, log = console.log }) {
  const wanted = new Set(rxcuis);
  const codes = [...wanted].sort();
  const batches = [];
  for (let i = 0; i < codes.length; i += BATCH) batches.push(codes.slice(i, i + BATCH));

  // One page, retried: a 429 waits a minute, anything else ERROR_WAIT_MS times the attempt.
  // openFDA answers a search with no match 404 NOT_FOUND, which is an empty page.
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

  const labels = new Map(); // set id -> facts; one label can answer two batches
  let requests = 0;
  let skipped = 0; // labels with no set id or no date: nothing to link them by or to order them by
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

// One label per line, so the committed file's diff reads by label.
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
