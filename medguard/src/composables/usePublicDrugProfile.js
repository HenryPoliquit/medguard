import { ref, watch } from 'vue'
import { api } from '@/util/api'
import { useDrugSearch } from '@/composables/useDrugSearch'
import { joinAnd } from '@/config/severity'
import { debounce } from '@/util/debounce'
import { combinationNameOf, productIdOf } from '@/util/selection'
import { countryName } from '@/config/site'

export const nameOf = (v) => (v && typeof v === 'object' ? v.value : v)

// Compare's column heads echo the name looked up by, not the reference name.
export const labelOf = (v) => (v && typeof v === 'object' ? v.title : v) ?? null

// Identity only, never whether two medicines are safe together. The label says it in words.
export const titleOf = (m) => m.phName ?? m.name
export const otherNamesOf = (m) => (m.phName
  ? [m.name, ...m.aliases.filter((a) => a.toLowerCase() !== m.phName.toLowerCase())]
  : m.aliases)
export const genericOf = (i) => (i.phName ? i.phName[0].toLowerCase() + i.phName.slice(1) : i.genericName)

export const partsOf = (p) => p.ingredients || [p]
const gen = (p) => (p.genericName || '').toLowerCase()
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

// Every class is compared, since a card shows only one of several.
function sharedClass(a, b) {
  const inA = new Map((a.classes ?? []).map((c) => [c.atc, c.name]))
  const inB = new Set((b.classes ?? []).map((c) => c.atc))
  const code = [a.classAtc, b.classAtc, ...inA.keys()].find((c) => inA.has(c) && inB.has(c))
  return code ? inA.get(code) : null
}

// A fact about the boxes, never about taking them.
function combinationVerdict(a, b) {
  const inB = new Set(partsOf(b).map(gen).filter(Boolean))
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

export { countryName }

// Every distinct status is kept: one ingredient differs by preparation. Empty is NOT general sale.
// Each country's codes in its own regulator's words, never translated.
const SUPPLY_LABELS = {
  PH: { rx: 'Prescription drug', otc: 'Over-the-counter', hr: 'Household remedy' },
  SG: { rx: 'Prescription only', pharmacy: 'Pharmacy only', general: 'General sale' },
}
export function supplyLabel(country, statuses) {
  if (!Array.isArray(statuses) || statuses.length === 0) return null
  if (statuses.length > 1) return 'Varies by preparation'
  return SUPPLY_LABELS[country]?.[statuses[0]] || null
}

// A register brand is registered, not necessarily on a shelf; the US list is products sold.
const BRAND_VERBS = { PH: 'Registered in', SG: 'Registered in', US: 'Sold in' }
const verbOf = (country) => BRAND_VERBS[country] || 'Registered in'
export const brandHeading = (country) => `${verbOf(country)} ${countryName(country)} as`

export function registeredIn(codes) {
  const byVerb = new Map()
  for (const c of codes) byVerb.set(verbOf(c), [...(byVerb.get(verbOf(c)) ?? []), countryName(c)])
  return [...byVerb].map(([verb, names], i) => `${i ? verb.toLowerCase() : verb} ${joinAnd(names)}`).join('; ')
}

// A sequence guard stops a slow earlier response from replacing a newer one.
export function usePublicDrugProfile() {
  const { items, onSearch, loadInitial } = useDrugSearch({
    endpoint: '/api/public/drugs',
    limit: 20,
  })
  const value = ref(null)
  const profile = ref(null)
  const loading = ref(false)
  const error = ref('')
  const choices = ref([])
  // 404 and 409 are answers about the name, in amber; a failure is red and never reads as "couldn't
  // find".
  const failure = ref(null)
  let seq = 0
  let last = null

  // The label is captured with the request, so a heading always names the profile beneath it.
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
