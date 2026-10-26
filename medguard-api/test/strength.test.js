// Reading and pairing a register's strengths. No database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normaliseStrength, strengthPart, phStrengths, sgStrengths, rxnormStrengths,
} from '../db/strength.js';

test('normaliseStrength tidies spacing and case, never a number or unit', () => {
  for (const [raw, want] of [
    ['120mg/5mL', '120 mg/5 mL'], ['120 mg/ 5 mL', '120 mg/5 mL'], ['250 mg / 5 mL', '250 mg/5 mL'],
    ['65.0 mg', '65.0 mg'], ['500 MG', '500 mg'], ['32 MG/ML', '32 mg/mL'], ['70 UNT/ML', '70 units/mL'],
    ['500 mcg', '500 mcg'], ['5% w/v', '5% w/v'],
  ]) assert.equal(normaliseStrength(raw), want);
  assert.equal(normaliseStrength('Tablet'), null);
});

test('strengthPart keeps the strength and drops form and flavour', () => {
  assert.equal(strengthPart('500 mg Tablet'), '500 mg');
  assert.equal(strengthPart('250 mg/5mL Syrup (Melon Flavor) Syrup'), '250 mg/5 mL');
  assert.equal(strengthPart('100 mg / mL Suspension (Oral Drops) [Orange Sugar Free]'), '100 mg/mL');
  assert.equal(strengthPart('Cream'), null);
});

test('strengthPart refuses a number that has no unit', () => {
  assert.equal(strengthPart('1,000 mg Tablet'), null);
  assert.equal(strengthPart('30 Tablets'), null);
});

test('phStrengths pairs in order and shares a denominator', () => {
  assert.deepEqual(phStrengths('10 mg/ 2 mg/ 500 mg Tablet', 3), ['10 mg', '2 mg', '500 mg']);
  assert.deepEqual(phStrengths('2.5 mg/500 mcg/125 mg per 5 mL Syrup', 3), ['2.5 mg/5 mL', '500 mcg/5 mL', '125 mg/5 mL']);
  assert.deepEqual(phStrengths('200 mg/325 mg Tablet', 2), ['200 mg', '325 mg']);
  assert.deepEqual(phStrengths('250 mg/5 mL Syrup', 1), ['250 mg/5 mL']);
  assert.deepEqual(phStrengths('1% w/w Topical Cream', 1), ['1% w/w']);
});

test('phStrengths refuses a count that does not match', () => {
  assert.equal(phStrengths('150 mg/2 mg/150 mg/25 mg/25 mg Tablet', 4), null);
  assert.equal(phStrengths('Tablet', 1), null);
  // "250 mg/5 mL" is one strength with a denominator, not two ingredients' amounts.
  assert.equal(phStrengths('250 mg/5 mL Syrup', 2), null);
  // An amount with no unit is not paired with anything.
  assert.equal(phStrengths('10/20 mg Tablet', 2), null);
});

test('a strength cut off before its denominator word is refused, not shortened', () => {
  assert.equal(strengthPart('1 mg/dose'), null);
  assert.equal(sgStrengths('500 mg/vial', 1), null);
  assert.equal(phStrengths('100 mg per tab', 1), null);
});

test('normaliseStrength spaces a percentage from its basis', () => {
  assert.equal(normaliseStrength('2.5%w/w'), '2.5% w/w');
  assert.equal(normaliseStrength('0.05 %w/v'), '0.05% w/v');
  assert.deepEqual(sgStrengths('2.5%w/w&&2.5%w/w', 2), ['2.5% w/w', '2.5% w/w']);
});

test('sgStrengths splits on && and refuses a mismatch', () => {
  assert.deepEqual(sgStrengths('65.0 mg&&500 mg', 2), ['65.0 mg', '500 mg']);
  assert.deepEqual(sgStrengths('500mg', 1), ['500 mg']);
  assert.equal(sgStrengths('65mg&&500mg', 3), null);
  assert.equal(sgStrengths('', 1), null);
});

test('rxnormStrengths pairs each component with its ingredient by name', () => {
  assert.deepEqual(
    rxnormStrengths('hydrochlorothiazide 25 MG / triamterene 37.5 MG Oral Tablet', ['triamterene', 'hydrochlorothiazide']),
    ['37.5 mg', '25 mg']);
  assert.deepEqual(rxnormStrengths('acetaminophen 500 MG Oral Tablet', ['acetaminophen']), ['500 mg']);
  assert.equal(rxnormStrengths('ampicillin 100 MG/ML / sulbactam 50 MG/ML Injectable Solution', ['ampicillin']), null);
});

test('rxnormStrengths lets a salt word follow the ingredient name', () => {
  assert.deepEqual(
    rxnormStrengths('pseudoephedrine hydrochloride 6 MG/ML / triprolidine hydrochloride 0.25 MG/ML Oral Solution [A-Phedrin]',
      ['pseudoephedrine', 'triprolidine']),
    ['6 mg/mL', '0.25 mg/mL']);
  // A name that does not start with the ingredient (a quantity or a word before it) is not paired.
  assert.equal(rxnormStrengths('5 ML lymphocyte immune globulin 50 MG/ML Injection', ['lymphocyte immune globulin']), null);
  assert.equal(rxnormStrengths('Sensor aripiprazole 10 MG Oral Tablet', ['aripiprazole']), null);
});

test('rxnormStrengths never pairs a component that two ingredients claim', () => {
  assert.equal(rxnormStrengths('norethindrone acetate 1 MG / ethinyl estradiol 0.02 MG Oral Tablet',
    ['norethindrone', 'norethindrone acetate']), null);
  assert.equal(rxnormStrengths('acetaminophen 500 MG / codeine 30 MG Oral Tablet', ['acetaminophen', 'ibuprofen']), null);
});

test('a zero amount is never a strength, so its pairing is null', () => {
  // Register typos: Tribact's clotrimazole "0 mg", Bildorz T's dorzolamide "0 mg/mL".
  assert.equal(strengthPart('0 mg Tablet'), null);
  assert.equal(strengthPart('0.0 mg/mL Solution'), null);
  assert.equal(strengthPart('0% w/w Cream'), null);
  assert.equal(phStrengths('0 mg/ 1 mg/ 500 mcg (1%/ 0.1%/ 0.05% w/w) Cream', 3), null);
  assert.equal(phStrengths('0 mg/5 mg per mL (2.0%/0.5% w/v) Sterile Ophthalmic Solution', 2), null);
  assert.equal(sgStrengths('0 mg&&500 mg', 2), null);
  assert.equal(rxnormStrengths('acetaminophen 0 MG Oral Tablet', ['acetaminophen']), null);
  // A fraction below one is an amount.
  assert.equal(strengthPart('0.5 mg Tablet'), '0.5 mg');
  assert.deepStrictEqual(phStrengths('0.05 mg/10 mg Tablet', 2), ['0.05 mg', '10 mg']);
  assert.equal(strengthPart('10 mg Tablet'), '10 mg');
});
