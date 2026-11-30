// Pure functions over resolveEntries() output; neither touches a severity.

const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// By entry, not name: two products under one brand string are two sources.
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

// A pair with an empty `between` was found only inside a product.
export function attributePairs(rows, entries) {
  const holders = holdersOf(entries);
  return rows.map((row) => {
    const a = holders.get(row.drug_1) ?? [];
    const b = holders.get(row.drug_2) ?? [];
    const between = new Set();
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

// A classification, never a severity.
export function sameIngredient(entries) {
  return [...holdersOf(entries)]
    .filter(([, held]) => held.length > 1)
    .map(([drug, held]) => ({ drug, entries: held.map((e) => e.name) }))
    .sort((a, b) => byCodePoint(a.drug, b.drug));
}
