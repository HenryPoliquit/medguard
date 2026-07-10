const { test } = require('node:test');
const assert = require('node:assert');
const { severityFromLevel } = require('../src/util/severity');

test('Major → critical', () => {
  assert.equal(severityFromLevel('Major'), 'critical');
});

test('Moderate → caution', () => {
  assert.equal(severityFromLevel('Moderate'), 'caution');
});

test('Minor → caution', () => {
  assert.equal(severityFromLevel('Minor'), 'caution');
});

test('Unknown → caution', () => {
  assert.equal(severityFromLevel('Unknown'), 'caution');
});

test('case-insensitive / whitespace tolerant', () => {
  assert.equal(severityFromLevel('  major '), 'critical');
  assert.equal(severityFromLevel('MODERATE'), 'caution');
});

test('unrecognised / empty level fails safe to caution', () => {
  assert.equal(severityFromLevel('weird'), 'caution');
  assert.equal(severityFromLevel(''), 'caution');
  assert.equal(severityFromLevel(null), 'caution');
  assert.equal(severityFromLevel(undefined), 'caution');
});
