// Which entries a finding came through: pure functions over the entries resolveEntries()
// returns, so they are testable without a database
// (docs/audit/2026-10-21-combination-products-spec.md §5.2).
//
// Neither touches a severity. They say which products brought two drugs together, and
// when one drug arrived through two products; the severity stays the row's own, from
// DDInter.

const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// drug name -> the entries holding it, in entry order. By entry, not by name: two products
// under one brand string (the US and the Singapore Norgesic) are two sources.
function holdersOf(entries) {
  const holders = new Map();
  for (const e of entries) {
    for (const i of e.ingredients) {
      if (!holders.has(i.drugName)) holders.set(i.drugName, []);
      if (!holders.get(i.drugName).includes(e)) holders.get(i.drugName).push(e);
    }
  }
  return holders;
}

/**
 * Each row ({ drug_1, drug_2, ... }) with `between` and `inside` added.
 *
 * `between`: pairs of DIFFERENT entries, one contributing each drug, each pair sorted and
 * the list sorted. This is what the pharmacist combined.
 * `inside`: the entries holding both drugs themselves, which the maker combined.
 * A pair with an empty `between` was found only inside a product.
 */
export function attributePairs(rows, entries) {
  const holders = holdersOf(entries);
  return rows.map((row) => {
    const a = holders.get(row.drug_1) ?? [];
    const b = holders.get(row.drug_2) ?? [];
    const between = new Set();
    // Two route variants one typed name reached ("Timolol") are one medicine: never a pair.
    const oneMedicine = (x, y) => x.asked != null && x.asked === y.asked;
    for (const x of a) {
      for (const y of b) if (x !== y && !oneMedicine(x, y)) between.add([x.name, y.name].sort(byCodePoint).join('\u0000'));
    }
    return {
      ...row,
      between: [...between].sort(byCodePoint).map((k) => k.split('\u0000')),
      inside: a.filter((x) => b.includes(x)).map((x) => x.name),
    };
  });
}

/**
 * One drug reached through two or more entries: { drug, entries }[], sorted by drug.
 * A classification, never a severity: it says the same ingredient was entered twice.
 */
export function sameIngredient(entries) {
  return [...holdersOf(entries)]
    .filter(([, held]) => held.length > 1)
    .map(([drug, held]) => ({ drug, entries: held.map((e) => e.name) }))
    .sort((a, b) => byCodePoint(a.drug, b.drug));
}
