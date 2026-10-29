// Pure helpers for db/pndf-2022-extract.js: reading the Philippine National Formulary
// Essential Medicines List "as of November 02, 2022" (a PDF) into the entries
// db/pndf-normalise.js's matcher takes. No I/O, so every rule is tested without the PDF
// (test/pndf-pdf.test.js). Every rule here came from a line of that PDF.
//
// The PDF is an OCR text layer (Acrobat Paper Capture), read through pypdf's layout mode,
// which keeps each line's spaces and the table's columns: the active ingredient, then the
// route column ("Oral:", "Inj.:") with the forms and strengths. Only names are read; its
// strengths and forms are not reliable (spec §2). A name wraps over several lines, and the
// PDF holds no row borders and changes its line spacing with the font mid-page, so where an
// entry ends is decided from the text: see rowsOf.

export const PDF_SHA256 = '92d13995c277006454b70b96e371ca78a9685273287307fde1757b5bdf286309';
export const TITLE = 'Philippine National Formulary Essential Medicines List, 8th edition (as of November 02, 2022)';

// Rows the rules below read wrongly, keyed by the row as read, each the rows it stands for
// ([] drops it). Applied before an entry is parsed, so the JSON is never edited by hand.
export const CORRECTIONS_2022 = {
  // "Clavulanate (see Co-Amoxiclav)" is a cross-reference starting its own line, which leaves
  // its first line alone; the formulary lists co-amoxiclav under its own name.
  'Amoxicillin + Potassium': [],
  // The second line also starts a route (Rectal:), so it reads as a row of its own.
  'Monobasic/Dibasic Sodium': ['Monobasic/Dibasic Sodium Phosphate'],
  Phosphate: [],
  // Two entries on consecutive lines, the second with no route on its own line.
  'Vitamin Intravenous, Fat-Soluble Vitamin Intravenous, Water-Soluble': [
    'Vitamin Intravenous, Fat-Soluble', 'Vitamin Intravenous, Water-Soluble',
  ],
  // One medicine written with a slash, as the combination it is; elsewhere a slash gives
  // alternatives ("Fusidate Sodium / Fusidic Acid"), so this is not a rule.
  'Sacubitril/Valsartan': ['Sacubitril + Valsartan'],
  // The salt written as the ingredient: the 2026 release has clavulanic acid (as potassium
  // clavulanate), which is the DDInter drug.
  'Co-Amoxiclav (amoxicillin + potassium clavulanate)': ['Co-Amoxiclav (amoxicillin + clavulanic acid (as potassium clavulanate))'],
};

// Rows a correction is keyed by that the PDF no longer produces, so the map cannot rot.
export const staleCorrections2022 = (rows) => Object.keys(CORRECTIONS_2022).filter((k) => !rows.includes(k));

const HEADER = 'Pharmaceutical Forms and Strengths';

// A page's name-column lines below the table header, each with `row` (something starts in
// the route column on that line) and `gap` (a line with an empty name column, or the page's
// start, came before it). The route column is the leftmost word ending in ":" after two
// spaces ("Oral:", "Inj.:", "Solution:"). A name running into it throws rather than misreads.
export function nameLines(pageText) {
  const lines = pageText.split('\n');
  const head = lines.findIndex((l) => l.includes(HEADER));
  if (head < 0) return [];
  const body = lines.slice(head + 1);
  const col = Math.min(...body.flatMap((l) => [...l.matchAll(/(?<= {2})\S+:(?=\s|$)/g)].map((m) => m.index)));
  if (!Number.isFinite(col)) throw new Error('a table page with no route column');
  const out = [];
  let gap = true;
  for (const line of body) {
    const text = line.slice(0, col).trim();
    if (!text) {
      gap = true;
      continue;
    }
    if (line[col - 1] && line[col - 1] !== ' ' && line[col] && line[col] !== ' ') {
      throw new Error(`a name runs into the route column: "${line.trim()}"`);
    }
    out.push({ text, row: /\S/.test(line.slice(col, col + 3)), gap });
    gap = false;
  }
  return out;
}

// Footnote markers: "(1, 2)", "(A1)", "(B)", "(1, 2, B)", and "(1" at the end where the PDF
// lost the bracket (never "(4 – methylprazole)"); "*Reserve Antimicrobial", once "(Inj. -
// *Reserve Antimicrobial"; ● marks a herbal medicine. None is part of a name.
const FOOTNOTE = String.raw`\((?:\d|[AB]\d?)(?:,\s*(?:\d|[AB]\d?))*,?(?:\)|$)`;
const stripMarkers = (s) => s
  .replace(new RegExp(FOOTNOTE, 'g'), ' ')
  .replace(/(?:\([^()]*)?\*Reserve Antimicrobial\)?/g, ' ')
  .replace(/●/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();
const endsWithMarker = (s) => new RegExp(`(?:${FOOTNOTE}|\\*Reserve Antimicrobial\\)?|●)$`).test(s);

const plain = (s) => s.replace(/[‐‑]/g, '-').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

// The bracket still open at the end of s, from its "(" on, or null.
function openBracket(s) {
  const opens = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(' || s[i] === '[') opens.push(i);
    else if ((s[i] === ')' || s[i] === ']') && opens.length) opens.pop();
  }
  return opens.length ? s.slice(opens[0]) : null;
}

// Whether t closes a bracket it did not open.
function closes(t) {
  let depth = 0;
  for (const ch of t) {
    if (ch === '(' || ch === '[') depth++;
    else if ((ch === ')' || ch === ']') && --depth < 0) return true;
  }
  return false;
}

// Whether line t carries on the row so far: a bracket left open ("Chloroquine (as phosphate
// or"), when t closes it or starts no route; the PDF lost some closing brackets ("Modified
// Fluid Gelatin (polymerisate of degraded", "Vecuronium (as bromide) (1"), so an open bracket
// never swallows the next route. Or a row ending in "+", "/", ",", "-", a joining word or
// "*Reserve" (its "Antimicrobial" wrapped); or t starting in lower case or "(".
function carries(row, { text: t, row: startsRoute }) {
  if (openBracket(row) && (closes(t) || !startsRoute)) return true;
  return /(?:[+/,-]|\b(?:and|for|of|or|in|to|with|as)|\*Reserve)$/i.test(row) || /^[a-z(]/.test(t);
}

// Name-column lines into rows, one per listed entry, as the PDF wrote them. A line carries on
// the row above when its text says so (carries); a footnote line ("(2)", "*Reserve
// Antimicrobial") is added to it and ends it, as does a footnote at a line's end; "OR" ends it
// and lists the next row too; a cross-reference starting a line ("Glycerin (see Glycerol)") is
// a row of its own. Otherwise a line starting a route, or after a gap, starts a row, and any
// other line carries on the row above.
export function rowsOf(lines) {
  const rows = [];
  let open = false;
  for (const line of lines) {
    const t = plain(line.text);
    const row = rows.at(-1);
    if (t === 'OR') {
      open = false;
    } else if (row !== undefined && !stripMarkers(t)) {
      rows[rows.length - 1] = `${row} ${t}`;
      open = false;
    } else if (row !== undefined && (carries(row, { ...line, text: t }) || (open && !line.row && !line.gap && !/^[A-Z].*\(see\b/.test(t)))) {
      rows[rows.length - 1] = `${row}${row.endsWith('-') ? '' : ' '}${t}`;
      open = !endsWithMarker(rows.at(-1));
    } else {
      rows.push(t);
      open = !endsWithMarker(t);
    }
  }
  return rows;
}

// The top-level bracket groups of s and the text outside them. A group left open runs to
// the end ("(Recombinant," whose ")" the PDF lost).
function brackets(s) {
  const groups = [];
  let outside = '';
  let depth = 0;
  let group = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') {
      if (depth++ > 0) group += ch;
    } else if ((ch === ')' || ch === ']') && depth > 0) {
      if (--depth > 0) group += ch;
      else groups.push(group.trim()), (group = '');
    } else if (depth > 0) group += ch;
    else outside += ch;
  }
  if (depth > 0) groups.push(group.trim());
  return { name: outside.replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim(), groups: groups.filter(Boolean) };
}

// One medicine: "(as X)" is its salt, "(as sodium salt)" the salt the 2026 release writes
// "(as Sodium)"; any other bracket is another name for it, split on commas ("Phytomenadione
// (phytonadione, vitamin K1)").
function single(s) {
  const { name, groups } = brackets(s);
  const salt = groups.find((g) => /^as\s/i.test(g))?.replace(/^as\s+/i, '').replace(/\s+salt$/i, '') ?? null;
  const otherNames = groups.filter((g) => !/^as\s/i.test(g)).flatMap((g) => g.split(/\s*,\s*/)).filter(Boolean);
  return { name, salt, suffix: null, otherNames };
}

// "A (as x) + B" is a combination of its parts, split on the "+" outside brackets; a name with
// none whose bracket has one ("Co-Amoxiclav (amoxicillin + potassium clavulanate)") takes its
// parts from there. A part is read as a single medicine is.
const topLevelParts = (s) => {
  const parts = [''];
  let depth = 0;
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    else if ((ch === ')' || ch === ']') && depth > 0) depth--;
    if (ch === '+' && depth === 0) parts.push('');
    else parts[parts.length - 1] += ch;
  }
  return parts.map((p) => p.trim()).filter(Boolean);
};

export function entryOf(row) {
  if (/\(see\b/i.test(row)) return null;
  const text = stripMarkers(row);
  const parts = topLevelParts(text);
  if (parts.length > 1) {
    const read = parts.map(single);
    return { name: read.map((p) => p.name).join(' + '), salt: null, suffix: null, otherNames: [], parts: read };
  }
  const { name, groups } = brackets(text);
  const inner = groups.find((g) => topLevelParts(g).length > 1);
  if (inner) return { name, salt: null, suffix: null, otherNames: [], parts: topLevelParts(inner).map(single) };
  return single(text);
}

// Name-column lines into entries: rows, corrected, then parsed; cross-references dropped.
export const entriesFromLines = (lines) => rowsOf(lines)
  .flatMap((row) => CORRECTIONS_2022[row] ?? [row])
  .map(entryOf)
  .filter(Boolean);
