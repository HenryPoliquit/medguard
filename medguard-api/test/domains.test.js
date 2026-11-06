import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { normaliseDomain, domainProblem, PUBLIC_MAIL_DOMAINS } from '../src/config/domains.js';

// docs/audit/2026-11-06-email-domains-spec.md: the database is the wall, and the API's own check only
// gives the reason in words. Both must refuse the same names.

test('a loosely typed domain is stored in one form', () => {
  assert.equal(normaliseDomain('  PGH.gov.ph '), 'pgh.gov.ph');
  assert.equal(normaliseDomain('@pgh.gov.ph'), 'pgh.gov.ph');
});

test('a domain is refused for its shape or for being public mail, and nothing else', () => {
  for (const d of ['pgh.gov.ph', 'medguard.demo', 'a-b.c.ph']) assert.equal(domainProblem(d), null, d);
  for (const d of ['localhost', 'pgh..ph', '-x.ph', 'x-.ph', 'pgh.gov.ph.', 'a@b.ph', 'pgh gov.ph', '']) {
    assert.equal(domainProblem(d), 'shape', d);
  }
  for (const d of ['gmail.com', 'yahoo.com.ph', 'proton.me']) assert.equal(domainProblem(d), 'public', d);
});

test('the database refuses the same public mail domains as the API', () => {
  const sql = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
  const start = sql.indexOf('pharmacist_domains_public_mail_chk CHECK (domain NOT IN (');
  assert.ok(start > -1, 'schema.sql has the public mail check');
  const body = sql.slice(start, sql.indexOf('))', start));
  const fromSchema = [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(fromSchema, PUBLIC_MAIL_DOMAINS);
});

test('the database refuses the same shape as the API', () => {
  const sql = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
  const shape = sql.match(/pharmacist_domains_shape_chk CHECK \(domain ~ '([^']+)'\)/);
  assert.ok(shape, 'schema.sql has the shape check');
  assert.equal(shape[1], '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$');
});
