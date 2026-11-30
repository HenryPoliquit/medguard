import { onScopeDispose, ref } from 'vue'

// Android's compact width; the CSS writes 599.98px, so the two never both apply.
export const PHONE = '(max-width: 599.98px)'
export const DESKTOP = '(min-width: 960px)'

// False where the browser cannot say, so anything unsure gets the wide layout.
export function useMedia(query) {
  const list = typeof window === 'undefined' ? null : window.matchMedia?.(query)
  const matches = ref(Boolean(list?.matches))
  if (list?.addEventListener) {
    const onChange = (e) => { matches.value = e.matches }
    list.addEventListener('change', onChange)
    onScopeDispose(() => list.removeEventListener('change', onChange))
  }
  return matches
}

export const useIsPhone = () => useMedia(PHONE)
