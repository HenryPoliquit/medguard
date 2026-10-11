import { ref, watch } from 'vue'
import { api } from '@/util/api'
import { useDrugSearch } from '@/composables/useDrugSearch'
import { debounce } from '@/util/debounce'

// The combobox model is a suggestion object when one is picked, or a plain string
// when the user types freely. Resolve either to a name to look up.
export const nameOf = (v) => (v && typeof v === 'object' ? v.value : v)

// The name the reader looked it up BY: a picked suggestion's title (the brand or alias it
// was found as), or the text they typed. "You looked up" echoes this, not the reference
// name, which the card shows as the active ingredient.
export const labelOf = (v) => (v && typeof v === 'object' ? v.title : v) ?? null

// Compare's verdict for two identity profiles: same active ingredient = the same
// medicine, else the same class = related, else different. Returns null until both
// sides are loaded. Pure and exported so it can be tested without mounting the view.
//
// This compares IDENTITY only and says nothing about whether two medicines are safe
// together — that is interaction data, which the public view never receives. The
// glyph carries the answer alongside the label so it never relies on colour.
export function verdictFor(a, b) {
  if (!a || !b) return null
  const gen = (p) => (p.genericName || '').toLowerCase()
  const cls = (p) => (p.className || '').toLowerCase()

  if (gen(a) && gen(a) === gen(b)) {
    return { blockClass: 'v-same', glyph: '=', label: 'Same medicine', detail: `Both are ${a.genericName}.` }
  }
  if (cls(a) && cls(a) === cls(b)) {
    return {
      blockClass: 'v-class',
      glyph: '≈',
      label: 'Same drug class',
      detail: `Different active ingredients, both in ${a.className}.`,
    }
  }
  return {
    blockClass: 'v-diff',
    glyph: '≠',
    label: 'Different medicines',
    detail: 'Different active ingredients and drug classes.',
  }
}

// Country codes the brand data is scoped to. Display only — the API returns codes.
const COUNTRY_NAMES = {
  PH: 'the Philippines',
  SG: 'Singapore',
  GB: 'the UK',
  US: 'the US',
}
export const countryName = (code) => COUNTRY_NAMES[code] || code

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
const SUPPLY_LABELS = {
  rx: 'Prescription only',
  pharmacy: 'Pharmacy only',
  general: 'General sale',
}
export function supplyLabel(statuses) {
  if (!Array.isArray(statuses) || statuses.length === 0) return null
  if (statuses.length > 1) return 'Varies by preparation'
  return SUPPLY_LABELS[statuses[0]] || null
}

// The markets to render for a profile, given the reader's chosen country.
//
// DISPLAY ONLY. Drug-name resolution is never filtered by this: the API matches against
// every country's brands pooled together, so "Tylenol" still finds the medicine while
// Singapore is selected. Someone holding a box from abroad must be able to look it up —
// filtering the lookup as well as the display would take that away.
//
// Returns [] when the chosen country has no brands for this drug, which the view reports
// explicitly. Rendering nothing would read as "this medicine has no brands" rather than
// "MedGuard has no brands for it here", and those are different statements.
export function marketsFor(profile, selection, allValue = 'ALL') {
  const markets = (profile && profile.markets) || []
  if (selection === allValue) return markets
  return markets.filter((m) => m.country === selection)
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
  let seq = 0

  // The label is captured with the request, so a heading always names the medicine whose
  // profile is beneath it, even while the next lookup is still in flight.
  async function lookup(name, label) {
    const mine = ++seq
    loading.value = true
    try {
      const { data } = await api.get(`/api/public/drugs/${encodeURIComponent(name)}`)
      if (mine === seq) { profile.value = { ...data, lookedUp: label }; error.value = '' }
    } catch {
      if (mine === seq) {
        profile.value = null
        error.value = 'We couldn’t find that medicine. Check the spelling, or pick one from the list.'
      }
    } finally {
      if (mine === seq) loading.value = false
    }
  }

  const runLookup = debounce(lookup, 300)

  watch(value, (v) => {
    error.value = ''
    const name = nameOf(v)
    if (!name) {
      runLookup.cancel()
      profile.value = null
      return
    }
    runLookup(name, labelOf(v))
  })

  return { value, profile, loading, error, items, onSearch, loadInitial }
}
