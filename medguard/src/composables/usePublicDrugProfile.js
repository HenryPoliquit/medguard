import { ref, watch } from 'vue'
import { api } from '@/util/api'
import { useDrugSearch } from '@/composables/useDrugSearch'
import { debounce } from '@/util/debounce'

// The combobox model is a suggestion object when one is picked, or a plain string
// when the user types freely. Resolve either to a name to look up.
export const nameOf = (v) => (v && typeof v === 'object' ? v.value : v)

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

  async function lookup(name) {
    const mine = ++seq
    loading.value = true
    try {
      const { data } = await api.get(`/api/public/drugs/${encodeURIComponent(name)}`)
      if (mine === seq) { profile.value = data; error.value = '' }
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
    runLookup(name)
  })

  return { value, profile, loading, error, items, onSearch, loadInitial }
}
