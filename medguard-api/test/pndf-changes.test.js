import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';

// The medicines DOH circulars added to the PNDF since November 2022, read by hand
// (db/data/pndf-changes.json; docs/audit/2026-10-31-formulary-record.md). Each entry is a
// dated claim on a medicine's page, so its shape is checked before anything imports it.
const { changes } = JSON.parse(fs.readFileSync(new URL('../db/data/pndf-changes.json', import.meta.url), 'utf8'));

test('every recorded circular has a number, a date as printed, a subject, an https link and a medicine', () => {
  assert.ok(changes.length);
  for (const c of changes) {
    assert.match(c.circular, /^DC \d{4}-\d{4}(-[A-Z])?$/);
    assert.match(c.issued, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(c.issued > '2022-11-02' && c.issued <= '2026-09-30', c.circular);
    assert.ok(c.subject.trim(), c.circular);
    assert.match(c.url, /^https:\/\//);
    assert.ok(c.added.length && c.added.every((a) => a.name.trim() && (a.drug === null || a.drug.trim())), c.circular);
  }
});

test('a circular is recorded once, and a medicine is added once', () => {
  const circulars = changes.map((c) => c.circular);
  assert.deepStrictEqual(circulars, [...new Set(circulars)]);
  const names = changes.flatMap((c) => c.added.map((a) => a.name.toLowerCase()));
  assert.deepStrictEqual(names, [...new Set(names)]);
});
