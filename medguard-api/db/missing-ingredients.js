// The committed list of ingredients that keep a product out of MedGuard, because DDInter
// has no record of them (docs/audit/2026-10-21-combination-products-spec.md §5.1).
//
// Each importer owns one section, keyed by its source, and replaces it whole on every
// run, so the file always says what the last import of each source could not match.
// Finding another interaction source for these ingredients is a follow-up of its own; the
// owner's words were "keep them in a list first and check if there are other sources".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const MISSING_FILE = path.join(here, 'data', 'ingredients-not-in-ddinter.json');

// Enough to recognise the products concerned; the count says how many there are.
const MAX_BRANDS = 10;
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Replaces `source`'s section of the list with `missing` ({ ingredient, brands }[]). */
export function writeMissingIngredients(source, missing, file = MISSING_FILE) {
  const list = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const section = {};
  for (const { ingredient, brands } of [...missing].sort((a, b) => byCodePoint(a.ingredient, b.ingredient))) {
    const sorted = [...new Set(brands)].sort(byCodePoint);
    section[ingredient] = { products: sorted.length, brands: sorted.slice(0, MAX_BRANDS) };
  }
  list[source] = section;
  const ordered = Object.fromEntries(Object.keys(list).sort(byCodePoint).map((k) => [k, list[k]]));
  // Write-then-rename, so a crash cannot leave half a file behind.
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(ordered, null, 2)}\n`);
  fs.renameSync(`${file}.tmp`, file);
}
