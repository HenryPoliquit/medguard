// Pure helpers for db/pndf-2022-extract.js; tests in test/pndf-pdf.test.js. Only names are read:
// the PDF's OCR strengths are not reliable.

export const PDF_SHA256 = '92d13995c277006454b70b96e371ca78a9685273287307fde1757b5bdf286309';
export const TITLE = 'Philippine National Formulary Essential Medicines List, 8th edition (as of November 02, 2022)';

// Applied before parsing, so the JSON is never edited by hand.
export const CORRECTIONS_2022 = {
  'Amoxicillin + Potassium': [],
  'Monobasic/Dibasic Sodium': ['Monobasic/Dibasic Sodium Phosphate'],
  Phosphate: [],
  'Vitamin Intravenous, Fat-Soluble Vitamin Intravenous, Water-Soluble': [
    'Vitamin Intravenous, Fat-Soluble', 'Vitamin Intravenous, Water-Soluble',
  ],
  'Sacubitril/Valsartan': ['Sacubitril + Valsartan'],
  'Co-Amoxiclav (amoxicillin + potassium clavulanate)': ['Co-Amoxiclav (amoxicillin + clavulanic acid (as potassium clavulanate))'],
};

export const staleCorrections2022 = (rows) => Object.keys(CORRECTIONS_2022).filter((k) => !rows.includes(k));

const HEADER = 'Pharmaceutical Forms and Strengths';

// A name running into the route column throws rather than misreads.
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

const FOOTNOTE = String.raw`\((?:\d|[AB]\d?)(?:,\s*(?:\d|[AB]\d?))*,?(?:\)|$)`;
const stripMarkers = (s) => s
  .replace(new RegExp(FOOTNOTE, 'g'), ' ')
  .replace(/(?:\([^()]*)?\*Reserve Antimicrobial\)?/g, ' ')
  .replace(/●/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();
const endsWithMarker = (s) => new RegExp(`(?:${FOOTNOTE}|\\*Reserve Antimicrobial\\)?|●)$`).test(s);

const plain = (s) => s.replace(/[‐‑]/g, '-').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

function openBracket(s) {
  const opens = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(' || s[i] === '[') opens.push(i);
    else if ((s[i] === ')' || s[i] === ']') && opens.length) opens.pop();
  }
  return opens.length ? s.slice(opens[0]) : null;
}

function closes(t) {
  let depth = 0;
  for (const ch of t) {
    if (ch === '(' || ch === '[') depth++;
    else if ((ch === ')' || ch === ']') && --depth < 0) return true;
  }
  return false;
}

// The PDF lost some closing brackets, so an open bracket never swallows the next route.
function carries(row, { text: t, row: startsRoute }) {
  if (openBracket(row) && (closes(t) || !startsRoute)) return true;
  return /(?:[+/,-]|\b(?:and|for|of|or|in|to|with|as)|\*Reserve)$/i.test(row) || /^[a-z(]/.test(t);
}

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

function single(s) {
  const { name, groups } = brackets(s);
  const salt = groups.find((g) => /^as\s/i.test(g))?.replace(/^as\s+/i, '').replace(/\s+salt$/i, '') ?? null;
  const otherNames = groups.filter((g) => !/^as\s/i.test(g)).flatMap((g) => g.split(/\s*,\s*/)).filter(Boolean);
  return { name, salt, suffix: null, otherNames };
}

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

export const entriesFromLines = (lines) => rowsOf(lines)
  .flatMap((row) => CORRECTIONS_2022[row] ?? [row])
  .map(entryOf)
  .filter(Boolean);
