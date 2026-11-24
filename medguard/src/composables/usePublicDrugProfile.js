import { ref, watch } from 'vue'
import { api } from '@/util/api'
import { useDrugSearch } from '@/composables/useDrugSearch'
import { joinAnd } from '@/config/severity'
import { debounce } from '@/util/debounce'
import { combinationNameOf, productIdOf } from '@/util/selection'
import { countryName } from '@/config/site'

// The combobox model is a suggestion object when one is picked, or a plain string
// when the user types freely. Resolve either to a name to look up.
export const nameOf = (v) => (v && typeof v === 'object' ? v.value : v)

// The name the reader looked it up BY: a picked suggestion's title (the brand or alias it
// was found as), or the text they typed. Compare's column heads echo this, not the reference
// name, which the table shows as the active ingredient.
export const labelOf = (v) => (v && typeof v === 'object' ? v.title : v) ?? null

// Compare's verdict for two identity profiles: same active ingredient = the same
// medicine, else the same class = related, else different. Returns null until both
// sides are loaded. Pure and exported so it can be tested without mounting the view.
//
// A combination is compared by its ingredients alone (combination-products spec §5.3):
// the same set is the same medicine, an overlap shares an ingredient, and nothing in
// common is different. "Same drug class" stays for two single medicines.
//
// This compares IDENTITY only and says nothing about whether two medicines are safe
// together — that is interaction data, which the public view never receives. The label
// says the answer in words, so it never relies on colour.
// A medicine's title where the Philippine formulary calls it otherwise (the API's `phName`:
// Paracetamol for Acetaminophen), else DDInter's name; and its other names to list beneath,
// DDInter's first and the title never twice (docs/audit/2026-11-01-deferred-items-plan.md).
export const titleOf = (m) => m.phName ?? m.name
export const otherNamesOf = (m) => (m.phName
  ? [m.name, ...m.aliases.filter((a) => a.toLowerCase() !== m.phName.toLowerCase())]
  : m.aliases)
// An ingredient as a generic-name line writes it, lower case like RxNorm's generics: its
// Philippine name where it has one, its first letter lowered ("hepatitis B immunoglobulin").
export const genericOf = (i) => (i.phName ? i.phName[0].toLowerCase() + i.phName.slice(1) : i.genericName)

// A medicine's parts, its ingredients or itself, each matched on its generic.
export const partsOf = (p) => p.ingredients || [p]
const gen = (p) => (p.genericName || '').toLowerCase()
// Whether an ingredient is also in the other medicine (none while there is no other).
export function sharedWith(other) {
  const names = new Set(other ? partsOf(other).map(gen).filter(Boolean) : [])
  return (part) => names.has(gen(part))
}

export function verdictFor(a, b) {
  if (!a || !b) return null
  const cls = (p) => (p.className || '').toLowerCase()
  if (partsOf(a).length > 1 || partsOf(b).length > 1) return combinationVerdict(a, b)

  if (gen(a) && gen(a) === gen(b)) {
    return { label: 'Same medicine', detail: `Both are ${genericOf(a)}.` }
  }
  const shared = cls(a) && cls(a) === cls(b) ? a.className : sharedClass(a, b)
  if (shared) {
    return {
      label: 'Same drug class',
      detail: `Different active ingredients, both in ${shared}.`,
    }
  }
  return {
    label: 'Different medicines',
    detail: 'Different active ingredients and drug classes.',
  }
}

// A class two single medicines both carry, by name, or null. The class a card shows is one of
// several (dexamethasone shows C05AA, prednisolone A07EA, and both are H02AB glucocorticoids),
// so `classes`, every therapeutic class the API sends, is compared: a card's own class first
// when the other medicine has it too, else the first both carry.
function sharedClass(a, b) {
  const inA = new Map((a.classes ?? []).map((c) => [c.atc, c.name]))
  const inB = new Set((b.classes ?? []).map((c) => c.atc))
  const code = [a.classAtc, b.classAtc, ...inA.keys()].find((c) => inA.has(c) && inB.has(c))
  return code ? inA.get(code) : null
}

// The shared line is a fact about the boxes, never about taking them (owner): "Together,
// they are two sources of X."
function combinationVerdict(a, b) {
  const inB = new Set(partsOf(b).map(gen).filter(Boolean))
  // Matched on the generic, written as the page writes an ingredient (genericOf).
  const sharedParts = partsOf(a).filter((i) => gen(i) && inB.has(gen(i)))
  const shared = sharedParts.map(genericOf)
  if (!shared.length) {
    return { label: 'Different medicines', detail: 'No active ingredient in common.' }
  }
  const both = `Both contain ${joinAnd(shared)}.`
  const common = new Set(sharedParts.map(gen))
  const extras = [a, b]
    .map((p) => [p, partsOf(p).filter((i) => !common.has(gen(i))).map(genericOf)])
    .filter(([, more]) => more.length)
  if (!extras.length) return { label: 'Same medicine', detail: both }
  return {
    label: 'Shares an ingredient',
    detail: [both, ...extras.map(([p, more]) => `${p.brand || p.lookedUp || p.drugName} also contains ${joinAnd(more)}.`)].join(' '),
    sources: `Together, they are two sources of ${joinAnd(shared)}.`,
  }
}

// Country names live in config/site.js, where the search list's utilities can read them too.
export { countryName }

// How a set of legal supply statuses reads to a member of the public.
//
// The API returns every DISTINCT status recorded for that drug in that country and does
// not collapse them, because one ingredient legitimately differs across preparations —
// paracetamol is general-sale as a 500 mg tablet and prescription-only as an infusion.
// Naming one of those would be false about the other, so more than one status says so
// plainly instead.
//
// An empty list is NOT "general sale". It means nothing was recorded, which is why this
// returns null and the chip is not rendered at all. Guessing here would tell someone
// they can buy a prescription medicine off the shelf.
//
// Each country's classes are named in its own regulator's words, and nothing is
// translated between them (docs/audit/2026-10-22-ph-fda-brands-spec.md §5.5): a code that
// is not that country's own reads as nothing rather than as another country's class.
const SUPPLY_LABELS = {
  PH: { rx: 'Prescription drug', otc: 'Over-the-counter', hr: 'Household remedy' },
  SG: { rx: 'Prescription only', pharmacy: 'Pharmacy only', general: 'General sale' },
}
export function supplyLabel(country, statuses) {
  if (!Array.isArray(statuses) || statuses.length === 0) return null
  if (statuses.length > 1) return 'Varies by preparation'
  return SUPPLY_LABELS[country]?.[statuses[0]] || null
}

// A country's brand heading. The Philippine and Singapore lists are registers, so a brand
// there is registered, which does not mean it is on a shelf today; the US list is
// RxNorm's record of products sold (spec §5.6).
const BRAND_VERBS = { PH: 'Registered in', SG: 'Registered in', US: 'Sold in' }
const verbOf = (country) => BRAND_VERBS[country] || 'Registered in'
export const brandHeading = (country) => `${verbOf(country)} ${countryName(country)} as`

// Where a product is on record, in the same words, each verb once:
// "Registered in the Philippines and Singapore; sold in the US".
export function registeredIn(codes) {
  const byVerb = new Map()
  for (const c of codes) byVerb.set(verbOf(c), [...(byVerb.get(verbOf(c)) ?? []), countryName(c)])
  return [...byVerb].map(([verb, names], i) => `${i ? verb.toLowerCase() : verb} ${joinAnd(names)}`).join('; ')
}

// One public "Compare medicines" field: the drug-name typeahead (public endpoint)
// plus the resolved identity profile. The lookup is debounced off the typed/selected
// value, so free text resolves on a brief pause without pressing Enter, and a
// sequence guard stops a slow earlier response from clobbering a newer one.
export function usePublicDrugProfile() {
  const { items, onSearch, loadInitial } = useDrugSearch({
    endpoint: '/api/public/drugs',
    limit: 20,
  })
  const value = ref(null)
  const profile = ref(null)
  const loading = ref(false)
  const error = ref('')
  // The products a 409 says the name could mean.
  const choices = ref([])
  // The error, only when the lookup itself failed. A 404 (not in the reference data) and a 409
  // (several products) are answers about the name, shown in amber; a failure is shown in red and
  // must never read as "couldn't find" (2026-10-31).
  const failure = ref(null)
  let seq = 0
  let last = null

  // The label is captured with the request, so a heading always names the medicine whose
  // profile is beneath it, even while the next lookup is still in flight.
  // A product picked from the list is loaded by its id; anything else by name, a combination
  // name (Co-amoxiclav) by the name its token carries.
  async function lookup(name, label) {
    const mine = ++seq
    last = [name, label]
    loading.value = true
    failure.value = null
    try {
      const id = productIdOf(name)
      const { data } = await api.get(id === null
        ? `/api/public/drugs/${encodeURIComponent(combinationNameOf(name) ?? name)}`
        : `/api/public/products/${id}`)
      // A product keeps its id, so its card can link to its brand page.
      // The product picked, else the one the API resolved a typed brand to (a drug's name has none).
      if (mine === seq) { profile.value = { ...data, lookedUp: label, productId: id ?? data.productId ?? null }; error.value = ''; choices.value = [] }
    } catch (e) {
      if (mine === seq) {
        profile.value = null
        choices.value = e.candidates ?? []
        // By kind, not status: a 404 that is not the API's own is a failure (util/api.js).
        failure.value = e.kind === 'not-found' || e.kind === 'ambiguous' ? null : e
        error.value = e.kind === 'ambiguous'
          ? 'That name matches several products. Pick the one you mean.'
          : e.kind === 'not-found'
          ? 'We couldn’t find that medicine. Check the spelling, or pick one from the list.'
          : ''
      }
    } finally {
      if (mine === seq) loading.value = false
    }
  }

  const runLookup = debounce(lookup, 300)
  const retry = () => lookup(...last)

  watch(value, (v) => {
    error.value = ''
    choices.value = []
    failure.value = null
    const name = nameOf(v)
    if (!name) {
      runLookup.cancel()
      profile.value = null
      return
    }
    runLookup(name, labelOf(v))
  })

  return { value, profile, loading, error, choices, failure, retry, items, onSearch, loadInitial }
}
