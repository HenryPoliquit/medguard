// Reading a register's strength-and-form text as a dosage form and a route. No database.
import test from 'node:test';
import assert from 'node:assert';
import { presentationOf, routeFromRegister } from '../db/dosage-form.js';

test("a register's form text reads as a form and a route", () => {
  const cases = [
    ['10 mg/325 mg Tablet', 'tablet', 'oral'],
    ['10 mg Film-Coated Tablet', 'tablet', 'oral'],
    ['10 mg/mL Solution for IV Infusion', 'solution', 'parenteral'],
    ['1% w/w Topical Cream', 'cream', 'topical'],
    ['0.5% Eye Drops', 'drops', 'ophthalmic'],
    ['Acetaminophen 500 MG Oral Tablet', 'tablet', 'oral'],
    ['Hydrocortisone 10 MG/ML Injectable Solution', 'solution', 'parenteral'],
    ['250 mg/5 mL Suspension', 'suspension', null],
    ['Clotrimazole 100 MG Vaginal Tablet', 'tablet', 'vaginal'],
    ['Glycerin 1 G Rectal Suppository', 'suppository', 'rectal'],
  ];
  for (const [text, form, route] of cases) {
    assert.deepStrictEqual(presentationOf(text), { label: text, dosageForm: form, route }, text);
  }
});

test('a form nobody recognises has no route', () => {
  assert.deepStrictEqual(presentationOf('(see reverse formulation) Softgel Capsule'),
    { label: '(see reverse formulation) Softgel Capsule', dosageForm: 'capsule', route: 'oral' });
  assert.deepStrictEqual(presentationOf('Kit'), { label: 'Kit', dosageForm: null, route: null });
  // Two routes named, so neither is chosen.
  assert.strictEqual(presentationOf('Eye/Ear Drops').route, null);
});

test('a soft gel is a capsule, and a gel has no one usual route', () => {
  assert.deepStrictEqual(presentationOf('100 mg Soft Gel Capsule').dosageForm, 'capsule');
  assert.deepStrictEqual(presentationOf('100 mg Soft Gel Capsule').route, 'oral');
  assert.deepStrictEqual(presentationOf('100 mg Soft-Gel Capsule').dosageForm, 'capsule');
  // Dinoprostone cervical gel is not topical: a gel's route is stated or unknown.
  assert.deepStrictEqual(presentationOf('0.5 mg Cervical Gel'), { label: '0.5 mg Cervical Gel', dosageForm: 'gel', route: null });
  assert.strictEqual(presentationOf('1% w/w Topical Gel').route, 'topical');
  // "Emulgel" is a gel for the skin by name, so it says both (owner, 2026-10-27: the Philippine
  // Voltaren Emulgel was filed as plain diclofenac, the tablets' entry).
  assert.deepStrictEqual(presentationOf('1 g/100 g (1%) Emulgel'), { label: '1 g/100 g (1%) Emulgel', dosageForm: 'gel', route: 'topical' });
  assert.strictEqual(presentationOf('2.32% Emulgel Oral Gel').route, 'oral'); // a stated route still wins
  // A pharmacode "eye mark" on the pack says nothing about the route.
  assert.strictEqual(presentationOf('500 mg Capsule (with pharmacode eye mark)').route, 'oral');
});

test("Singapore's stated route is read, never guessed", () => {
  // HSA files oral pastes and teething gels under SUBMUCOSAL; a dental injection under BUCCAL.
  assert.strictEqual(routeFromRegister('SUBMUCOSAL'), null);
  assert.strictEqual(presentationOf('30 mg/ml injection', { route: 'BUCCAL' }).route, null);
  assert.strictEqual(routeFromRegister('AURICULAR (OTIC)'), 'otic');
  assert.strictEqual(routeFromRegister('INTRAVENOUS&&INTRAMUSCULAR'), 'parenteral');
  assert.strictEqual(routeFromRegister('ORAL&&VAGINAL'), null);
  assert.strictEqual(routeFromRegister('HEMODIALYSIS'), null);
  // A stated route wins over the form's usual one.
  assert.deepStrictEqual(presentationOf('5% w/v solution', { route: 'AURICULAR (OTIC)' }),
    { label: '5% w/v solution', dosageForm: 'solution', route: 'otic' });
  assert.strictEqual(presentationOf('500 mg tablet', { route: 'OTHERS' }).route, null);
});
