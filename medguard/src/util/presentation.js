import { joinAnd } from '@/config/severity'
import { countryLabel } from '@/config/site'
import { phGeneric, phName } from './phNames'

// Display only: a strength is compared as text, never converted or parsed.

// The one list of modified-release words (the API stores no flag); a miss reads a modified release
// as the plain medicine, the unsafe direction.
// Not OD (mostly oral drops in PH). A test pins the cases.
const MODIFIED_RELEASE = /\b(?:sustained|prolong(?:ed)?|controlled|modified|delayed|slow)[\s-]+released?\b|\bextended\b|\b(?:ER|SR|XR|CR|MR|XL|LA|EC|TR)\b|\bSA\b(?!-)|\b(?:enteric|gastro[\s-]*resistant|long[\s-]+acting|depot|retard|mups|continus|repetabs|liposom(?:e|al))\b/i

// 650 mg extended-release is not 650 mg.
export const isModifiedRelease = (text) => MODIFIED_RELEASE.test(String(text ?? ''))

const DROPS = { oral: 'oral drops', ophthalmic: 'eye drops', otic: 'ear drops', nasal: 'nose drops' }
const USUAL_ROUTE = {
  inhaler: 'inhalation', suppository: 'rectal', enema: 'rectal', pessary: 'vaginal',
  injection: 'parenteral', infusion: 'parenteral', implant: 'parenteral',
}
const FOR_INJECTION = {
  solution: 'injection', suspension: 'injection', powder: 'powder for injection', emulsion: 'emulsion for injection',
}
const ROUTE_WORD = { ophthalmic: 'eye', otic: 'ear', nasal: 'nasal', inhalation: 'inhaled', vaginal: 'vaginal', rectal: 'rectal' }

// So an eye solution never reads as the oral one.
export function formLabel(dosageForm, route) {
  if (!dosageForm) return 'other'
  if (dosageForm === 'drops' && DROPS[route]) return DROPS[route]
  if (!route || USUAL_ROUTE[dosageForm] === route) return dosageForm
  if (route === 'parenteral') return FOR_INJECTION[dosageForm] ?? dosageForm
  return ROUTE_WORD[route] ? `${ROUTE_WORD[route]} ${dosageForm}` : dosageForm
}

// Anything not paired, of unknown form or a modified release is shown as the register wrote it.
// `mr`: the brand names a release ("Tegretol CR 200"), which Singapore's labels often leave out.
const paired = (p) => p.strengths?.length > 0
const plain = (p, mr) => paired(p) && Boolean(p.dosage_form) && !mr && !isModifiedRelease(p.label)
const releaseByBrand = (side) => isModifiedRelease(side?.brand)

// Display only: "&&" is Singapore's delimiter.
export const asWritten = (label) => label?.replace(/\s*&&\s*/g, ' + ') ?? null

// By ingredient, not register order, so two registrations of one tablet are one entry.
const strengthText = (p, mr) => {
  if (!plain(p, mr)) return asWritten(p.label)
  if (p.strengths.length === 1) return p.strengths[0].strength
  return [...p.strengths]
    .sort((a, b) => a.ingredient.localeCompare(b.ingredient))
    .map((s) => `${phGeneric(s.ingredient)} ${s.strength}`).join(' + ')
}

// A routeless form joins the one entry whose known route reads the same (Biogesic's strawberry
// suspension).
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

const withArticle = (s) => {
  if (/(?:drops|granules)$/i.test(s)) return s
  return `${/^(?:[aeiou]|8|1[18](?!\d))/i.test(s) ? 'an' : 'a'} ${s}`
}

const phrase = (p, mr) => (plain(p, mr) ? `${strengthText(p, mr)} ${formLabel(p.dosage_form, p.route)}` : asWritten(p.label))

// One that is not paired never matches: nothing is guessed.
const ps = (side) => side?.presentations ?? []
const matchable = (p, mr) => plain(p, mr) && Boolean(p.route)
const keyOf = (p) => [
  p.dosage_form, p.route, p.strengths.map((s) => `${s.ingredient}=${s.strength}`).sort().join('|'),
].join('/')
const matching = (side, other) => {
  const [mine, theirsMr] = [releaseByBrand(side), releaseByBrand(other)]
  const theirs = new Set(ps(other).filter((p) => matchable(p, theirsMr)).map(keyOf))
  return ps(side).filter((p) => matchable(p, mine) && theirs.has(keyOf(p)))
}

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

// strengthMatch's own match, read back in this column, so nothing is compared across columns as
// text.
export function inBoth(side, other) {
  const marked = new Set(matching(side, other).map((p) => `${p.dosage_form}|${p.route}|${strengthText(p, false)}`))
  return (form, strength) => marked.has(`${form.dosageForm}|${form.route}|${strength}`)
}

function comesAs(side) {
  const mr = releaseByBrand(side)
  const all = [...new Set(ps(side).map((p) => phrase(p, mr)))]
  const shown = all.slice(0, 2).map(withArticle)
  const more = all.length - shown.length
  return more ? `${shown.join(', ')} or ${more} more` : shown.join(' or ')
}

// "200 mg/325 mg Tablet" does not say which ingredient each amount is; RxNorm's labels do.
const byPosition = (p, mr) => p.country !== 'US' && !plain(p, mr)

export const strengthsByPosition = (side) => side?.ingredients?.length > 1
  && ps(side).some((p) => byPosition(p, releaseByBrand(side)))

const formOnly = (p, mr) => (p.dosage_form
  ? `${mr || isModifiedRelease(p.label) ? 'modified-release ' : ''}${formLabel(p.dosage_form, p.route)}`
  : null)

// Tablets and capsules first: alphabetical order would bury Biogesic's 500 mg tablet.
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

// A form one country registers must never read as another's.
function whereAndForms(row) {
  const codes = row.country_codes || []
  const combination = row.ingredients?.length > 1
  const forms = (code) => formsLine((row.presentations || []).filter((p) => !code || p.country === code), { brand: row.brand, combination })
  if (codes.length < 2) return [[codes.map(countryLabel).join(''), forms()].filter(Boolean).join(': ')]
  return codes.map((c) => [countryLabel(c), forms(c)].filter(Boolean).join(': '))
}

export const productDetail = (row) => [(row.ingredients || []).map(phName).join(' + '), ...whereAndForms(row)].filter(Boolean).join('; ')

// A modified release or unpaired strength stays under its label as written.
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
  // One form is one row (acetaminophen's suspensions were two).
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
