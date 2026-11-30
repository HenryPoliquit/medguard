import test from 'node:test';
import assert from 'node:assert';
import { titleCaseBrand } from '../db/brand-case.js';

test('an all-caps brand is title-cased', () => {
  assert.equal(titleCaseBrand('BIOGESIC'), 'Biogesic');
  assert.equal(titleCaseBrand('DORMICUM'), 'Dormicum');
  assert.equal(titleCaseBrand('KEYTRUDA'), 'Keytruda');
  assert.equal(titleCaseBrand('PANADOL SOLUBLE'), 'Panadol Soluble');
});

test('a deliberately-cased brand is left exactly alone', () => {
  assert.equal(titleCaseBrand('Panadol Extra'), 'Panadol Extra');
  assert.equal(titleCaseBrand('Tylenol PM'), 'Tylenol PM');
  assert.equal(titleCaseBrand('Excedrin Quick Tab'), 'Excedrin Quick Tab');
});

test('short acronyms keep their capitals', () => {
  assert.equal(titleCaseBrand('YSP IBUPROFEN'), 'YSP Ibuprofen');
  assert.equal(titleCaseBrand('VOLTAREN SR 75'), 'Voltaren SR 75');
  assert.equal(titleCaseBrand('TOLTERODINE MEVON IR'), 'Tolterodine Mevon IR');
  assert.equal(titleCaseBrand('APIGAT 5 FILM'), 'Apigat 5 Film');
});

test('short words are cased even though they are short', () => {
  assert.equal(titleCaseBrand('ILIADIN FOR NOSE'), 'Iliadin For Nose');
  assert.equal(titleCaseBrand('NEW TONIN L'), 'New Tonin L');
});

test('each hyphenated part is cased on its own', () => {
  assert.equal(titleCaseBrand('S-OROPRAM FC'), 'S-Oropram FC');
  assert.equal(titleCaseBrand('CAMCOLIT-400'), 'Camcolit-400');
  assert.equal(titleCaseBrand('PMS-NYSTATIN'), 'PMS-Nystatin');
});

test('digits, symbols and strengths are untouched', () => {
  assert.equal(titleCaseBrand('IFIMOL*500'), 'Ifimol*500');
  assert.equal(titleCaseBrand('ACET 120 SUPPOSITORIES'), 'Acet 120 Suppositories');
  assert.equal(titleCaseBrand('S-2'), 'S-2');
});

test('the decision is per word, not per string', () => {
  // One deliberate lowercase word must not freeze its shouting neighbours.
  assert.equal(
    titleCaseBrand('FLUIMUCIL GRANULES /sachet'),
    'Fluimucil Granules /sachet',
  );
  assert.equal(titleCaseBrand('Infusol NS'), 'Infusol NS');
});

test('it is idempotent', () => {
  for (const s of ['BIOGESIC', 'YSP IBUPROFEN', 'Panadol Extra', 'S-OROPRAM FC', 'ACET 120']) {
    assert.equal(titleCaseBrand(titleCaseBrand(s)), titleCaseBrand(s), s);
  }
});

test('empty and missing input are safe', () => {
  assert.equal(titleCaseBrand(''), '');
  assert.equal(titleCaseBrand(null), '');
  assert.equal(titleCaseBrand(undefined), '');
});

test('a bracketed or symbol-prefixed word is cased on its first letter', () => {
  assert.equal(titleCaseBrand('AXCEL PARACETAMOL-120 (CHERRY)'), 'Axcel Paracetamol-120 (Cherry)');
  assert.equal(titleCaseBrand('(ORANGE)'), '(Orange)');
});
