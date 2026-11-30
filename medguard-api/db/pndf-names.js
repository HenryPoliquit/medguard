// Pure rules for db/pndf-aliases.js; tests in test/pndf-names.test.js.

// The bare name of a salted generic is not one ("Medroxyprogesterone" is not the enanthate).
export const fullName = (e) => (e.salt ? `${e.name} ${e.salt}` : e.suffix ? `${e.name} ${e.suffix}` : e.name);

// RxNorm identity, with the PNDF's own ATC class as a second key.
export function rxnormIdentity({ drugs, concepts, families }) {
  const byRxcui = new Map();
  for (const d of drugs) {
    if (!d.rxcui) continue;
    if (!byRxcui.has(d.rxcui)) byRxcui.set(d.rxcui, []);
    byRxcui.get(d.rxcui).push(d);
  }
  const names = drugs.map((d) => d.drug_name.toLowerCase());
  const isFamily = (key) => !names.includes(key)
    && names.some((n) => n.startsWith(`${key} `) && !n.startsWith(`${key} (`));
  const base = (ds) => {
    const plain = ds.filter((d) => !d.drug_name.includes(' ('));
    return ds.length > 1 && plain.length === 1 ? plain : ds;
  };
  const agrees = (entry, drug) => entry.atc.some((c) => c.length >= 5 && drug.classes.includes(c.slice(0, 5)));

  const candidates = (k) => {
    const direct = base(byRxcui.get(k.rxcui) ?? []);
    if (direct.length) return direct;
    const inId = k.tty === 'IN' ? k.rxcui : k.ingredient;
    const kin = base([...(families.get(inId) ?? [])].flatMap((r) => byRxcui.get(r) ?? []));
    const own = kin.filter((d) => d.rxcui === inId);
    return kin.length > 1 && own.length === 1 ? own : kin;
  };

  function resolves(name, entry) {
    const key = name.toLowerCase();
    if (isFamily(key)) return { reason: 'family name' };
    for (const k of concepts.get(key) ?? []) {
      const ds = candidates(k);
      if (ds.length > 1) return { reason: 'ambiguous' };
      if (ds.length === 1) return agrees(entry, ds[0]) ? { drugId: ds[0].drug_id } : { reason: 'class disagrees' };
    }
    return { reason: 'no RxNorm route' };
  }

  function identify(entry) {
    const reasons = [];
    for (const name of [fullName(entry), ...entry.otherNames]) {
      const found = resolves(name, entry);
      if ('drugId' in found) return { drugId: found.drugId, via: name };
      reasons.push(found.reason);
    }
    return { drugId: null, reason: [...new Set(reasons)].join(', ') };
  }

  return { resolves, identify };
}

// A name another drug already carries, or two generics confirm for two drugs, is a collision:
// reported, never added.
export function searchNames(matches, { resolves, known }) {
  const found = new Map();
  const collisions = new Map();
  const collide = (name, drugId) => collisions.set(`${name}|${drugId}`, { name, drugId });
  for (const { entry, drugId } of matches) {
    for (const name of [fullName(entry), ...entry.otherNames]) {
      const key = name.toLowerCase();
      const holders = known.get(key);
      if (holders) {
        if (!holders.has(drugId)) collide(name, drugId);
        continue;
      }
      if (resolves(name, entry).drugId !== drugId) continue;
      if (!found.has(key)) found.set(key, { name, drugIds: new Set() });
      found.get(key).drugIds.add(drugId);
    }
  }
  const names = new Map();
  for (const { name, drugIds } of found.values()) {
    if (drugIds.size > 1) {
      for (const drugId of drugIds) collide(name, drugId);
      continue;
    }
    const [drugId] = drugIds;
    if (!names.has(drugId)) names.set(drugId, []);
    names.get(drugId).push(name);
  }
  for (const list of names.values()) list.sort();
  return { names, collisions: [...collisions.values()] };
}

export const misdirected = (entries, intended, matchAfter) =>
  entries.filter((e) => (matchAfter(e) ?? null) !== (intended.get(e.id) ?? null));
