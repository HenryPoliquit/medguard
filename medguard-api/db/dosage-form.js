// Form and route by word lists. A form with several routes and no route word leaves the route
// unknown. Never guessed.

const FORMS = {
  tablet: 'tablet', tablets: 'tablet', caplet: 'tablet', caplets: 'tablet',
  capsule: 'capsule', capsules: 'capsule', softgel: 'capsule', softgels: 'capsule',
  syrup: 'syrup', suspension: 'suspension', solution: 'solution', emulsion: 'emulsion',
  elixir: 'elixir', drops: 'drops', drop: 'drops', cream: 'cream', ointment: 'ointment',
  gel: 'gel', lotion: 'lotion', paste: 'paste', shampoo: 'shampoo', spray: 'spray',
  aerosol: 'aerosol', inhaler: 'inhaler', powder: 'powder', granules: 'granules',
  granule: 'granules', lozenge: 'lozenge', lozenges: 'lozenge', suppository: 'suppository',
  suppositories: 'suppository', pessary: 'pessary', pessaries: 'pessary', patch: 'patch',
  plaster: 'plaster', injection: 'injection', infusion: 'infusion', enema: 'enema',
  implant: 'implant', film: 'film', gum: 'gum', mouthwash: 'mouthwash', tincture: 'tincture',
  liquid: 'liquid',
  emulgel: 'gel',
};

const FORM_ROUTE = {
  tablet: 'oral', capsule: 'oral', syrup: 'oral', elixir: 'oral', lozenge: 'oral', gum: 'oral',
  granules: 'oral', cream: 'topical', ointment: 'topical', lotion: 'topical',
  paste: 'topical', shampoo: 'topical', plaster: 'topical', inhaler: 'inhalation',
  suppository: 'rectal', enema: 'rectal', pessary: 'vaginal', patch: 'transdermal',
  injection: 'parenteral', infusion: 'parenteral',
};

const WORD_ROUTE = { emulgel: 'topical' };

const ROUTE_WORDS = [
  ['ophthalmic', /\b(eye|eyes|ophthalmic|ocular)\b/],
  ['otic', /\b(ear|ears|otic|auricular)\b/],
  ['nasal', /\b(nasal|intranasal|nose)\b/],
  ['inhalation', /\b(inhalation|inhaled|nebuli[sz]\w*)\b/],
  ['parenteral', /\b(iv|im|intravenous|intramuscular|subcutaneous|injectable|injection|infusion|parenteral|intrathecal|epidural|syringe|injector)\b/],
  ['rectal', /\brectal\b/],
  ['vaginal', /\bvaginal\b/],
  ['transdermal', /\btransdermal\b/],
  ['topical', /\b(topical|cutaneous|dermal)\b/],
  ['oral', /\b(oral|orally|chewable|sublingual|buccal)\b/],
];

const one = (set) => (set.size === 1 ? [...set][0] : null);

const REGISTER_ROUTES = [
  ['oral', /^(ORAL|SUBLINGUAL|BUCCAL)$/],
  ['parenteral', /^(INTRA(VENOUS|MUSCULAR|DERMAL|THECAL|VASCULAR|VITREOUS|OCULAR|PERITONEAL|LESIONAL|CAVERNOUS|-ARTERIAL|-ARTICULAR|MEDULLARY|LYMPHATIC)|SUBCUTANEOUS|EPIDURAL|INFILTRATION|PARENTERAL|PERINEURAL|SUBARACHNOID)\b/],
  ['topical', /^(TOPICAL|CUTANEOUS)$/],
  ['ophthalmic', /^OPHTHALMIC$/],
  ['otic', /^AURICULAR \(OTIC\)$/],
  ['nasal', /^NASAL$/],
  ['inhalation', /^RESPIRATORY \(INHALATION\)$/],
  ['rectal', /^RECTAL$/],
  ['vaginal', /^VAGINAL$/],
  ['transdermal', /^TRANSDERMAL$/],
];
function routeFromRegister(text) {
  const routes = String(text ?? '').split('&&').map((r) => r.trim().toUpperCase()).filter(Boolean)
    .map((r) => REGISTER_ROUTES.find(([, re]) => re.test(r))?.[0] ?? null);
  if (!routes.length || routes.includes(null)) return null;
  return one(new Set(routes));
}

function presentationOf(text, { route = null } = {}) {
  const label = String(text ?? '').replace(/\s+/g, ' ').trim();
  const lower = label.toLowerCase();
  const word = lower.replace(/film[- ]?coated/g, 'coated').replace(/soft[- ]gel/g, 'softgel')
    .match(/[a-z]+/g)?.find((w) => FORMS[w]);
  const dosageForm = word ? FORMS[word] : null;
  if (route !== null) {
    const stated = routeFromRegister(route);
    return { label, dosageForm, route: stated === 'oral' && FORM_ROUTE[dosageForm] === 'parenteral' ? null : stated };
  }
  const routeText = lower.replace(/\beye ?mark\b/g, ' ');
  const named = new Set(ROUTE_WORDS.filter(([, re]) => re.test(routeText)).map(([r]) => r));
  const stated = named.size ? one(named) : (WORD_ROUTE[word] ?? FORM_ROUTE[dosageForm] ?? null);
  return { label, dosageForm, route: stated };
}

export { presentationOf, routeFromRegister };
