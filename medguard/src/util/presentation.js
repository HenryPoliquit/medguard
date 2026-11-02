import { joinAnd } from '@/config/severity'
import { countryLabel } from '@/config/site'
import { phGeneric, phName } from './phNames'

// What a product comes as, read from the presentations the public API serves:
// { label, dosage_form, route, country, strengths }, where `strengths` is
// [{ ingredient, strength }] in the register's order, or null when the register's text could
// not be paired with its ingredients. Pure decisions, so they can be tested without mounting.
//
// Identity information only: nothing here computes with a strength, and the SPA never parses
// one (the API normalised them). A strength is compared as text, never converted.

// The words that name a modified release: the one list (the API stores no such flag). Spec
// §5.1's words, plus gastro-resistant, long acting, depot and retard (the owner's: modified
// release by other names), the brand-style marks XL, LA, EC, Mups, Continus and Enteric, and
// the Philippine register's own spellings ("Extended-Released", "Prolong-Release", "Enteric
// Film-Coated"), and the brand words TR, SA, Repetabs, slow release and a bare Extended
// (Nifetex-TR, Dilzem SA, "Clarityn-D 24Hour Extended"; SA never before a hyphen, which is
// Sa-Cee's sodium ascorbate). Not OD: on the Philippine register it is mostly oral drops,
// orally disintegrating or once daily, and its true releases say so in the label. A liposomal
// form is not the plain medicine either (pegylated liposomal doxorubicin 2 mg/mL against
// doxorubicin 2 mg/mL), and its label always says so. A miss here reads a modified release as
// the plain medicine, the unsafe direction. A test pins the cases.
const MODIFIED_RELEASE = /\b(?:sustained|prolong(?:ed)?|controlled|modified|delayed|slow)[\s-]+released?\b|\bextended\b|\b(?:ER|SR|XR|CR|MR|XL|LA|EC|TR)\b|\bSA\b(?!-)|\b(?:enteric|gastro[\s-]*resistant|long[\s-]+acting|depot|retard|mups|continus|repetabs|liposom(?:e|al))\b/i

// Whether a label or a brand names a modified-release form, whose strength is not the same
// medicine's plain one: 650 mg extended-release is not 650 mg.
export const isModifiedRelease = (text) => MODIFIED_RELEASE.test(String(text ?? ''))

const DROPS = { oral: 'oral drops', ophthalmic: 'eye drops', otic: 'ear drops', nasal: 'nose drops' }
// A form whose word already says its route.
const USUAL_ROUTE = {
  inhaler: 'inhalation', suppository: 'rectal', enema: 'rectal', pessary: 'vaginal',
  injection: 'parenteral', infusion: 'parenteral', implant: 'parenteral',
}
const FOR_INJECTION = {
  solution: 'injection', suspension: 'injection', powder: 'powder for injection', emulsion: 'emulsion for injection',
}
const ROUTE_WORD = { ophthalmic: 'eye', otic: 'ear', nasal: 'nasal', inhalation: 'inhaled', vaginal: 'vaginal', rectal: 'rectal' }

// The words a reader knows a form by, naming its route when that is not the form's usual one,
// so an eye solution never reads as the oral one: a needle's solution is an injection and its
// powder a powder for injection, drops are named for where they go, and an ophthalmic, otic,
// nasal, inhaled, vaginal or rectal form says so ("eye ointment", "vaginal tablet"). Oral,
// topical and transdermal, and an unknown route, add nothing. An unknown form reads as "other".
export function formLabel(dosageForm, route) {
  if (!dosageForm) return 'other'
  if (dosageForm === 'drops' && DROPS[route]) return DROPS[route]
  if (!route || USUAL_ROUTE[dosageForm] === route) return dosageForm
  if (route === 'parenteral') return FOR_INJECTION[dosageForm] ?? dosageForm
  return ROUTE_WORD[route] ? `${ROUTE_WORD[route]} ${dosageForm}` : dosageForm
}

// Whether a presentation can be shown as its form and bare strength: the register's strengths
// were paired, its form is known, and it is not a modified release (whose bare strength reads
// as the plain medicine's). Anything else is shown by its label exactly as the register wrote
// it, so nothing is guessed and an extended-release 650 mg never merges with a plain one.
//
// `mr` says the product's brand names a release ("Tegretol CR 200", "Xanax XR"): Singapore's
// label is its strength and form, which often leave the release out, so the brand's word holds
// for every presentation of it. A profile is one brand, so it is one flag per side.
const paired = (p) => p.strengths?.length > 0
const plain = (p, mr) => paired(p) && Boolean(p.dosage_form) && !mr && !isModifiedRelease(p.label)
const releaseByBrand = (side) => isModifiedRelease(side?.brand)

// A label as the register wrote it, for a reader: Singapore's data file joins the amounts of one
// presentation with "&&" ("600 mcg/patch&&6 mg/patch patch"), which is its delimiter and no part
// of the strength. Only for showing: a form, a release or a match is never read from this text.
export const asWritten = (label) => label?.replace(/\s*&&\s*/g, ' + ') ?? null

// How one presentation's strength reads: the paired strength (a combination's with its
// ingredients, "acetaminophen 325 mg + ibuprofen 200 mg"), else its label. By ingredient, not the
// register's order, so two registrations that list one tablet's strengths differently (Decolgen)
// are one entry, and nearly always in the order of the ingredient list beside it, which sorts by
// DDInter's name where this sorts by the generic.
const strengthText = (p, mr) => {
  if (!plain(p, mr)) return asWritten(p.label)
  if (p.strengths.length === 1) return p.strengths[0].strength
  return [...p.strengths]
    .sort((a, b) => a.ingredient.localeCompare(b.ingredient))
    .map((s) => `${phGeneric(s.ingredient)} ${s.strength}`).join(' + ')
}

// A medicine's forms by country (codes sorted), then by form and route, each with its
// distinct strengths in first-seen order. An unknown form has no usable route either, so
// every one of a country's falls into a single "other" group.
//
// For display only, a form with no route joins its country's one entry of that form whose
// known route gives the same label: Biogesic's strawberry suspension (no route) is listed with
// its oral one. Two known routes, or a label the route would change (a solution is not known
// to be an injection), keep it apart. Matching still needs a known route (strengthMatch).
// `brand` is the product's, for a release named only there (see plain).
export function groupForms(presentations, { brand } = {}) {
  const mr = isModifiedRelease(brand)
  const all = presentations ?? []
  const knownRoutes = new Map()
  for (const p of all.filter((x) => x.dosage_form && x.route)) {
    const k = `${p.country}|${p.dosage_form}`
    knownRoutes.set(k, (knownRoutes.get(k) ?? new Set()).add(p.route))
  }
  const routeOf = (p) => {
    if (!p.dosage_form) return null
    if (p.route) return p.route
    const [only, ...more] = knownRoutes.get(`${p.country}|${p.dosage_form}`) ?? []
    return only && !more.length && formLabel(p.dosage_form, only) === formLabel(p.dosage_form, null) ? only : null
  }

  const countries = new Map()
  for (const p of all) {
    if (!countries.has(p.country)) countries.set(p.country, new Map())
    const groups = countries.get(p.country)
    const route = routeOf(p)
    const key = `${p.dosage_form}|${route}`
    if (!groups.has(key)) groups.set(key, { dosageForm: p.dosage_form, route, strengths: new Set() })
    groups.get(key).strengths.add(strengthText(p, mr))
  }
  return [...countries.keys()].sort().map((country) => ({
    country,
    forms: [...countries.get(country).values()].map((g) => ({ ...g, strengths: [...g.strengths] })),
  }))
}

// "an" before a vowel, and before a number spoken with one: 8, 80, 800, 11 and 18 (an 800 mg
// tablet). A plural form (drops, granules) takes none.
const withArticle = (s) => {
  if (/(?:drops|granules)$/i.test(s)) return s
  return `${/^(?:[aeiou]|8|1[18](?!\d))/i.test(s) ? 'an' : 'a'} ${s}`
}

// A presentation in a sentence: "500 mg tablet", else its label as written, so two sides that
// differ never read the same.
const phrase = (p, mr) => (plain(p, mr) ? `${strengthText(p, mr)} ${formLabel(p.dosage_form, p.route)}` : asWritten(p.label))

// Two presentations match when their form and route are known and equal, their paired
// strengths are the same set of ingredient=strength, and neither is a modified release by its
// label or its brand. One that is not paired never matches: nothing is guessed. The set is
// sorted, so a combination matches whichever order each register lists its ingredients in.
const ps = (side) => side?.presentations ?? []
const matchable = (p, mr) => plain(p, mr) && Boolean(p.route)
const keyOf = (p) => [
  p.dosage_form, p.route, p.strengths.map((s) => `${s.ingredient}=${s.strength}`).sort().join('|'),
].join('/')
// This side's presentations that the other side also comes as.
const matching = (side, other) => {
  const [mine, theirsMr] = [releaseByBrand(side), releaseByBrand(other)]
  const theirs = new Set(ps(other).filter((p) => matchable(p, theirsMr)).map(keyOf))
  return ps(side).filter((p) => matchable(p, mine) && theirs.has(keyOf(p)))
}

// Which forms two medicines share, and a sentence saying so (spec §5.1). Takes the two
// profiles, each { presentations?, lookedUp?, brand?, drugName? }. `line` is null when
// either side has no presentations (nothing was compared); when nothing matches it says
// what each side is instead, so the reader sees why.
export function strengthMatch(a, b) {
  if (!ps(a).length || !ps(b).length) return { shared: [], line: null }

  const shared = new Map()
  for (const p of matching(a, b)) {
    const key = keyOf(p)
    if (!shared.has(key)) {
      shared.set(key, { dosageForm: p.dosage_form, route: p.route, strength: strengthText(p, false) })
    }
  }
  if (shared.size) {
    const those = [...shared.values()].map((s) => withArticle(`${s.strength} ${formLabel(s.dosageForm, s.route)}`))
    return { shared: [...shared.values()], line: `Both come as ${joinAnd(those)}.` }
  }

  const nameOf = (side) => side.brand || side.lookedUp || side.drugName
  return { shared: [], line: `${nameOf(a)} is ${comesAs(a)}; ${nameOf(b)} is ${comesAs(b)}.` }
}

// The highlighter on one Compare column: a predicate over that column's groupForms entries,
// (form, strength) => whether the other side also comes as it. It is strengthMatch's own
// match, read back in this column's text, so a combination the other register lists in
// another order is still marked, and nothing is compared across the two columns as text.
export function inBoth(side, other) {
  const marked = new Set(matching(side, other).map((p) => `${p.dosage_form}|${p.route}|${strengthText(p, false)}`))
  return (form, strength) => marked.has(`${form.dosageForm}|${form.route}|${strength}`)
}

// A side's first two distinct forms, "a 500 mg tablet or a 120 mg/5 mL syrup", and how many
// more there are when it has them: a capped list must say so.
function comesAs(side) {
  const mr = releaseByBrand(side)
  const all = [...new Set(ps(side).map((p) => phrase(p, mr)))]
  const shown = all.slice(0, 2).map(withArticle)
  const more = all.length - shown.length
  return more ? `${shown.join(', ')} or ${more} more` : shown.join(' or ')
}

// Whether a combination's label gives its amounts by position. A Philippine or Singapore label
// does not say which ingredient each amount is ("200 mg/325 mg Tablet" is Alaxan's ibuprofen
// first), and MedGuard lists the ingredients in its own order, so beside that list it reads as
// the wrong dose for each; the register's own order cannot be trusted either (db/strength.js,
// Saphdecon). RxNorm's labels name each ingredient, so a US one cannot be misread.
const byPosition = (p, mr) => p.country !== 'US' && !plain(p, mr)

// Whether a full page, which shows these labels as written, must say so beside them.
export const strengthsByPosition = (side) => side?.ingredients?.length > 1
  && ps(side).some((p) => byPosition(p, releaseByBrand(side)))

// A combination's form with no amounts, for a line beside its ingredients. A release is named
// (a modified-release tablet is not the plain one); a label whose form could not be read is left
// out rather than guessed.
const formOnly = (p, mr) => (p.dosage_form
  ? `${mr || isModifiedRelease(p.label) ? 'modified-release ' : ''}${formLabel(p.dosage_form, p.route)}`
  : null)

// A compact list for a chooser: "tablet 25 mg, injection 25 mg/mL", each distinct form and
// strength once whichever country lists it, the first `max` and then "+ N more". Tablets and
// capsules come first, since the register's alphabetical order would push the form most people
// mean (Biogesic's 500 mg tablet) behind its suspensions. A presentation that is not plain
// (see above, `brand` included) is its label as written, except a `combination`'s that gives
// its amounts by position, which is its form alone, unless a paired strength already says it.
const SOLID = new Set(['tablet', 'capsule'])
export function formsLine(presentations, { max = 3, brand, combination = false } = {}) {
  const mr = isModifiedRelease(brand)
  const ordered = [...(presentations ?? [])].sort((a, b) => SOLID.has(b.dosage_form) - SOLID.has(a.dosage_form))
  const texts = [...new Set(ordered.map((p) => {
    if (plain(p, mr)) return `${formLabel(p.dosage_form, p.route)} ${strengthText(p, mr)}`
    return combination && byPosition(p, mr) ? formOnly(p, mr) : asWritten(p.label)
  }).filter(Boolean))]
  const all = combination ? texts.filter((t) => !texts.some((other) => other.startsWith(`${t} `))) : texts
  const rest = all.length - max
  return all.slice(0, max).join(', ') + (rest > 0 ? ` + ${rest} more` : '')
}

// Where a product is on record and what it comes as: each country with its own forms
// ("Philippines: tablet 25 mg"), since a brand is national and a form one country registers
// must never read as the other's. With one country, all its forms are that country's.
function whereAndForms(row) {
  const codes = row.country_codes || []
  const combination = row.ingredients?.length > 1
  const forms = (code) => formsLine((row.presentations || []).filter((p) => !code || p.country === code), { brand: row.brand, combination })
  if (codes.length < 2) return [[codes.map(countryLabel).join(''), forms()].filter(Boolean).join(': ')]
  return codes.map((c) => [countryLabel(c), forms(c)].filter(Boolean).join(': '))
}

// A product's line beneath its name: its ingredients, then its countries with their forms, each
// part only when there is one: "Diclofenac; Philippines: tablet 25 mg; Singapore: suppository 12.5 mg".
export const productDetail = (row) => [(row.ingredients || []).map(phName).join(' + '), ...whereAndForms(row)].filter(Boolean).join('; ')

// A medicine page's forms table for one country: every form its single-ingredient brands come
// in, once, with the strengths they list for it and how many brands come that way. Built from
// each brand's presentations by `groupForms`, so a modified release or an unpaired strength
// stays under its label as written and is never filed under a plain strength (a 100 mg
// sustained-release tablet is not a 100 mg tablet). Forms in alphabetical order by their
// label, strengths in number order, an unknown form last.
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true })
export function formsTable(brands, country) {
  const forms = new Map()
  for (const b of brands ?? []) {
    const mine = (b.presentations ?? []).filter((p) => p.country === country)
    for (const g of groupForms(mine, { brand: b.brand })) {
      for (const f of g.forms) {
        const key = `${f.dosageForm}|${f.route}`
        if (!forms.has(key)) forms.set(key, { dosageForm: f.dosageForm, route: f.route, strengths: new Set(), brands: new Set() })
        const row = forms.get(key)
        row.brands.add(b.product_id)
        for (const s of f.strengths) row.strengths.add(s)
      }
    }
  }
  // As groupForms does within one brand: a form with no route joins the one known route of that
  // form whose label it would read the same as, so one form is one row (review, 2026-10-27:
  // acetaminophen's suspensions were two rows, 74 brands and 36).
  for (const [key, f] of forms) {
    if (!f.dosageForm || f.route) continue
    const known = [...forms.values()].filter((g) => g.dosageForm === f.dosageForm && g.route)
    if (known.length !== 1 || formLabel(f.dosageForm, known[0].route) !== formLabel(f.dosageForm, null)) continue
    for (const s of f.strengths) known[0].strengths.add(s)
    for (const id of f.brands) known[0].brands.add(id)
    forms.delete(key)
  }
  return [...forms.values()]
    .map((f) => ({ dosageForm: f.dosageForm, route: f.route, strengths: [...f.strengths].sort(natural), products: f.brands.size }))
    .sort((a, b) => (a.dosageForm ? 0 : 1) - (b.dosageForm ? 0 : 1)
      || natural(formLabel(a.dosageForm, a.route), formLabel(b.dosageForm, b.route)))
}
