#!/usr/bin/env node
// Reads db/data/pndf-2022-11.pdf (checked by SHA-256) into db/data/pndf-2022-11.json; run once,
// needs Python pypdf.
// Fix misreads in CORRECTIONS_2022 (db/pndf-pdf.js), never the JSON by hand.

import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  PDF_SHA256, TITLE, nameLines, rowsOf, entriesFromLines, staleCorrections2022,
} from './pndf-pdf.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PDF = path.join(__dirname, 'data', 'pndf-2022-11.pdf');
const OUT = path.join(__dirname, 'data', 'pndf-2022-11.json');

const READ_PAGES = `
import sys, pypdf
sys.stdout.reconfigure(encoding='utf-8')
sys.stdout.write('\\f'.join(p.extract_text(extraction_mode='layout') for p in pypdf.PdfReader(sys.argv[1]).pages))
`;

const sha256 = crypto.createHash('sha256').update(fs.readFileSync(PDF)).digest('hex');
if (sha256 !== PDF_SHA256) throw new Error(`${PDF} is not the November 2022 list (SHA-256 ${sha256})`);

const pages = execFileSync('python', ['-I', '-c', READ_PAGES, PDF], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\f');
const lines = pages.flatMap(nameLines);
const rows = rowsOf(lines);
const stale = staleCorrections2022(rows);
if (stale.length) throw new Error(`corrections no row needs: ${stale.join('; ')}`);

const seen = new Set();
const read = entriesFromLines(lines);
const nameless = read.filter((e) => !e.name || e.parts?.some((p) => !p.name));
if (nameless.length) throw new Error(`entries with no name: ${JSON.stringify(nameless)}`);
const entries = read
  .filter((e) => !seen.has(JSON.stringify(e)) && seen.add(JSON.stringify(e)))
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));
const crossReferences = rows.filter((r) => /\(see\b/i.test(r));

fs.writeFileSync(OUT, `${JSON.stringify({
  source: 'pndf-2022-11',
  title: TITLE,
  sha256,
  extracted: new Date().toISOString().slice(0, 10),
  entries,
}, null, 2)}\n`);
console.log(`${pages.length} pages, ${rows.length} rows: ${entries.length} entries `
  + `(${entries.filter((e) => e.parts).length} combinations), ${crossReferences.length} cross-references skipped.`);
console.log(`  cross-references: ${crossReferences.join('; ')}`);
console.log(`Wrote ${path.relative(process.cwd(), OUT)}.`);
