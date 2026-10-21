// Pure decisions for db/pndf-aliases.js: which MedGuard drug a PNDF generic is when the
// strings differ, and which of the PNDF's names become names search finds. No I/O, so
// every rule is tested without RxNav or a database (test/pndf-names.test.js).
//
// The rules and the cases that forced them: docs/audit/2026-10-21-pndf-names-spec.md §4.

// What a generic is called as a whole: its salt form, its vaccine name, or its name. The
// bare name of a salted generic is not one ("Medroxyprogesterone" is not the enanthate),
// nor is a disease without its suffix ("Yellow Fever").
export const fullName = (e) => (e.salt ? `${e.name} ${e.salt}` : e.suffix ? `${e.name} ${e.suffix}` : e.name);

// RxNorm identity, with the PNDF's own ATC class as a second, independent key.
//   drugs     [{ drug_id, drug_name, rxcui, classes }], classes at ATC level 4
//   concepts  lower-cased name -> [{ rxcui, tty, ingredient }], RxNorm's exact match;
//             ingredient is a precise ingredient's (PIN's) ingredient (IN)
//   families  IN rxcui -> Set of the IN and its PINs
// resolves(name, entry) -> { drugId } | { reason }; identify(entry) -> { drugId, via } |
// { drugId: null, reason }.
export function rxnormIdentity({ drugs, concepts, families }) {
  const byRxcui = new Map();
  for (const d of drugs) {
    if (!d.rxcui) continue;
    if (!byRxcui.has(d.rxcui)) byRxcui.set(d.rxcui, []);
    byRxcui.get(d.rxcui).push(d);
  }
  const names = drugs.map((d) => d.drug_name.toLowerCase());
  // "Asparaginase" beside "Asparaginase Escherichia coli" names a family, not a drug.
  const isFamily = (key) => !names.includes(key)
    && names.some((n) => n.startsWith(`${key} `) && !n.startsWith(`${key} (`));
  // Route variants that share a concept go to the one with no bracketed route.
  const base = (ds) => {
    const plain = ds.filter((d) => !d.drug_name.includes(' ('));
    return ds.length > 1 && plain.length === 1 ? plain : ds;
  };
  const agrees = (entry, drug) => entry.atc.some((c) => c.length >= 5 && drug.classes.includes(c.slice(0, 5)));

  // The drugs a concept can be: those holding it, else those of its moiety, where several
  // narrow to the one holding the ingredient itself (hydrocortisone, not the butyrate).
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

// Which of a matched generic's names become search names for its drug: its full name and
// its other names, each only when no drug carries it yet (ignoring case) and RxNorm, with
// the class check, lands it on that same drug. A name another drug already carries, or one
// two generics confirm for two different drugs, is a collision: reported, never added.
//   matches  [{ entry, drugId }]
//   known    lower-cased name -> Set of drug ids that carry it
// -> { names: Map(drugId -> sorted names), collisions: [{ name, drugId }] }
export function searchNames(matches, { resolves, known }) {
  const found = new Map(); // lower-cased name -> { name, drugIds }
  const collisions = new Map(); // "name|drugId" -> { name, drugId }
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

// The generator's self-check: the generics that the exact matcher, rebuilt over the new
// names, would send anywhere other than intended (entry id -> drug id or null).
export const misdirected = (entries, intended, matchAfter) =>
  entries.filter((e) => (matchAfter(e) ?? null) !== (intended.get(e.id) ?? null));
