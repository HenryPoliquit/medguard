#!/usr/bin/env node
// DDInter's website, every drug's interactions: writes db/data/ddinter/site-*.csv and
// site-harvest.json, which db/import-ddinter.js adds beside the bulk files.
//
// The bulk files leave out ATC categories C, G, J, M, N and S; the website answers for every
// drug (digoxin: 733 interactions there, 303 in the files). Each drug page loads them from
// POST /server/interact-with/<DDInterID>/, a DataTables feed that needs the page's CSRF token
// and cookie. The queue starts from every DDInter id in medguard.drugs, and each answer's
// partners join it, so drugs the files never name are found too.
//
// The site's numeric levels are mapped to DDInter's words only as far as the pairs both
// sources hold prove it (provenSiteLevels); an unproven mapping writes nothing.
//
// Polite, resumable and all or nothing, as db/phfda-harvest.js:
// - one request at a time, PACE_MS apart, backing off on errors;
// - each answered drug is appended to db/data/ddinter/site-harvest.progress.jsonl (git-ignored);
// - three failed attempts at one drug stop the run, keep the progress and write nothing;
// - the files are written only when every drug has answered.
// Requests name MedGuard's website, never a person. The site's content is CC BY-NC-SA 4.0,
// as the files are.
//
// It calls the site (about two hours), so it is NOT part of db:rebuild.
//
// Usage: node db/ddinter-site-harvest.js     (npm run db:ddinter-site-harvest)
//   To resume after a stop, run it again. To start over, delete the progress file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import { readProgress } from './phfda-harvest.js';
import { SITE, parseInteractResponse, mergeSitePairs, provenSiteLevels, conflictRows, idNumber } from './ddinter-site.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(here, 'data', 'ddinter');
const PROGRESS = path.join(DIR, 'site-harvest.progress.jsonl');
const USER_AGENT = 'MedGuard/1.0 (non-commercial student project; https://medguard-501507.web.app)';

const PACE_MS = 2000;
const ERROR_WAIT_MS = 30000;
const ATTEMPTS = 3;
const PAGE = 5000;

/**
 * Fetches every drug in ids, and every partner they name, not yet in the progress file.
 * Resolves with id -> rows (null for a drug the site has no page for, a 404). Rejects,
 * keeping the progress, when one drug fails ATTEMPTS times.
 */
async function harvestSite({ ids, fetchDrug, progressFile, wait = sleep, log = console.log }) {
  const byDrug = new Map();
  const queue = [...ids];
  const queued = new Set(ids);
  const enqueue = (rows) => {
    for (const r of rows ?? []) {
      if (!queued.has(r.partnerId)) { queued.add(r.partnerId); queue.push(r.partnerId); }
    }
  };
  const done = new Map(readProgress(progressFile).map((l) => [l.id, l]));
  for (const l of done.values()) enqueue(l.rows);

  const started = Date.now();
  let first = true;
  async function answerFor(id) {
    for (let attempt = 1; ; attempt++) {
      if (!first) await wait(attempt === 1 ? PACE_MS : ERROR_WAIT_MS * (attempt - 1));
      first = false;
      let answer;
      try {
        answer = await fetchDrug(id);
      } catch (err) {
        answer = { status: null, error: err };
      }
      if (answer.status === 200 || answer.status === 404) return answer;
      const why = answer.error?.message ?? `HTTP ${answer.status}`;
      if (attempt === ATTEMPTS) throw new Error(`${id} failed ${ATTEMPTS} times (last: ${why}); progress is kept, run again to resume`);
      log(`${id}: ${why}, attempt ${attempt} of ${ATTEMPTS}`);
    }
  }

  let fetched = 0;
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    let line = done.get(id);
    if (!line) {
      const answer = await answerFor(id);
      const rows = answer.status === 200 ? answer.rows : null;
      line = { id, status: answer.status, total: rows?.length ?? 0, rows };
      fs.appendFileSync(progressFile, `${JSON.stringify(line)}\n`);
      enqueue(rows);
      if (++fetched % 50 === 0) {
        log(`${i + 1}/${queue.length} drugs, ${((Date.now() - started) / 60000).toFixed(1)} min`);
      }
    }
    byDrug.set(id, line.rows);
  }
  return byDrug;
}

/**
 * A session on the site: the page's CSRF token, and any cookie it sets. On 2026-10-24 the
 * page set none, and the feed answered with the token alone.
 */
async function openSession() {
  const res = await fetch(`${SITE}/server/drug-detail/DDInter554/`, {
    headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(120000),
  });
  const html = await res.text();
  const token = html.match(/csrfmiddlewaretoken: '([^']+)'/)?.[1];
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  if (res.status !== 200 || !token) {
    throw new Error(`could not open a session on ${SITE} (HTTP ${res.status})`);
  }
  return { token, cookie };
}

function siteFetcher() {
  let session = null;
  async function post(id, start) {
    session ??= await openSession();
    const body = new URLSearchParams({
      draw: '1', start: String(start), length: String(PAGE), 'search[value]': '', 'search[regex]': 'false',
      severity: '', mechanism: '', csrfmiddlewaretoken: session.token,
    });
    return fetch(`${SITE}/server/interact-with/${id}/`, {
      method: 'POST',
      body,
      headers: {
        'User-Agent': USER_AGENT,
        'x-requested-with': 'XMLHttpRequest',
        'X-CSRFToken': session.token,
        ...(session.cookie ? { cookie: session.cookie } : {}),
        referer: `${SITE}/server/drug-detail/${id}/`,
      },
      signal: AbortSignal.timeout(120000),
    });
  }
  return async function fetchDrug(id) {
    const rows = [];
    let total = null;
    let refreshed = false;
    while (total === null || rows.length < total) {
      const res = await post(id, rows.length);
      if (res.status === 403 && !refreshed) { await res.arrayBuffer(); session = null; refreshed = true; continue; }
      if (res.status !== 200) { await res.arrayBuffer(); return { status: res.status, rows: null }; }
      const page = parseInteractResponse(await res.json());
      total = page.total;
      if (page.rows.length === 0 && rows.length < total) throw new Error(`${id}: ${total} promised, ${rows.length} served`);
      rows.push(...page.rows);
    }
    return { status: 200, rows };
  };
}

// The pairs the site lists at two levels, kept at the worse (db/ddinter-site.js conflictRows).
const conflictsCsv = (rows) => csvFile('ddinter_id_a,ddinter_id_b,level,levels', rows.map((r) => [r.a, r.b, r.level, r.levels]));

const csv = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csvFile = (header, rows) => [header, ...rows.map((r) => r.map(csv).join(','))].join('\n') + '\n';
function writeAtomic(file, text) {
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}

async function main() {
  loadEnv(path.join(here, '..', '.env'));
  const pool = new pg.Pool(adminPoolConfig());
  let drugs, filePairs;
  try {
    ({ rows: drugs } = await pool.query(
      'SELECT ddinter_id, drug_name FROM medguard.drugs WHERE ddinter_id IS NOT NULL ORDER BY drug_id'));
    // The files' own rows: once the site's are imported beside them, only source 'file'.
    const { rowCount: hasSource } = await pool.query(
      "SELECT 1 FROM information_schema.columns WHERE table_schema = 'medguard' AND table_name = 'interactions' AND column_name = 'source'");
    ({ rows: filePairs } = await pool.query(`
      SELECT d1.ddinter_id AS x, d2.ddinter_id AS y, i.level
      FROM medguard.interactions i
      JOIN medguard.drugs d1 ON d1.drug_id = i.drug_id_1
      JOIN medguard.drugs d2 ON d2.drug_id = i.drug_id_2
      WHERE d1.ddinter_id IS NOT NULL AND d2.ddinter_id IS NOT NULL ${hasSource ? "AND i.source = 'file'" : ''}`));
  } finally {
    await pool.end();
  }
  console.log(`${drugs.length} DDInter ids to start from; resuming from ${PROGRESS} if present.`);

  const byDrug = await harvestSite({ ids: drugs.map((d) => d.ddinter_id), fetchDrug: siteFetcher(), progressFile: PROGRESS });
  const { pairs, conflicts, names } = mergeSitePairs(byDrug);

  // The proof: every pair both sources hold, by site level and file word.
  const siteLevel = new Map(pairs.map((p) => [`${p.a}|${p.b}`, p]));
  const counts = new Map();
  const shared = [];
  for (const f of filePairs) {
    const [a, b] = idNumber(f.x) < idNumber(f.y) ? [f.x, f.y] : [f.y, f.x];
    const p = siteLevel.get(`${a}|${b}`);
    if (!p) continue;
    shared.push({ a, b, siteLevel: p.level, fileLevel: f.level });
    const key = `${p.level}|${f.level}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const overlap = [...counts].map(([k, n]) => {
    const [s, fileLevel] = k.split('|');
    return { siteLevel: Number(s), fileLevel, pairs: n };
  }).sort((x, y) => y.siteLevel - x.siteLevel || y.pairs - x.pairs);
  console.log('\nshared pairs, by site level and file word:');
  for (const o of overlap) console.log(`  ${o.siteLevel}\t${o.fileLevel}\t${o.pairs}`);
  const mapping = provenSiteLevels(overlap, [...new Set(pairs.map((p) => p.level))]);
  console.log(`mapping: ${[...mapping].map(([n, w]) => `${n}=${w}`).join(', ')}`);

  const disagreements = shared.filter((s) => mapping.get(s.siteLevel) !== s.fileLevel);
  const nameOf = new Map(drugs.map((d) => [d.ddinter_id, d.drug_name]));
  for (const [id, name] of names) if (!nameOf.has(id)) nameOf.set(id, name);
  const ids = [...new Set([...byDrug.keys(), ...names.keys()])].sort((x, y) => idNumber(x) - idNumber(y));
  const answered = ids.filter((id) => byDrug.get(id));

  writeAtomic(path.join(DIR, 'site-pairs.csv'), csvFile('ddinter_id_a,ddinter_id_b,level,mechanism',
    pairs.map((p) => [p.a, p.b, mapping.get(p.level), p.mechanism.join(';')])));
  writeAtomic(path.join(DIR, 'site-drugs.csv'), csvFile('ddinter_id,drug_name,answered',
    ids.map((id) => [id, nameOf.get(id), byDrug.get(id) ? 't' : 'f'])));
  writeAtomic(path.join(DIR, 'site-conflicts.csv'), conflictsCsv(conflictRows(conflicts, mapping)));
  writeAtomic(path.join(DIR, 'site-disagreements.csv'), csvFile('ddinter_id_a,drug_a,ddinter_id_b,drug_b,site_level,file_level',
    disagreements.map((s) => [s.a, nameOf.get(s.a), s.b, nameOf.get(s.b), mapping.get(s.siteLevel), s.fileLevel])));
  writeAtomic(path.join(DIR, 'site-harvest.json'), `${JSON.stringify({
    source: `DDInter 2.0 website (${SITE}), POST /server/interact-with/<DDInterID>/ for every drug`,
    licence: 'CC BY-NC-SA 4.0',
    harvested: new Date().toISOString().slice(0, 10),
    drugs: ids.length,
    drugsAnswered: answered.length,
    pairs: pairs.length,
    conflicts,
    mapping: overlap,
    disagreements: disagreements.length,
  }, null, 1)}\n`);
  fs.rmSync(PROGRESS);

  console.log(`\ndrugs ${ids.length} (answered ${answered.length}, no page ${ids.length - answered.length})`);
  console.log(`pairs ${pairs.length}, of which shared with the files ${shared.length}; set aside as two-level ${conflicts.length}`);
  console.log(`shared pairs whose mapped word differs from the file's: ${disagreements.length}`);
  console.log(`digoxin (DDInter554) rows: ${byDrug.get('DDInter554')?.length}`);
  const dig = pairs.find((p) => p.a === 'DDInter76' && p.b === 'DDInter554');
  console.log(`amiodarone + digoxin: ${dig ? mapping.get(dig.level) : 'absent'}`);
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (entry && import.meta.url === entry) {
  main().catch((err) => {
    console.error(`Harvest stopped, nothing written: ${err.message}`);
    process.exit(1);
  });
}

export { harvestSite, conflictsCsv, PACE_MS };
