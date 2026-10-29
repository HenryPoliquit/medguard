import { test } from 'node:test';
import assert from 'node:assert';
import { nameLines, entriesFromLines, CORRECTIONS_2022, staleCorrections2022 } from '../db/pndf-pdf.js';

// Name-column lines as nameLines gives them: `row` when something starts in the route column
// on that line, `gap` when a line with an empty name column (or a page break) came before.
const L = (...lines) => lines.map((l) => (typeof l === 'string' ? { text: l, row: false, gap: false } : l));
const names = (lines) => entriesFromLines(L(...lines)).map((e) => e.name);

// Lines copied from pypdf's layout text of the November 2022 list, page 17.
const page17 = [
  '                                                               3',
  '   Active Ingredient                               Route of Administration',
  '                                                   Pharmaceutical Forms and Strengths',
  'Aminophylline (theophylline                    Inj.:       25 mg/mL, 10 mL ampul (IV)',
  'ethylenediamine) (1)',
  'Amiodarone (as hydrochloride)                  Oral:     200 mg tablet',
  '(2)                                            Inj.:       50 mg/mL, 3 mL ampul (IV) (2)',
  'Amlodipine                                     Oral:     5 mg and 10 mg tablet',
  '(as besilate/camsylate)',
  'Amoxicillin (as trihydrate)                    Oral:     250 mg and 500 mg capsule',
  '                                                            100 mg/mL granules/powder for drops',
  'Amoxicillin + Potassium',
].join('\n');

test("the name column is read below the header, up to the page's route column", () => {
  assert.deepStrictEqual(nameLines(page17), [
    { text: 'Aminophylline (theophylline', row: true, gap: true },
    { text: 'ethylenediamine) (1)', row: false, gap: false },
    { text: 'Amiodarone (as hydrochloride)', row: true, gap: false },
    { text: '(2)', row: true, gap: false },
    { text: 'Amlodipine', row: true, gap: false },
    { text: '(as besilate/camsylate)', row: false, gap: false },
    { text: 'Amoxicillin (as trihydrate)', row: true, gap: false },
    { text: 'Amoxicillin + Potassium', row: false, gap: true },
  ]);
});

test('a page with no table header has no name column', () => {
  assert.deepStrictEqual(nameLines('ABBREVIATIONS AND SYSTEM OF MEASUREMENTS\nmg     -    Milligram'), []);
});

test('a salt in "(as …)" is the salt, and a footnote marker line is no part of the name', () => {
  assert.deepStrictEqual(entriesFromLines(L('Amiodarone (as hydrochloride)', '(2)')), [
    { name: 'Amiodarone', salt: 'hydrochloride', suffix: null, otherNames: [] },
  ]);
  assert.deepStrictEqual(names(['Ampicillin (as sodium salt)', '(1) *Reserve Antimicrobial']), ['Ampicillin']);
  // "(as sodium salt)" is the salt the 2026 release writes "(as Sodium)".
  assert.strictEqual(entriesFromLines(L('Ampicillin (as sodium salt)'))[0].salt, 'sodium');
  assert.deepStrictEqual(names(['Dopamine (as hydrochloride) (1,', '2)']), ['Dopamine']);
  assert.deepStrictEqual(names(['Voriconazole (Inj. - *Reserve', { text: 'Antimicrobial', row: true, gap: false }]), ['Voriconazole']);
  // A bracket opening on a number is a footnote only where the PDF lost its ")", at the end.
  assert.deepStrictEqual(entriesFromLines(L('Fomepizole (4 – methylprazole)', '(1, 2)'))[0].otherNames, ['4 – methylprazole']);
});

test('a name that wraps is one entry, never two', () => {
  assert.deepStrictEqual(names(['Amino Acid Solutions for Hepatic', 'Failure']), ['Amino Acid Solutions for Hepatic Failure']);
  // A line ending in "+", or an open bracket, carries on even when the next line starts a route.
  assert.deepStrictEqual(
    names(['Ipratropium (as bromide) +', { text: 'Fenoterol (as hydrobromide)', row: true, gap: false }]),
    ['Ipratropium + Fenoterol'],
  );
  assert.deepStrictEqual(names(['Chloroquine (as phosphate or', { text: 'diphosphate)', row: true, gap: false }]), ['Chloroquine']);
});

test('a bracket the PDF never closes stops at the next line that starts a route', () => {
  assert.deepStrictEqual(names([
    'Modified Fluid Gelatin (polymerisate of degraded', 'succinylated gelatin',
    { text: 'Monobasic/Dibasic Sodium', row: true, gap: false },
  ]), ['Modified Fluid Gelatin', 'Monobasic/Dibasic Sodium Phosphate']);
  assert.deepStrictEqual(names(['Vecuronium (as bromide) (1', { text: 'Verapamil (as hydrochloride)', row: true, gap: false }]), [
    'Vecuronium', 'Verapamil',
  ]);
});

test('a line starting a route, or after a gap, starts a new entry', () => {
  assert.deepStrictEqual(names(['Allopurinol', { text: 'Alprazolam (A1)', row: true, gap: false }]), ['Allopurinol', 'Alprazolam']);
  assert.deepStrictEqual(names(['Ethinylestradiol + Norgestrel', { text: 'Etonogestrel', row: false, gap: true }]), [
    'Ethinylestradiol + Norgestrel', 'Etonogestrel',
  ]);
  // A footnote line ends its entry: Combined Glucose-Amino Acid has no route on its own line.
  assert.deepStrictEqual(names(['Colistin', '*Reserve Antimicrobial', 'Combined Glucose-Amino Acid', 'Solutions']), [
    'Colistin', 'Combined Glucose-Amino Acid Solutions',
  ]);
});

test('a cross-reference is not a listing of its own', () => {
  assert.deepStrictEqual(entriesFromLines(L('Amoxicillin + Potassium', 'Clavulanate (see Co-Amoxiclav)')), []);
  assert.deepStrictEqual(names(['Adrenaline (see Epinephrine)']), []);
});

test('"OR" lists both alternatives', () => {
  assert.deepStrictEqual(names(['Divalproex Sodium', 'OR', 'Sodium Valproate + Valproic', 'Acid']), [
    'Divalproex Sodium', 'Sodium Valproate + Valproic Acid',
  ]);
});

test('a bracket that is not a salt or a marker is another name', () => {
  assert.deepStrictEqual(entriesFromLines(L('Methimazole (thiamazole)')), [
    { name: 'Methimazole', salt: null, suffix: null, otherNames: ['thiamazole'] },
  ]);
  assert.deepStrictEqual(entriesFromLines(L('Phytomenadione (phytonadione,', 'vitamin K1)'))[0].otherNames, ['phytonadione', 'vitamin K1']);
});

test('"A + B" is a combination of its parts, each read as an entry is', () => {
  assert.deepStrictEqual(entriesFromLines(L('Fluticasone (as propionate) +', 'Salmeterol (as xinafoate)')), [{
    name: 'Fluticasone + Salmeterol', salt: null, suffix: null, otherNames: [],
    parts: [
      { name: 'Fluticasone', salt: 'propionate', suffix: null, otherNames: [] },
      { name: 'Salmeterol', salt: 'xinafoate', suffix: null, otherNames: [] },
    ],
  }]);
  // Cotrimoxazole names its parts in its bracket.
  assert.deepStrictEqual(entriesFromLines(L('Cotrimoxazole', '(sulfamethoxazole +', 'trimethoprim)')), [{
    name: 'Cotrimoxazole', salt: null, suffix: null, otherNames: [],
    parts: [
      { name: 'sulfamethoxazole', salt: null, suffix: null, otherNames: [] },
      { name: 'trimethoprim', salt: null, suffix: null, otherNames: [] },
    ],
  }]);
  assert.deepStrictEqual(entriesFromLines(L('Co-Amoxiclav')).length, 1);
});

test("co-amoxiclav's clavulanate is clavulanic acid, as the 2026 release names it", () => {
  assert.deepStrictEqual(entriesFromLines(L('Co-Amoxiclav (amoxicillin +', 'potassium clavulanate)'))[0].parts, [
    { name: 'amoxicillin', salt: null, suffix: null, otherNames: [] },
    { name: 'clavulanic acid', salt: 'potassium clavulanate', suffix: null, otherNames: [] },
  ]);
});

test('the PDF\'s look-alike characters are read as plain text', () => {
  assert.deepStrictEqual(names(['All‐in‐one Admixtures']), ['All-in-one Admixtures']);
  assert.deepStrictEqual(names(['Lactated Ringer’s Solution']), ['Lactated Ringer\'s Solution']);
  assert.deepStrictEqual(names(['Isosorbide-5-Mononitrate']), ['Isosorbide-5-Mononitrate']);
});

test('a correction replaces the row it is keyed by, and an unused one is reported', () => {
  const [key, value] = Object.entries(CORRECTIONS_2022).find(([, v]) => v.length === 1);
  assert.deepStrictEqual(names([key]), [entriesFromLines(L(value[0]))[0].name]);
  assert.deepStrictEqual(staleCorrections2022([]), Object.keys(CORRECTIONS_2022));
  assert.deepStrictEqual(staleCorrections2022(Object.keys(CORRECTIONS_2022)), []);
});
