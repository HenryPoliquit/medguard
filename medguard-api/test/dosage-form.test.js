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

test("Singapore's stated route is read, never guessed", () => {
  assert.strictEqual(routeFromRegister('AURICULAR (OTIC)'), 'otic');
  assert.strictEqual(routeFromRegister('INTRAVENOUS&&INTRAMUSCULAR'), 'parenteral');
  assert.strictEqual(routeFromRegister('ORAL&&VAGINAL'), null);
  assert.strictEqual(routeFromRegister('HEMODIALYSIS'), null);
  // A stated route wins over the form's usual one.
  assert.deepStrictEqual(presentationOf('5% w/v solution', { route: 'AURICULAR (OTIC)' }),
    { label: '5% w/v solution', dosageForm: 'solution', route: 'otic' });
  assert.strictEqual(presentationOf('500 mg tablet', { route: 'OTHERS' }).route, null);
});
