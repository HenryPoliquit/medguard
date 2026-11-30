// Ingredients that keep a product out because DDInter lacks them; each importer replaces its own
// section.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const MISSING_FILE = path.join(here, 'data', 'ingredients-not-in-ddinter.json');

const MAX_BRANDS = 10;
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function writeMissingIngredients(source, missing, file = MISSING_FILE) {
  const list = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const section = {};
  for (const { ingredient, brands } of [...missing].sort((a, b) => byCodePoint(a.ingredient, b.ingredient))) {
    const sorted = [...new Set(brands)].sort(byCodePoint);
    section[ingredient] = { products: sorted.length, brands: sorted.slice(0, MAX_BRANDS) };
  }
  list[source] = section;
  const ordered = Object.fromEntries(Object.keys(list).sort(byCodePoint).map((k) => [k, list[k]]));
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(ordered, null, 2)}\n`);
  fs.renameSync(`${file}.tmp`, file);
}
