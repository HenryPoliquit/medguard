// The site's numeric levels are mapped to DDInter's words only as far as the pairs both sources
// hold prove it.

const SITE = 'https://ddinter2.scbdd.com';

const MECHANISMS = ['absorption', 'distribution', 'metabolism', 'excretion', 'synergistic_effect', 'antagonistic_effect', 'others'];

const MAPPING_FLOOR = 0.98;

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

// A pair whose sides disagree on the level is a conflict: listed, not stored as either level.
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

// Throws unless each level's commonest word covers MAPPING_FLOOR and no two share a word.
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

const WORST_FIRST = ['Major', 'Moderate', 'Minor', 'Unknown'];

// Kept at the worse level: dropping them would read as no known interaction.
function conflictRows(conflicts, mapping) {
  return conflicts.map(({ a, b, levels }) => {
    const words = levels.map((l) => mapping.get(l));
    const level = WORST_FIRST.find((w) => words.includes(w));
    return { a, b, level, levels: words.join(';') };
  });
}

export { SITE, MECHANISMS, MAPPING_FLOOR, parseInteractResponse, mergeSitePairs, provenSiteLevels, conflictRows, idNumber };
