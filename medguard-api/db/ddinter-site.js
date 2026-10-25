// DDInter's website, read as data: one drug's answer, both sides of a pair merged, and the
// site's numeric levels mapped to DDInter's words only as far as the shared pairs prove it.
// Pure; db/ddinter-site-harvest.js does the fetching and the writing.
//
// The bulk files DDInter publishes cover eight ATC categories; its website answers for every
// drug. The site gives each interaction a number (its own page renders 3 Major, 2 Moderate,
// 1 Minor, anything else Unknown). That rendering is not trusted: the mapping is derived from
// the pairs both sources hold, and a mapping the data does not support stops the run.

const SITE = 'https://ddinter2.scbdd.com';

// The site's mechanism flags, in the order MedGuard records them.
const MECHANISMS = ['absorption', 'distribution', 'metabolism', 'excretion', 'synergistic_effect', 'antagonistic_effect', 'others'];

// The share of a site level's shared pairs its word must cover.
const MAPPING_FLOOR = 0.98;

/** One /server/interact-with/<id>/ answer, reduced to partners, levels and mechanisms. */
function parseInteractResponse(json) {
  if (!Array.isArray(json?.data) || !Number.isInteger(json.recordsTotal)) {
    throw new Error('DDInter answer changed shape (no data array or recordsTotal)');
  }
  return {
    total: json.recordsTotal,
    rows: json.data.map((r) => ({
      partnerId: r.drug_id,
      partnerName: r.drug_name,
      level: r.level,
      mechanism: MECHANISMS.filter((m) => r[m] === '1'),
    })),
  };
}

const idNumber = (id) => Number(String(id).replace(/^DDInter/, ''));

/**
 * Every drug's answer merged into one row per unordered pair, a the lower id. A pair whose
 * two sides (or two rows of one side) give different levels is a conflict: listed, never
 * stored, since neither level can be said to be DDInter's. Mechanisms are the union.
 */
function mergeSitePairs(byDrug) {
  const seen = new Map();
  const names = new Map();
  for (const [id, rows] of byDrug) {
    for (const r of rows ?? []) {
      names.set(r.partnerId, r.partnerName);
      if (r.partnerId === id) continue;
      const [a, b] = idNumber(id) < idNumber(r.partnerId) ? [id, r.partnerId] : [r.partnerId, id];
      const key = `${a}|${b}`;
      const pair = seen.get(key) ?? { a, b, levels: new Set(), mechanism: new Set() };
      pair.levels.add(r.level);
      r.mechanism.forEach((m) => pair.mechanism.add(m));
      seen.set(key, pair);
    }
  }
  const pairs = [];
  const conflicts = [];
  for (const p of seen.values()) {
    if (p.levels.size > 1) {
      conflicts.push({ a: p.a, b: p.b, levels: [...p.levels].sort() });
    } else {
      pairs.push({ a: p.a, b: p.b, level: [...p.levels][0], mechanism: MECHANISMS.filter((m) => p.mechanism.has(m)) });
    }
  }
  const order = (x, y) => idNumber(x.a) - idNumber(y.a) || idNumber(x.b) - idNumber(y.b);
  return { pairs: pairs.sort(order), conflicts: conflicts.sort(order), names };
}

/**
 * Site number -> DDInter word, from the pairs both sources hold ([{ siteLevel, fileLevel,
 * pairs }]). Throws unless each site level's most common word covers MAPPING_FLOOR of its
 * shared pairs, no two site levels share a word, and every level in siteLevels was seen.
 */
function provenSiteLevels(overlap, siteLevels = []) {
  const bySite = new Map();
  for (const { siteLevel, fileLevel, pairs } of overlap) {
    const words = bySite.get(siteLevel) ?? new Map();
    words.set(fileLevel, (words.get(fileLevel) ?? 0) + pairs);
    bySite.set(siteLevel, words);
  }
  const mapping = new Map();
  for (const [siteLevel, words] of bySite) {
    const total = [...words.values()].reduce((s, n) => s + n, 0);
    const [word, n] = [...words].sort((x, y) => y[1] - x[1])[0];
    if (n / total < MAPPING_FLOOR) {
      throw new Error(`site level ${siteLevel}: its most common word, ${word}, covers ${(100 * n / total).toFixed(1)}% of ${total} shared pairs, under ${MAPPING_FLOOR * 100}%`);
    }
    const taken = [...mapping].find(([, w]) => w === word);
    if (taken) throw new Error(`site levels ${taken[0]} and ${siteLevel} both map to ${word}`);
    mapping.set(siteLevel, word);
  }
  for (const level of siteLevels) {
    if (!mapping.has(level)) throw new Error(`site level ${level} appears in no pair both sources hold, so it cannot be mapped`);
  }
  return mapping;
}

// DDInter's words, worst first: the rank the file import's tie-break uses.
const WORST_FIRST = ['Major', 'Moderate', 'Minor', 'Unknown'];

/**
 * The pairs mergeSitePairs set aside, each kept at the worse of the two levels its sides
 * gave: [{ a, b, level, levels }], levels the mapped words joined with ';'. Dropping such a
 * pair would read as "no known interaction" for a pair DDInter lists at Moderate and Major;
 * both levels are DDInter's own, and keeping the worse is the files' tie-break.
 */
function conflictRows(conflicts, mapping) {
  return conflicts.map(({ a, b, levels }) => {
    const words = levels.map((l) => mapping.get(l));
    const level = WORST_FIRST.find((w) => words.includes(w));
    return { a, b, level, levels: words.join(';') };
  });
}

export { SITE, MECHANISMS, MAPPING_FLOOR, parseInteractResponse, mergeSitePairs, provenSiteLevels, conflictRows, idNumber };
