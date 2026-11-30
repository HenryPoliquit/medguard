import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { NotFoundError, AmbiguousError } from './client.js';

// No database or SQL here, so a tool can only relay a severity. NOTHING in this file may compute,
// default or re-map one.

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

// The word "compatible" must not appear: a model relays whichever word it is handed.
function unresolvedText(allNames, heldBack = []) {
  const held = heldBack.filter((h) => allNames.includes(h.name) && (h.products || []).length);
  const names = allNames.filter((n) => !held.some((h) => h.name === n));
  const parts = held.map(heldBackText);
  if (names.length) parts.push(notFoundText(names));
  return parts.join(' ');
}

// Only a reviewed key may say DDInter has no data.
const IN_COUNTRY = { PH: 'registered in the Philippines', SG: 'registered in Singapore', US: 'sold in the United States' };
function heldBackText({ name, products }) {
  const why = [...new Set(products.map((p) => {
    const by = (reason) => (p.ingredients_missing || []).filter((m) => m.reason === reason).map((m) => m.name);
    const reasons = [];
    const absent = by('not-in-ddinter');
    const variants = by('variants-only');
    const unmatched = by('unmatched-text');
    if (absent.length) reasons.push(`contains ${joinAnd(absent)}, which DDInter has no data for`);
    if (variants.length) reasons.push(`contains ${joinAnd(variants)}, which DDInter holds only as several route or form variants, and the register does not say which`);
    if (unmatched.length) reasons.push(`MedGuard could not match the register's ingredient text (${unmatched.join('; ')})`);
    return [IN_COUNTRY[p.country_code] || `registered in ${p.country_code}`, ...reasons].join('; ');
  }))];
  return `NOT IN THE REFERENCE DATA: ${name} — ${why.join(' / ')}. Nothing was checked for it — this is NOT a `
    + 'finding of compatibility, safety, or absence of risk.';
}

function notFoundText(names) {
  return `Not in the reference data: ${names.join(', ')}. No interaction lookup was performed for `
    + `${names.length === 1 ? 'it' : 'them'}, so nothing can be said about `
    + `${names.length === 1 ? 'that drug' : 'those drugs'} — this is NOT a finding of compatibility, `
    + 'safety, or absence of risk. Check the spelling with searchDrugs, or confirm the drug is '
    + 'covered by DDInter 2.0.';
}

// The third negative looks exactly like a clean result. Neither "compatible" nor "no known
// interaction" may appear here.
function unpublishedText(pairs) {
  const listed = pairs.map((p) => `${p.drug_1} + ${p.drug_2}${insideOnly(p) ? ` (only inside ${joinAnd(p.inside)})` : ''}`).join('; ');
  return `NOT CHECKABLE (${listed}): DDInter holds no interaction data for these drugs, neither in its files `
    + 'nor on its website (its files omit the cardiovascular, genito-urinary, systemic '
    + 'anti-infective, musculoskeletal, nervous system and sensory organ categories, and its '
    + 'website did not cover these drugs), so no interaction lookup of this pair was possible. The absence of a '
    + 'result here is NOT a finding of compatibility, safety, or absence of risk. Consult '
    + 'another reference for this pair.';
}

// Each product finding is phrased once here, so no tool lets a same-ingredient finding read as an
// interaction or an ambiguity as an all-clear.

const joinAnd = (xs) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

const insideOnly = (r) => !(r.between || []).length && (r.inside || []).length > 0;

function via(r) {
  const between = r.between || [];
  if (!between.length) return '';
  const also = (r.inside || []).length ? ` (also inside ${joinAnd(r.inside)})` : '';
  return ` — via ${between.map(([a, b]) => `${a} + ${b}`).join(', ')}${also}`;
}

// A classification, never a severity, and never graded.
function sameIngredientText(list) {
  return `SAME INGREDIENT (not an interaction, and not graded): ${
    list.map((s) => `${s.drug} is in ${joinAnd(s.entries)}`).join('; ')
  }. Report this as two products containing one ingredient.`;
}

// "Unknown" alone could read as unknown whether they interact.
const levelText = (level) => (level === 'Unknown' ? 'Unknown, not graded' : level);

function insideOnlyText(rows) {
  return 'ONLY INSIDE ONE COMBINATION (the maker combined these; not something to change at the counter): '
    + `${rows.map((r) => `${r.drug_1} + ${r.drug_2} in ${joinAnd(r.inside)} (DDInter level: ${levelText(r.level)})`).join('; ')}.`;
}

// One brand string can be a different medicine in each country (Philippine Levitra is
// levetiracetam).
const productTag = (countries, id) => `[${(countries || []).length ? `${countries.join(', ')}; ` : ''}product ${id}]`;
const combinationTag = (countries) => `[combination name; ${(countries || []).length ? countries.join(', ') : 'no product on file'}]`;

// Register brands are registered, not necessarily on a shelf; supply classes are never translated
// between countries.
const COUNTRY_NAMES = { PH: 'Philippines', SG: 'Singapore', US: 'United States' };
const SUPPLY_LABELS = {
  PH: { rx: 'Prescription drug', otc: 'Over-the-counter', hr: 'Household remedy' },
  SG: { rx: 'Prescription only', pharmacy: 'Pharmacy only', general: 'General sale' },
};

function marketText({ country, brands = [], brand_count: count = brands.length, legal_statuses: statuses = [] }) {
  const name = COUNTRY_NAMES[country] || country;
  const verb = country === 'US' ? 'sold as' : 'registered as';
  const listed = brands.length
    ? `${verb} ${brands.join(', ')}${count > brands.length ? ` (${brands.length} of ${count})` : ''}`
    : 'no brands on file';
  const labels = statuses.map((s) => SUPPLY_LABELS[country]?.[s] || s);
  const supply = !labels.length ? 'no supply class on file'
    : labels.length === 1 ? `supply class: ${labels[0]}`
      : `supply class varies by preparation: ${labels.join(', ')}`;
  return `${name}: ${listed}; ${supply}.`;
}

function ambiguousText(list, retry = 'call again with its product id') {
  const each = list.map((a) => `AMBIGUOUS: "${a.name}" matches several products (${
    a.candidates.map((c) => `${c.brand}: ${(c.ingredients || []).join(' + ')} ${productTag(c.countryCodes, c.productId)}`).join('; ')
  }).`);
  return `${each.join(' ')} Nothing was checked for ${list.length === 1 ? 'it' : 'them'}; ${retry}.`;
}

// Shared so the two tools can never phrase one result differently.
function regimenAnswer(res, asked) {
  const rows = res.data || [];
  const unresolved = res.unresolved || [];
  const ambiguous = res.ambiguous || [];
  const duplications = res.duplications || [];
  const unpublished = res.unpublished || [];
  const sameIngredient = res.sameIngredient || [];
  const interactions = rows.filter((r) => !insideOnly(r));
  const inside = rows.filter(insideOnly);
  const critical = interactions.filter((r) => r.severity === 'critical');
  const caution = interactions.filter((r) => r.severity !== 'critical');
  const pair = (r) => `${r.drug_1} + ${r.drug_2} (DDInter level: ${levelText(r.level)})${via(r)}`;

  const lines = [
    `Checked ${asked - unresolved.length - ambiguous.length} of ${asked} drugs: `
      + `${interactions.length} known interaction(s) — ${critical.length} critical, ${caution.length} caution.`,
  ];
  if (critical.length) lines.push(`CRITICAL: ${critical.map(pair).join('; ')}.`);
  if (caution.length) lines.push(`CAUTION: ${caution.map(pair).join('; ')}.`);
  if (sameIngredient.length) lines.push(sameIngredientText(sameIngredient));
  if (inside.length) lines.push(insideOnlyText(inside));
  if (!rows.length && !unresolved.length && !ambiguous.length && !unpublished.length && !sameIngredient.length) {
    lines.push('No recorded interaction among these drugs (compatible).');
  }
  if (unpublished.length) lines.push(unpublishedText(unpublished));
  if (duplications.length) {
    lines.push(
      `SAME CLASS (not an interaction, and not graded): ${
        duplications.map((d) => `${d.drugs.join(' + ')} are both ${d.class_name} (${d.atc_code})`).join('; ')
      }. Report this as a shared classification only.`
    );
  }
  if (ambiguous.length) lines.push(ambiguousText(ambiguous));
  // Last, so it is the note the model ends on.
  if (unresolved.length) lines.push(unresolvedText(unresolved, res.heldBack || []));

  return {
    content: [{ type: 'text', text: lines.join(' ') }],
    structuredContent: {
      count: interactions.length,
      criticalCount: critical.length,
      cautionCount: caution.length,
      interactions,
      inside,
      duplications,
      unpublished,
      sameIngredient,
      ambiguous,
      unresolved,
      entries: res.entries || [],
    },
  };
}

// MedGuard records no uses of a medicine, so nothing here may read as a choice; no product counts,
// which read as popularity.
const NOT_A_CHOICE = 'Alphabetical, not a ranking. Sharing a class or body system does not make medicines '
  + 'interchangeable, and says nothing about what to use them for.';
const US_LABEL_NOTE = 'From the US prescribing label (FDA). Labels in the Philippines and Singapore may differ.';
const STRENGTHS_BY_POSITION = 'A strength that names no ingredient is as the register writes it. Its order may not match the ingredients here.';
const THE_COUNTRY = { PH: 'the Philippines', SG: 'Singapore', US: 'the United States' };
const COUNTRY = z.enum(['PH', 'SG', 'US']);
const BODY_SYSTEMS = {
  A: 'Alimentary tract and metabolism',
  B: 'Blood',
  C: 'Cardiovascular',
  D: 'Skin',
  G: 'Genito-urinary and sex hormones',
  H: 'Hormones (systemic)',
  J: 'Anti-infectives',
  L: 'Cancer and immune system',
  M: 'Muscles and bones',
  N: 'Nervous system',
  P: 'Antiparasitics',
  R: 'Respiratory',
  S: 'Eyes and ears',
  V: 'Various',
  none: 'No class on file',
};
const WRITTEN_CAP = 10;
const FORMS_CAP = 20;
const RECORD_PAGE = 10;

// A test holds this equal to the website's list.
const MODIFIED_RELEASE = /\b(?:sustained|prolong(?:ed)?|controlled|modified|delayed|slow)[\s-]+released?\b|\bextended\b|\b(?:ER|SR|XR|CR|MR|XL|LA|EC|TR)\b|\bSA\b(?!-)|\b(?:enteric|gastro[\s-]*resistant|long[\s-]+acting|depot|retard|mups|continus|repetabs|liposom(?:e|al))\b/i;

const asWritten = (label) => label.replace(/\s*&&\s*/g, ' + ');
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

// A silent page reads to a model as the whole set.
const pageText = (total, shown, offset, noun = '') => `Showing ${shown} of ${total}${noun && ` ${noun}`}`
  + `${offset ? `, from offset ${offset}` : ''}${offset + shown < total ? `; use offset ${offset + shown} for more` : ''}.`;

const titleOf = (m) => (m.phName ? `${m.phName} (${m.name})` : m.name);
const noMedicine = (name) => ({
  content: [{
    type: 'text',
    text: `No medicine named "${name}" in the reference data. A brand is a product: find it with searchDrugs, `
      + 'then use getProductRecord with its product id.',
  }],
  structuredContent: { unresolved: [name] },
});
const NO_FORMULARY_MATCH = 'Formulary: no listing in the Philippine National Drug Formulary was matched, which does not mean it is unlisted.';

// Never "removed" or "discontinued".
function formularyText(m) {
  if (m.sections[0]?.section !== null) return null;
  if (!m.formulary) return NO_FORMULARY_MATCH;
  const { editions = [], added = null } = m.formularyRecord ?? {};
  if (added) {
    return `Formulary: Added to the Philippine National Drug Formulary by DOH Department Circular ${
      added.circular.replace(/^DC /, '')}, dated ${added.issued}.`;
  }
  if (editions.length > 1) return `Formulary: Listed in the Philippine National Drug Formulary ${joinAnd(editions.map((e) => `in ${e.label}`))}.`;
  return 'Formulary: Listed in the Philippine National Drug Formulary.';
}

// Per section, a gel's class would sit beside a tablet.
function supplyText(m, countries) {
  const each = countries.map((c) => {
    const codes = [...new Set(m.sections.flatMap((s) => s.countries.find((x) => x.country === c)?.supply ?? []))];
    const labels = codes.map((s) => SUPPLY_LABELS[c]?.[s] || s);
    const said = !labels.length ? 'none on file'
      : labels.length === 1 ? labels[0] : `varies by preparation: ${labels.join(', ')}`;
    return `${COUNTRY_NAMES[c]}: ${said}`;
  });
  return `Supply class, for the whole medicine: ${each.join('; ')}.`;
}

// Paired strengths are compared as text, never parsed; nothing is guessed.
function formsOf(brands, country) {
  const forms = new Map();
  const written = new Set();
  for (const b of brands ?? []) {
    for (const p of b.presentations ?? []) {
      if (p.country && p.country !== country) continue;
      const strength = p.strengths?.length === 1 ? p.strengths[0].strength : null;
      if (strength && p.dosage_form && !MODIFIED_RELEASE.test(p.label) && !MODIFIED_RELEASE.test(b.brand)) {
        const form = p.route ? `${p.dosage_form} (${p.route})` : p.dosage_form;
        forms.set(form, (forms.get(form) ?? new Set()).add(strength));
      } else if (p.label) {
        written.add(asWritten(p.label));
      }
    }
  }
  return {
    forms: [...forms].map(([form, strengths]) => ({ form, strengths: [...strengths].sort(natural) }))
      .sort((a, b) => natural(a.form, b.form)),
    asWritten: [...written].sort(natural),
  };
}

function countryRecord(c) {
  const name = COUNTRY_NAMES[c.country];
  if (!c.singles && !c.combinations) return { text: `${name}: no products on file.`, summary: { country: c.country, singles: 0, combinations: 0 } };
  const { forms, asWritten: written } = formsOf(c.brands, c.country);
  const shown = written.slice(0, WRITTEN_CAP);
  const parts = [`${name}, ${c.country === 'US' ? 'sold' : 'registered'}: ${c.singles} product(s) with it alone and ${c.combinations} combination(s) containing it.`];
  if (forms.length) parts.push(`Forms and strengths with it alone: ${forms.map((f) => `${f.form}: ${f.strengths.join(', ')}`).join('; ')}.`);
  if (shown.length) {
    parts.push(`As the register wrote them${written.length > shown.length ? ` (${shown.length} of ${written.length})` : ''}: ${shown.join('; ')}.`);
  }
  return { text: parts.join(' '), summary: { country: c.country, singles: c.singles, combinations: c.combinations, forms, asWritten: shown } };
}

const sectionWords = (s) => `${s.section[0].toUpperCase()}${s.section.slice(1).replace(/-/g, ' ')}${s.formulary ? ' (listed in the formulary)' : ''}`;

function medicineRecord(m, country) {
  const countries = country ? [country] : ['PH', 'SG', 'US'];
  const several = m.sections.length > 1;
  const sections = m.sections.map((s) => {
    const records = s.countries.filter((c) => countries.includes(c.country)).map(countryRecord);
    const heading = several ? [s.section ? `${sectionWords(s)}:` : 'Other forms:'] : [];
    return {
      lines: [...heading, ...records.map((r) => r.text)],
      summary: { section: s.section, drugName: s.drugName, formulary: s.formulary, countries: records.map((r) => r.summary) },
    };
  });
  const classes = (m.classes ?? []).map((c) => `${c.class_name} (${c.atc_code})`).join('; ') || 'none on file';
  const boxed = m.usBoxedWarning;
  const lines = [
    `${titleOf(m)}. Classes: ${classes}.`,
    formularyText(m),
    supplyText(m, countries),
    ...sections.flatMap((s) => s.lines),
    boxed
      ? `US boxed warning (label effective ${boxed.effective}, DailyMed set id ${boxed.setId}), as published: ${boxed.text} ${US_LABEL_NOTE}`
      : 'No US boxed warning on file among its single-ingredient US products.',
  ].filter(Boolean);
  return {
    text: lines.join('\n'),
    summary: {
      name: m.name,
      phName: m.phName,
      classes: m.classes,
      formulary: m.formulary,
      formularyRecord: m.formularyRecord,
      usBoxedWarning: boxed,
      sections: sections.map((s) => s.summary),
    },
  };
}

const ingredientText = (i) => {
  const cls = i.className ? `${i.className}, ${i.classAtc}` : 'no class on file';
  return i.phName ? `${i.phName} (${i.drugName}; ${cls})` : `${i.drugName} (${cls})`;
};

function registrationText(r, registerDate) {
  const head = { 'fda-ph': `Philippine FDA registration ${r.ref}${registerDate ? ` (as of ${registerDate})` : ''}`, hsa: `Singapore licence ${r.ref}`, rxnorm: `RxNorm product ${r.ref}` }[r.kind] ?? r.ref;
  const leaflets = (r.leaflets ?? []).filter((l) => /^https:\/\//.test(l.link ?? ''));
  const maker = r.manufacturer && [r.manufacturer, r.manufacturerCountry].filter(Boolean).join(', ');
  const fields = [
    r.presentation && asWritten(r.presentation),
    r.holder && `holder ${r.holder}`,
    maker && `manufacturer ${maker}`,
    r.importer && `importer ${r.importer}`,
    r.distributor && `distributor ${r.distributor}`,
    r.trader && `trader ${r.trader}`,
    r.packaging && `packaging ${r.packaging}`,
    r.issued && `${r.kind === 'hsa' ? 'approved' : 'issued'} ${r.issued}`,
    r.expires && `expires ${r.expires}`,
    r.application && `application ${r.application}`,
    leaflets.length && `leaflets: ${leaflets.map((l) => `${l.version} ${l.link}`).join(', ')}`,
  ].filter(Boolean);
  return fields.length ? `${head}: ${fields.join('; ')}.` : `${head}.`;
}

function productRecord(p, offset) {
  const registrations = p.registrations ?? [];
  const page = registrations.slice(offset, offset + RECORD_PAGE);
  const byCountry = new Map();
  for (const x of p.presentations ?? []) {
    if (x.label) byCountry.set(x.country, (byCountry.get(x.country) ?? new Set()).add(asWritten(x.label)));
  }
  const forms = [...byCountry].map(([c, labels]) => {
    const all = [...labels].sort(natural);
    const shown = all.slice(0, FORMS_CAP);
    return `${COUNTRY_NAMES[c] || c}${all.length > shown.length ? ` (${shown.length} of ${all.length})` : ''}: ${shown.join('; ')}.`;
  });
  const combination = (p.ingredients ?? []).length > 1;
  const label = p.usLabel;
  const lines = [
    `${p.brand} ${productTag(p.countryCodes, p.productId)} contains ${joinAnd((p.ingredients ?? []).map(ingredientText))}.`,
    forms.length ? `Forms as the register wrote them: ${forms.join(' ')}` : null,
    forms.length && combination ? STRENGTHS_BY_POSITION : null,
    (p.formularies ?? []).includes('pndf') ? 'Formulary: its medicine is listed in the Philippine National Drug Formulary.' : NO_FORMULARY_MATCH,
    registrations.length ? pageText(registrations.length, page.length, offset, 'records') : null,
    ...page.map((r) => registrationText(r, p.registerDate)),
    (p.sameBrand ?? []).length
      ? `Also on record under this name: ${p.sameBrand.map((o) => `${joinAnd(o.ingredients)} ${productTag(o.countryCodes, o.productId)}`).join('; ')}.`
      : null,
    label?.boxedWarning ? `US boxed warning (label effective ${label.effective}, DailyMed set id ${label.setId}), as published: ${label.boxedWarning}` : null,
    label?.storage ? `Storage (US label): ${label.storage}` : null,
    label ? US_LABEL_NOTE : null,
  ].filter(Boolean);
  return {
    text: lines.join('\n'),
    summary: {
      brand: p.brand,
      productId: p.productId,
      countryCodes: p.countryCodes,
      ingredients: p.ingredients,
      formularies: p.formularies,
      registrations: page,
      registrationCount: registrations.length,
      registerDate: p.registerDate,
      sameBrand: p.sameBrand,
      usLabel: label,
    },
  };
}

// A bare empty result would read as "nothing found", the dangerous direction.
function upstreamError(err) {
  return {
    isError: true,
    content: [{
      type: 'text',
      text: `The MedGuard reference API could not be reached or refused the request: ${err.message}. `
        + 'No lookup was performed — do not interpret this as a finding of any kind.',
    }],
  };
}

function buildMcpServer(client) {
  const server = new McpServer(
    { name: 'medguard', version: '1.0.0' },
    {
      // Shared rules live here, sent once per session, not repeated in every tool description.
      instructions:
        'MedGuard is a professional drug-interaction reference for pharmacists. Results are ' +
        'fixed lookups against published data (DDInter 2.0), not generated clinical advice: ' +
        'report only what the tools return and never infer a severity one did not give you.\n' +
        'Four negative results, never interchangeable:\n' +
        '1. "no known interaction" — a finding from the data; the pair is compatible.\n' +
        '2. "not in the reference data" — NO lookup happened. Never report it as safe, ' +
        'compatible, or free of risk. Use searchDrugs to resolve the spelling, then retry.\n' +
        '3. "not checkable" — DDInter holds no data for these drugs, neither in its files nor on ' +
        'its website, ' +
        'so the pair could not be looked up at all. It resembles result 1 and means result 2: ' +
        'report the gap, never an all-clear.\n' +
        '4. an error — the API failed. Nothing was checked; say so rather than answering.\n' +
        'listInteractionsBySeverity is paged and returns a capped page, never the full set; ' +
        'read its total before treating a page as complete.\n' +
        'A brand is a product, and may hold several drugs. A check names the products behind ' +
        'each pair. SAME INGREDIENT means one drug arrives through two products: a ' +
        'classification, never an interaction and never graded. ONLY INSIDE ONE COMBINATION lists ' +
        'pairs the maker combined, in a combination brand or a combination name (Co-amoxiclav). AMBIGUOUS means a name matches several products and nothing ' +
        'was checked for it: name one by its product id from searchDrugs.\n' +
        'MedGuard records no uses of a medicine. Never decide which medicines fit a symptom, condition or ' +
        'purpose, and never let a class or body system stand in for one. Lists are alphabetical, never a ' +
        'ranking, and medicines sharing a class are not alternatives.',
    }
  );

  server.registerTool(
    'checkInteraction',
    {
      title: 'Check two drugs for an interaction',
      description:
        'Interaction between exactly TWO drugs (name, generic, or brand). Returns the ' +
        'fixed-lookup severity, "no known interaction" (compatible), or "not in the reference ' +
        'data" — which is NOT compatibility. ' +
        'Use checkInteractions for 3+ drugs; listInteractionsBySeverity for everything one drug hits.',
      inputSchema: {
        drugA: z.string(),
        drugB: z.string(),
      },
      annotations: READ_ONLY,
    },
    async ({ drugA, drugB }) => {
      let res;
      try {
        res = await client.checkInteractions([drugA, drugB]);
      } catch (err) {
        return upstreamError(err);
      }
      const unresolved = res.unresolved || [];
      const ambiguous = res.ambiguous || [];
      const retry = 'call checkInteractions with its product id';
      if (unresolved.length) {
        const text = unresolvedText(unresolved, res.heldBack || []) + (ambiguous.length ? ` ${ambiguousText(ambiguous, retry)}` : '');
        return { content: [{ type: 'text', text }], structuredContent: { unresolved, ambiguous } };
      }
      if (ambiguous.length) {
        return { content: [{ type: 'text', text: ambiguousText(ambiguous, retry) }], structuredContent: { ambiguous } };
      }
      // A combination brings several pairs: answer as a regimen.
      if ((res.entries || []).some((e) => (e.ingredients || []).length > 1)) return regimenAnswer(res, 2);
      const row = (res.data || [])[0];
      if (!row) {
        // An unpublishable pair and a same-ingredient pair look like an all-clear, so they are
        // checked first.
        const unpublished = res.unpublished || [];
        if (unpublished.length) {
          return {
            content: [{ type: 'text', text: unpublishedText(unpublished) }],
            structuredContent: { unpublished },
          };
        }
        const sameIngredient = res.sameIngredient || [];
        if (sameIngredient.length) {
          return {
            content: [{ type: 'text', text: sameIngredientText(sameIngredient) }],
            structuredContent: { sameIngredient },
          };
        }
        return {
          content: [{ type: 'text', text: `No known interaction between ${drugA} and ${drugB} (compatible).` }],
        };
      }
      const text = `${row.drug_1} + ${row.drug_2}: ${row.severity.toUpperCase()} (DDInter level: ${levelText(row.level)}).`;
      return { content: [{ type: 'text', text }], structuredContent: row };
    }
  );

  server.registerTool(
    'checkInteractions',
    {
      title: 'Cross-check a whole regimen',
      description:
        'Cross-check a LIST of drugs (2-25) against each other in one call — use this for a ' +
        'patient regimen rather than calling checkInteraction per pair. Returns every known pair ' +
        'with its severity; pairs not returned have no known interaction UNLESS listed as not ' +
        'checkable, which means DDInter holds nothing for them, in its files or on its website. Also reports drugs in ' +
        'the set that share an ATC class, which is a shared classification and NOT an ' +
        'interaction: it carries no severity, so never give it one. ' +
        'Any name reported unresolved was never looked up, so the regimen is NOT fully checked. ' +
        'A brand may be a combination: pairs are listed with the products that bring them ' +
        'together, and one drug in two products is reported as SAME INGREDIENT, never graded. ' +
        'Pass `products` (ids from searchDrugs) for a brand reported as AMBIGUOUS.',
      inputSchema: {
        drugs: z.array(z.string().min(1)).max(25).optional(),
        products: z.array(z.number().int().min(1)).max(25).optional()
          .describe('Product ids from searchDrugs, for a brand that matches several products'),
      },
      annotations: READ_ONLY,
    },
    async ({ drugs = [], products = [] }) => {
      const asked = drugs.length + products.length;
      if (asked < 2 || asked > 25) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'checkInteractions takes 2 to 25 medicines in all: names plus product ids.' }],
        };
      }
      let res;
      try {
        res = await client.checkInteractions(drugs, products);
      } catch (err) {
        return upstreamError(err);
      }
      return regimenAnswer(res, asked);
    }
  );

  server.registerTool(
    'searchDrugs',
    {
      title: 'Find drugs by partial name',
      description:
        'Resolve a partial or misspelled name to the canonical names the other tools accept. ' +
        'The recovery path when a tool reports a drug is not in the reference data. ' +
        'A brand comes back as a product, with the drugs it contains and its product id, ' +
        'which checkInteractions accepts in `products`. ' +
        'A combination name (Co-amoxiclav) comes back with its ingredients; pass it by name in `drugs`. ' +
        'IDENTITY only — no interaction or severity data, and not a safety check.',
      inputSchema: {
        q: z.string().min(1).describe('Partial name, generic, or brand'),
        limit: z.number().int().min(1).max(25).optional().describe('default 10'),
      },
      annotations: READ_ONLY,
    },
    async ({ q, limit }) => {
      let res;
      try {
        res = await client.searchDrugs(q, limit || 10);
      } catch (err) {
        return upstreamError(err);
      }
      const rows = res.data || [];
      if (!rows.length) {
        const held = await client.searchHeldBack(q).then((r) => r.data || [], () => []);
        const byBrand = new Map();
        for (const p of held) byBrand.set(p.brand, [...(byBrand.get(p.brand) ?? []), p]);
        const why = [...byBrand].map(([name, products]) => heldBackText({ name, products }));
        return {
          content: [{ type: 'text', text: [`No drug in the reference data matches "${q}".`, ...why].join(' ') }],
          structuredContent: { count: 0, drugs: [], heldBack: held },
        };
      }
      const text = rows
        .map((r) => {
          if (r.kind === 'product') return `${r.brand} (${(r.ingredients || []).join(' + ')}) ${productTag(r.country_codes, r.product_id)}`;
          if (r.kind === 'combination') return `${r.name} (${(r.ingredients || []).join(' + ')}) ${combinationTag(r.country_codes)}`;
          const hit = r.matched_brand || r.matched_alias;
          return hit ? `${hit} -> ${r.drug_name}` : r.drug_name;
        })
        .join('; ');
      return {
        content: [{ type: 'text', text: `${rows.length} match(es) for "${q}": ${text}.` }],
        structuredContent: { count: rows.length, drugs: rows },
      };
    }
  );

  server.registerTool(
    'getDrugInfo',
    {
      title: 'Get one drug’s identity and class',
      description:
        'Identity of ONE drug already known by name, generic, or brand: generic name, ATC class ' +
        'tags, and by country (Philippines, Singapore, United States) the brands registered or ' +
        'sold there and the supply class recorded there, in that regulator\'s own words. A ' +
        'combination product is described by its ingredients and has no supply class on file. ' +
        'No interaction data. Use searchDrugs for a partial name, listBrands for every brand, and ' +
        'getMedicineRecord for its forms, strengths, formulary listing or boxed warning.',
      inputSchema: { name: z.string().describe('Name, generic, or brand') },
      annotations: READ_ONLY,
    },
    async ({ name }) => {
      let res;
      try {
        res = await client.getDrug(name);
      } catch (err) {
        if (err instanceof NotFoundError) {
          const text = err.heldBack.length
            ? heldBackText({ name, products: err.heldBack })
            : `No drug found matching "${name}".`;
          return { content: [{ type: 'text', text }] };
        }
        if (err instanceof AmbiguousError) {
          const ambiguous = [{ name, candidates: err.candidates }];
          return {
            content: [{ type: 'text', text: ambiguousText(ambiguous, 'ask about the product id you mean') }],
            structuredContent: { ambiguous },
          };
        }
        return upstreamError(err);
      }
      const drug = res.data;
      if (drug.kind === 'product' || drug.kind === 'combination') {
        const parts = (drug.ingredients || []).map((i) => `${i.drug_name} (${
          i.class_name ? `${i.class_name}, ${i.class_atc}` : 'no class on file'})`);
        const countries = drug.country_codes || [];
        const what = drug.kind === 'combination'
          ? `${drug.name} — a combination name for ${joinAnd(parts)}; ${
            countries.length ? `products of it are on file in ${countries.join(', ')}` : 'no product of it is on file'}. `
          : `${drug.brand}${countries.length ? ` (${countries.join(', ')})` : ''} — a product containing ${joinAnd(parts)}. `;
        const text = `${what}Check it against other medicines with checkInteractions. No supply class is on file for a `
          + 'combination product: supply classes come from single-ingredient registrations only.';
        return { content: [{ type: 'text', text }], structuredContent: drug };
      }
      const classNames = (drug.classes || []).map((c) => `${c.class_name} (${c.atc_code})`).join('; ') || 'none on file';
      const generic = `${drug.drug_name} — generic: ${drug.generic_name || 'n/a'}; classes: ${classNames}.`;
      if (Array.isArray(drug.markets)) {
        const countries = drug.markets.map(marketText).join(' ') || 'No brands or supply classes on file in any country.';
        const text = `${generic} By country: ${countries} listBrands gives every brand; searchDrugs finds one by name.`;
        return { content: [{ type: 'text', text }], structuredContent: drug };
      }
      const shown = drug.brand_names || [];
      const more = drug.brand_count > shown.length ? ` (${shown.length} of ${drug.brand_count}; searchDrugs finds any one)` : '';
      const brands = (shown.join(', ') || 'none on file') + more;
      const text = `${drug.drug_name} — generic: ${drug.generic_name || 'n/a'}; brands: ${brands}; classes: ${classNames}.`;
      return { content: [{ type: 'text', text }], structuredContent: drug };
    }
  );

  server.registerTool(
    'listInteractionsBySeverity',
    {
      title: 'Count and list what one drug interacts with',
      description:
        'Totals plus a CAPPED page of what ONE drug interacts with, most-severe-first, ' +
        'optionally filtered to critical or caution. Always returns the full total and the ' +
        'critical/caution split, so ask this to find out HOW MANY without paging. ' +
        'The rows are one page (default 20, max 200) — never assume they are the whole set; ' +
        'use offset for more. To check a specific combination use checkInteraction or ' +
        'checkInteractions, which is far cheaper than paging this.',
      inputSchema: {
        drug: z.string().describe('Name, generic, or brand'),
        level: z.enum(['critical', 'caution']).optional(),
        limit: z.number().int().min(1).max(200).optional().describe('default 20'),
        offset: z.number().int().min(0).optional().describe('for paging'),
      },
      annotations: READ_ONLY,
    },
    async ({ drug, level, limit, offset }) => {
      let res;
      try {
        res = await client.listForDrug(drug, { severity: level, limit, offset });
      } catch (err) {
        // The 404 is the finding; as an error the model would retry or hedge instead of reporting
        // it.
        if (err instanceof NotFoundError) {
          return {
            content: [{ type: 'text', text: unresolvedText([drug], [{ name: drug, products: err.heldBack }]) }],
            structuredContent: { unresolved: [drug] },
          };
        }
        if (err instanceof AmbiguousError) {
          const ambiguous = [{ name: drug, candidates: err.candidates }];
          return {
            content: [{ type: 'text', text: ambiguousText(ambiguous, 'ask about each product by its ingredients, or check one with checkInteractions and its product id') }],
            structuredContent: { ambiguous },
          };
        }
        return upstreamError(err);
      }

      if (res.combination) {
        return {
          content: [{
            type: 'text',
            text: `${res.combination.name} is a combination of ${joinAnd(res.combination.ingredients)}. `
              + 'Ask about each ingredient by name, or check them together with checkInteractions.',
          }],
          structuredContent: { combination: res.combination },
        };
      }

      const rows = res.data || [];
      const counts = res.counts || { critical: 0, caution: 0 };
      const total = res.total ?? rows.length;
      const from = res.offset || 0;

      if (!total) {
        return {
          content: [{ type: 'text', text: `${drug}: no interactions on record${level ? ` at severity ${level}` : ''}.` }],
          structuredContent: { total: 0, counts, shown: [] },
        };
      }

      const head = `${drug}: ${total} interaction(s) on record`
        + `${level ? ` at severity ${level}` : ` — ${counts.critical} critical, ${counts.caution} caution`}.`;

      // A silently truncated list would be treated as exhaustive.
      const range = `Showing ${rows.length} of ${total}, most severe first`
        + `${from ? `, from offset ${from}` : ''}`
        + `${from + rows.length < total ? ` — use offset ${from + rows.length} for more` : ''}.`;

      const list = rows
        .map((r) => `${r.drug} (${r.severity}/${r.level === 'Unknown' ? 'not graded' : r.level}${r.class_atc ? `, ${r.class_atc}` : ''})`)
        .join('; ');

      return {
        content: [{ type: 'text', text: `${head} ${range} ${list}.` }],
        // Clients disagree about which field reaches the model, so both carry the answer and stay
        // small.
        structuredContent: { total, counts, offset: from, shown: rows },
      };
    }
  );

  server.registerTool(
    'listClassMembers',
    {
      title: 'List the medicines in an ATC class',
      description:
        'The medicines tagged with an ATC class: an exact code from getDrugInfo (M01AE) or a prefix (M01), ' +
        'optionally only those with a product on file in one country. Paged. Says what shares a class, never ' +
        'which to use: not a list of alternatives, and never a way to find medicines for a symptom or condition.',
      inputSchema: {
        atc: z.string().min(1).max(7).describe('ATC code or prefix'),
        country: COUNTRY.optional(),
        limit: z.number().int().min(1).max(200).optional().describe('default 50'),
        offset: z.number().int().min(0).optional().describe('for paging'),
      },
      annotations: READ_ONLY,
    },
    async ({ atc, country, limit = 50, offset = 0 }) => {
      let res;
      try {
        res = await client.listClass(atc, { country, limit, offset });
      } catch (err) {
        if (err instanceof NotFoundError) {
          return { content: [{ type: 'text', text: `No class on file for ATC code ${atc}.` }], structuredContent: { total: 0, shown: [] } };
        }
        return upstreamError(err);
      }
      const { total, drugs = [] } = res.data;
      if (!total) {
        return {
          content: [{ type: 'text', text: `No medicine under ${atc} has a product on file in ${THE_COUNTRY[country]}.` }],
          structuredContent: { total: 0, shown: [] },
        };
      }
      const byClass = new Map();
      for (const d of drugs) {
        const heading = `${d.atc_code} ${d.class_name}`;
        byClass.set(heading, [...(byClass.get(heading) ?? []), d.drug_name]);
      }
      const list = [...byClass].map(([heading, names]) => `${heading}: ${names.join(', ')}.`).join(' ');
      const head = `ATC ${atc}: ${total} medicine(s)${country ? ` with a product on file in ${THE_COUNTRY[country]}` : ''}.`;
      return {
        content: [{ type: 'text', text: `${head} ${pageText(total, drugs.length, offset)} ${list} ${NOT_A_CHOICE}` }],
        structuredContent: { total, offset, shown: drugs },
      };
    }
  );

  server.registerTool(
    'listMedicines',
    {
      title: 'List medicines by body system, letter or country',
      description:
        'The medicines MedGuard holds, one row each, alphabetically and paged. bodySystem is the ATC first level: ' +
        'A alimentary tract and metabolism, B blood, C cardiovascular, D skin, G genito-urinary and sex hormones, ' +
        'H hormones, J anti-infectives, L cancer and immune system, M muscles and bones, N nervous system, ' +
        'P antiparasitics, R respiratory, S eyes and ears, V various, none no class on file. Says where a medicine ' +
        'acts, never what it is for: never a way to find medicines for a symptom or condition.',
      inputSchema: {
        bodySystem: z.enum(Object.keys(BODY_SYSTEMS)).optional(),
        country: COUNTRY.optional().describe('Only medicines with a product on file there'),
        letter: z.string().length(1).optional().describe("The name's first letter"),
        limit: z.number().int().min(1).max(200).optional().describe('default 50'),
        offset: z.number().int().min(0).optional().describe('for paging'),
      },
      annotations: READ_ONLY,
    },
    async ({ bodySystem, country, letter, limit = 50, offset = 0 }) => {
      let res;
      try {
        res = await client.listMedicines({ group: bodySystem, country, letter, limit, offset });
      } catch (err) {
        return upstreamError(err);
      }
      const rows = res.data ?? [];
      const total = res.total ?? rows.length;
      const scope = [
        bodySystem ? BODY_SYSTEMS[bodySystem] : 'All medicines',
        country && COUNTRY_NAMES[country],
        letter && `starting with ${letter.toUpperCase()}`,
      ].filter(Boolean).join(', ');
      if (!total) {
        return { content: [{ type: 'text', text: `${scope}: no medicines on file.` }], structuredContent: { total: 0, shown: [] } };
      }
      const shown = rows.map((r) => ({ name: r.name, phName: r.phName, className: r.className, classAtc: r.classAtc }));
      const list = shown.map((r) => {
        const cls = r.className ? `${r.className}, ${r.classAtc}` : 'no class on file';
        return r.phName ? `${r.phName} (${r.name}; ${cls})` : `${r.name} (${cls})`;
      }).join('; ');
      const filed = 'A medicine is filed under one body system, by the class MedGuard displays for it, so one with classes in several appears under only one.';
      return {
        content: [{ type: 'text', text: `${scope}: ${total} medicine(s). ${pageText(total, rows.length, offset)} ${list}. ${filed} ${NOT_A_CHOICE}` }],
        structuredContent: { total, offset, shown },
      };
    }
  );

  // ponytail: these two fetch one medicine's whole page (paracetamol's is 182 KB) and relay a
  // summary or a page of it, since the website needs the whole page anyway. A paged REST route
  // if this ever shows in latency.
  server.registerTool(
    'getMedicineRecord',
    {
      title: "Get one medicine's record",
      description:
        "One medicine by name or generic: its classes, Philippine formulary listing, each country's supply class, " +
        'product counts, forms and strengths, and any US boxed warning as published. No interaction data, and a ' +
        'strength says what is on record, never how much to take. For a brand use searchDrugs then getProductRecord; ' +
        'for its brands use listBrands.',
      inputSchema: {
        name: z.string().min(1).describe('Name or generic'),
        country: COUNTRY.optional().describe('Keep to one country'),
      },
      annotations: READ_ONLY,
    },
    async ({ name, country }) => {
      let res;
      try {
        res = await client.getMedicine(name);
      } catch (err) {
        if (err instanceof NotFoundError) return noMedicine(name);
        return upstreamError(err);
      }
      const { text, summary } = medicineRecord(res.data, country);
      return { content: [{ type: 'text', text }], structuredContent: summary };
    }
  );

  server.registerTool(
    'listBrands',
    {
      title: "List one medicine's brands in one country",
      description:
        "Every brand of one medicine in one country, alphabetically and paged, with the total: its products alone, " +
        'or with combinations true the products that also hold other ingredients. Each comes with its product id. ' +
        'Not a ranking, and no brand is preferred. getDrugInfo shows only the first 10.',
      inputSchema: {
        name: z.string().min(1).describe('Name or generic'),
        country: COUNTRY,
        combinations: z.boolean().optional().describe('default false'),
        limit: z.number().int().min(1).max(100).optional().describe('default 50'),
        offset: z.number().int().min(0).optional().describe('for paging'),
      },
      annotations: READ_ONLY,
    },
    async ({ name, country, combinations = false, limit = 50, offset = 0 }) => {
      let res;
      try {
        res = await client.getMedicine(name);
      } catch (err) {
        if (err instanceof NotFoundError) return noMedicine(name);
        return upstreamError(err);
      }
      const m = res.data;
      const rows = new Map();
      for (const s of m.sections) {
        const c = s.countries.find((x) => x.country === country);
        for (const b of (combinations ? c?.combos : c?.brands) ?? []) {
          if (!rows.has(b.product_id)) rows.set(b.product_id, { productId: b.product_id, brand: b.brand, section: s.section, others: b.others });
        }
      }
      const all = [...rows.values()].sort((a, b) => natural(a.brand, b.brand));
      const kind = combinations ? 'combinations containing it' : 'products with it alone';
      if (!all.length) {
        return {
          content: [{ type: 'text', text: `${titleOf(m)}: no ${kind} on file in ${THE_COUNTRY[country]}.` }],
          structuredContent: { total: 0, shown: [] },
        };
      }
      const page = all.slice(offset, offset + limit);
      const verb = country === 'US' ? 'sold' : 'registered';
      const head = `${titleOf(m)}, ${COUNTRY_NAMES[country]}: ${all.length} ${verb} ${combinations ? 'combination(s) containing it' : 'product(s) with it alone'}.`;
      const list = page.map((r) => `${r.brand} ${productTag([country], r.productId)}${
        r.section ? ` (${r.section.replace(/-/g, ' ')})` : ''}${r.others?.length ? ` with ${joinAnd(r.others)}` : ''}`).join('; ');
      return {
        content: [{ type: 'text', text: `${head} ${pageText(all.length, page.length, offset)} ${list}. Alphabetical, not a ranking, and no brand is preferred.` }],
        structuredContent: { total: all.length, offset, shown: page },
      };
    }
  );

  server.registerTool(
    'getProductRecord',
    {
      title: "Get one product's record",
      description:
        'One product by its id from searchDrugs or listBrands: its ingredients, forms as the register wrote them, ' +
        "formulary listing, each register's record (number, holder, manufacturer, importer, distributor, dates, " +
        'packaging, insert and leaflet links) and, for a US product, its own label\'s boxed warning and storage as ' +
        'published. No interaction data.',
      inputSchema: {
        productId: z.number().int().min(1),
        offset: z.number().int().min(0).optional().describe('for paging its records'),
      },
      annotations: READ_ONLY,
    },
    async ({ productId, offset = 0 }) => {
      let res;
      try {
        res = await client.getProduct(productId);
      } catch (err) {
        if (err instanceof NotFoundError) {
          return { content: [{ type: 'text', text: `No product on file with id ${productId}.` }], structuredContent: { unresolved: [productId] } };
        }
        return upstreamError(err);
      }
      const { text, summary } = productRecord(res.data, offset);
      return { content: [{ type: 'text', text }], structuredContent: summary };
    }
  );

  return server;
}

export { buildMcpServer, MODIFIED_RELEASE };