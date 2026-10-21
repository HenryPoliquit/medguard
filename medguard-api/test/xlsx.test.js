import { test } from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWorkbook } from '../db/xlsx.js';

// Run against the real PNDF release, the only workbook this reader has to read. Every
// expected value was read from the same file with openpyxl, an independent reader.
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'db', 'data', 'pndf-2026-09.xlsx');
const book = readWorkbook(FILE);

test('reads every row of a sheet, the title rows included', () => {
  assert.equal(book.rows('Masterlist').length, 1965);
  assert.equal(book.rows('genlvl1').length, 643);
});

test('puts each cell in its own column and leaves the gaps empty', () => {
  assert.deepEqual(book.rows('Masterlist')[5].slice(0, 8), [
    'SM0029-01', 'SM00290310102000000000000000000', 'J05AF06', 'No',
    'Abacavir (as Sulfate)', null, '300 mg Tablet', null,
  ]);
  const banner = book.rows('Foreword')[1];
  assert.deepEqual(banner.slice(0, 3), [null, 'PNDF', 'FOREWORD']);
  assert.equal(banner[10], 'September 2026 Version   ·   Data Release');
});

test('keeps text as text, so an id keeps its leading zeros, and numbers as numbers', () => {
  assert.deepEqual(book.rows('genlvl1')[5], ['001', 'Abacavir', null, 'Abacavir']);
  assert.deepEqual(book.rows('routemap')[5], [1, 'SM00290310102000000000000000000', '20', 'Oral']);
});

test('a formula with no stored result reads as empty, not as zero', () => {
  assert.equal(book.rows('Masterlist')[1][19], null);
});

test('decodes escaped characters and keeps line breaks', () => {
  assert.equal(book.rows('Code Architecture')[61][4], '<API> (as <Salt>)');
  assert.equal(book.rows('Masterlist')[8][6],
    'Solution, 1 L in Bag\nComposed of:\nNa+ = 130 mmol/L\nK+ = 4 mmol/L\nCa++ = 3 mmol/L\nCl- = 109 mmol/L');
});

test('a sheet the workbook does not have is an error, not an empty table', () => {
  assert.throws(() => book.rows('Masterlst'), /Masterlst/);
});
