#!/usr/bin/env node
// The November 2022 Essential Medicines List's names: reads db/data/pndf-2022-11.pdf and
// writes db/data/pndf-2022-11.json, which db:pndf imports as the source pndf-2022-11.
//
// A development tool, run once: db:rebuild reads only the committed JSON. Review the JSON
// against the PDF before committing it, page by page; a row the rules read wrongly goes in
// CORRECTIONS_2022 in db/pndf-pdf.js, never into the JSON by hand. The rules are there.
//
// The PDF is read by pypdf's layout mode (Python, `pip install pypdf`), which keeps the
// table's columns; nothing that runs MedGuard needs it. The PDF is checked against its
// SHA-256 first, so a different file is never read as this one.
//
// Usage:    node db/pndf-2022-extract.js   (npm run db:pndf-2022-extract)
// Requires: python on PATH with pypdf.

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
