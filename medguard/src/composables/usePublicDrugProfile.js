import { ref, watch } from 'vue'
import { api } from '@/util/api'
import { useDrugSearch } from '@/composables/useDrugSearch'
import { debounce } from '@/util/debounce'

// The combobox model is a suggestion object when one is picked, or a plain string
// when the user types freely. Resolve either to a name to look up.
export const nameOf = (v) => (v && typeof v === 'object' ? v.value : v)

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
