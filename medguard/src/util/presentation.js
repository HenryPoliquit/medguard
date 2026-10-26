import { joinAnd } from '@/config/severity'

// What a product comes as, read from the presentations the public API serves:
// { label, dosage_form, route, country, strengths }, where `strengths` is
// [{ ingredient, strength }] in the register's order, or null when the register's text could
// not be paired with its ingredients. Pure decisions, so they can be tested without mounting.
//
// Identity information only: nothing here computes with a strength, and the SPA never parses
// one (the API normalised them). A strength is compared as text, never converted.

// Copy of medguard-api/db/strength.js `isModifiedRelease` (the SPA has no import path into
// db/), plus the words the owner added: gastro-resistant, long acting, depot and retard are
// modified release by other names. It also takes the Philippine register's own spellings
// ("Extended-Released", "Prolong-Release", "Enteric Film-Coated"): a miss here reads a
// modified release as the plain medicine, the unsafe direction. A test pins the cases.
const MODIFIED_RELEASE = /\b(?:extended|sustained|prolong(?:ed)?|controlled|modified|delayed)[\s-]+released?\b|\b(?:ER|SR|XR|CR|MR)\b|\b(?:enteric[\s-]+(?:film[\s-]*)?coated|gastro[\s-]*resistant|long[\s-]+acting|depot|retard)\b/i

// Whether a label names a modified-release form, whose strength is not the same medicine's
// plain one: 650 mg extended-release is not 650 mg.
export const isModifiedRelease = (label) => MODIFIED_RELEASE.test(String(label ?? ''))

const DROPS = { oral: 'oral drops', ophthalmic: 'eye drops', otic: 'ear drops', nasal: 'nose drops' }

// The word a reader knows a form by. The register's "solution" for a needle is an injection,
// and drops are named for where they go. An unknown form reads as "other".
export function formLabel(dosageForm, route) {
  if (!dosageForm) return 'other'
  if (route === 'parenteral' && (dosageForm === 'solution' || dosageForm === 'suspension')) return 'injection'
  if (dosageForm === 'drops' && DROPS[route]) return DROPS[route]
  return dosageForm
}

// Whether a presentation can be shown as its form and bare strength: the register's strengths
// were paired, its form is known, and it is not a modified release (whose bare strength reads
// as the plain medicine's). Anything else is shown by its label exactly as the register wrote
// it, so nothing is guessed and an extended-release 650 mg never merges with a plain one.
const paired = (p) => p.strengths?.length > 0
const plain = (p) => paired(p) && Boolean(p.dosage_form) && !isModifiedRelease(p.label)

// How one presentation's strength reads: the paired strength (a combination's with its
// ingredients, "ibuprofen 200 mg + acetaminophen 325 mg", in the stored order), else its label.
const strengthText = (p) => {
  if (!plain(p)) return p.label
  if (p.strengths.length === 1) return p.strengths[0].strength
  return p.strengths.map((s) => `${s.ingredient} ${s.strength}`).join(' + ')
}

// A medicine's forms by country (codes sorted), then by form and route, each with its
// distinct strengths in first-seen order. An unknown form has no usable route either, so
// every one of a country's falls into a single "other" group.
//
// For display only, a form with no route joins its country's one entry of that form whose
// known route gives the same label: Biogesic's strawberry suspension (no route) is listed with
// its oral one. Two known routes, or a label the route would change (a solution is not known
// to be an injection), keep it apart. Matching still needs a known route (strengthMatch).
export function groupForms(presentations) {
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
    groups.get(key).strengths.add(strengthText(p))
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
const phrase = (p) => (plain(p) ? `${strengthText(p)} ${formLabel(p.dosage_form, p.route)}` : p.label)

// Two presentations match when their form and route are known and equal, their paired
// strengths are the same set of ingredient=strength, and neither is a modified release.
// One that is not paired never matches: nothing is guessed. The set is sorted, so a
// combination matches whichever order each register lists its ingredients in.
const ps = (side) => side?.presentations ?? []
const matchable = (p) => plain(p) && Boolean(p.route)
const keyOf = (p) => [
  p.dosage_form, p.route, p.strengths.map((s) => `${s.ingredient}=${s.strength}`).sort().join('|'),
].join('/')
// This side's presentations that the other side also comes as.
const matching = (side, other) => {
  const theirs = new Set(ps(other).filter(matchable).map(keyOf))
  return ps(side).filter((p) => matchable(p) && theirs.has(keyOf(p)))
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
      shared.set(key, { dosageForm: p.dosage_form, route: p.route, strength: strengthText(p) })
    }
  }
  if (shared.size) {
    const those = [...shared.values()].map((s) => withArticle(`${s.strength} ${formLabel(s.dosageForm, s.route)}`))
    return { shared: [...shared.values()], line: `Both come as ${joinAnd(those)}.` }
  }

  const nameOf = (side) => side.brand || side.lookedUp || side.drugName
  return { shared: [], line: `${nameOf(a)} is ${comesAs(ps(a))}; ${nameOf(b)} is ${comesAs(ps(b))}.` }
}

// The "in both" mark on one card: a predicate over that card's groupForms entries,
// (form, strength) => whether the other side also comes as it. It is strengthMatch's own
// match, read back in this card's text, so a combination the other register lists in
// another order is still marked, and nothing is compared across the two cards as text.
export function inBoth(side, other) {
  const marked = new Set(matching(side, other).map((p) => `${p.dosage_form}|${p.route}|${strengthText(p)}`))
  return (form, strength) => marked.has(`${form.dosageForm}|${form.route}|${strength}`)
}

// A side's first two distinct forms, "a 500 mg tablet or a 120 mg/5 mL syrup", and how many
// more there are when it has them: a capped list must say so.
function comesAs(presentations) {
  const all = [...new Set(presentations.map(phrase))]
  const shown = all.slice(0, 2).map(withArticle)
  const more = all.length - shown.length
  return more ? `${shown.join(', ')} or ${more} more` : shown.join(' or ')
}

// A compact list for a chooser: "tablet 25 mg · injection 25 mg/mL", each distinct form and
// strength once whichever country lists it, the first `max` and then "+ N more". A
// presentation that is not plain (see above) is its label as written.
export function formsLine(presentations, { max = 3 } = {}) {
  const all = [...new Set((presentations ?? []).map((p) => (plain(p)
    ? `${formLabel(p.dosage_form, p.route)} ${strengthText(p)}`
    : p.label)))]
  const rest = all.length - max
  return all.slice(0, max).join(' · ') + (rest > 0 ? ` + ${rest} more` : '')
}
