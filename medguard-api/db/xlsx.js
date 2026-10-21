// Reads the rows of a worksheet out of an .xlsx with node:zlib and nothing else.
//
// An .xlsx is a zip of XML files. A spreadsheet library would be a dependency for one
// importer that runs once per formulary release, which is the same reasoning that keeps
// the DDInter import on \copy and the HSA import on its own CSV parser.
//
// ponytail: handles what DOH's file contains: inline strings, numbers and empty cells.
// A workbook re-saved by Excel moves its text into xl/sharedStrings.xml (cell type "s");
// this throws on that rather than misreading it. Support it there if it ever arrives.
import fs from 'node:fs';
import zlib from 'node:zlib';

// Sizes are read from the central directory, not the local headers: a local header may
// leave them to a data descriptor written after the data.
function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error('not a zip file');
  const files = new Map();
  let p = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const local = buf.readUInt32LE(p + 42);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    if (method !== 0 && method !== 8) throw new Error(`${name}: zip method ${method} is not supported`);
    const data = buf.subarray(start, start + size);
    files.set(name, method === 8 ? zlib.inflateRawSync(data) : data);
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return files;
}

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

// XML escapes first, then the _xHHHH_ escapes a spreadsheet uses for control characters.
const NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (s) => s
  .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) => (
    hex ? String.fromCodePoint(parseInt(hex, 16))
      : dec ? String.fromCodePoint(Number(dec))
        : NAMED[name] ?? m))
  .replace(/_x([0-9a-f]{4})_/gi, (m, hex) => String.fromCharCode(parseInt(hex, 16)));

// "AB12" -> 27. Every row and cell in the file carries its reference, and the gaps
// between them are empty cells, so position comes from the reference, never the order.
const column = (ref) => [...ref.match(/^[A-Z]+/)[0]]
  .reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

function cellValue(ref, attrs, inner) {
  const type = attr(attrs, 't') ?? 'n';
  if (type === 'inlineStr') {
    return decode([...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));
  }
  if (type !== 'n') throw new Error(`cell ${ref} has type "${type}", which this reader does not handle`);
  // A formula whose result was never stored writes <v />: empty, and not zero.
  const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
  return v === undefined || v === '' ? null : Number(v);
}

function rowsOf(xml) {
  const rows = [];
  for (const [, rowAttrs, body = ''] of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells = [];
    for (const [, attrs, inner = ''] of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(attrs, 'r');
      cells[column(ref)] = cellValue(ref, attrs, inner);
    }
    rows[Number(attr(rowAttrs, 'r')) - 1] = Array.from(cells, (c) => c ?? null);
  }
  return Array.from(rows, (r) => r ?? []);
}

// Returns { rows(sheetName) }: every row of that sheet as an array of cell values, with
// null for an empty cell and an empty array for an empty row, so row i is spreadsheet
// row i + 1.
export function readWorkbook(file) {
  const files = unzip(fs.readFileSync(file));
  // Line endings normalised as any XML parser must (XML 1.0, 2.11): DOH's cells hold
  // CRLF, and a name that carries a stray \r matches nothing.
  const text = (part) => files.get(part)?.toString('utf8').replace(/\r\n?/g, '\n') ?? '';
  const target = new Map([...text('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)]
    .map(([tag]) => [attr(tag, 'Id'), attr(tag, 'Target')]));
  const sheets = new Map([...text('xl/workbook.xml').matchAll(/<sheet\b[^>]*>/g)].map(([tag]) => {
    const to = target.get(attr(tag, 'r:id')) ?? '';
    return [decode(attr(tag, 'name')), to.startsWith('/') ? to.slice(1) : `xl/${to}`];
  }));
  return {
    rows(name) {
      if (!sheets.has(name)) {
        throw new Error(`${file} has no sheet "${name}" (it has: ${[...sheets.keys()].join(', ')})`);
      }
      return rowsOf(text(sheets.get(name)));
    },
  };
}
