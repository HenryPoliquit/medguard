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
// modified release by other names. A test pins the same cases.
const MODIFIED_RELEASE = /\b(?:extended|sustained|prolonged|controlled|modified|delayed)[\s-]+release\b|\b(?:ER|SR|XR|CR|MR)\b|\b(?:enteric[\s-]+coated|gastro[\s-]*resistant|long[\s-]+acting|depot|retard)\b/i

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

const paired = (p) => p.strengths?.length > 0

// How one presentation's strength reads: the paired strength (a combination's with its
// ingredients, "ibuprofen 200 mg + acetaminophen 325 mg", in the stored order), else the label
// exactly as the register wrote it. Never a guess at a strength the register did not pair.
const strengthText = (p) => {
  if (!paired(p)) return p.label
  if (p.strengths.length === 1) return p.strengths[0].strength
  return p.strengths.map((s) => `${s.ingredient} ${s.strength}`).join(' + ')
}

// A medicine's forms by country (codes sorted), then by form and route, each with its
// distinct strengths in first-seen order. An unknown form has no usable route either, so
// every one of a country's falls into a single "other" group.
export function groupForms(presentations) {
  const countries = new Map()
  for (const p of presentations ?? []) {
    if (!countries.has(p.country)) countries.set(p.country, new Map())
    const groups = countries.get(p.country)
    const route = p.dosage_form ? p.route : null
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
// tablet). Plural drops take none.
const withArticle = (s) => {
  if (/drops$/.test(s)) return s
  return `${/^(?:[aeiou]|8|1[18](?!\d))/i.test(s) ? 'an' : 'a'} ${s}`
}

// A presentation in a sentence: "500 mg tablet". A modified release, or one whose strength
// was not paired, keeps its label as written, so two sides that differ never read the same.
const phrase = (p) => (paired(p) && p.dosage_form && !isModifiedRelease(p.label)
  ? `${strengthText(p)} ${formLabel(p.dosage_form, p.route)}`
  : p.label)

// Which forms two medicines share, and a sentence saying so (spec §5.1). Takes the two
// profiles, each { presentations?, lookedUp?, brand?, drugName? }.
//
// Two presentations match when their form and route are known and equal, their paired
// strengths are the same set of ingredient=strength, and neither is a modified release.
// One that is not paired never matches: nothing is guessed. `line` is null when either side
// has no presentations (nothing was compared); when nothing matches it says what each side
// is instead, so the reader sees why.
export function strengthMatch(a, b) {
  const ps = (side) => side?.presentations ?? []
  if (!ps(a).length || !ps(b).length) return { shared: [], line: null }

  const matchable = (p) => paired(p) && p.dosage_form && p.route && !isModifiedRelease(p.label)
  const keyOf = (p) => [
    p.dosage_form, p.route, p.strengths.map((s) => `${s.ingredient}=${s.strength}`).sort().join('|'),
  ].join('/')
  const inB = new Set(ps(b).filter(matchable).map(keyOf))

  const shared = new Map()
  for (const p of ps(a).filter(matchable)) {
    const key = keyOf(p)
    if (inB.has(key) && !shared.has(key)) {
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
// presentation without a paired strength or a form is its label as written.
export function formsLine(presentations, { max = 3 } = {}) {
  const all = [...new Set((presentations ?? []).map((p) => (paired(p) && p.dosage_form
    ? `${formLabel(p.dosage_form, p.route)} ${strengthText(p)}`
    : p.label)))]
  const rest = all.length - max
  return all.slice(0, max).join(' · ') + (rest > 0 ? ` + ${rest} more` : '')
}
