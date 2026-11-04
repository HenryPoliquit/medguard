import { onScopeDispose, ref } from 'vue'

// A phone is any window under 600px (Android's compact width, which holds 99.96% of phones held
// upright). The same width is written in the CSS as 599.98px, so the two never both apply.
export const PHONE = '(max-width: 599.98px)'
// Where the desktop's sizes begin. Below it, down to a phone, is a tablet.
export const DESKTOP = '(min-width: 960px)'

// Whether a media query matches, kept up to date as the window or the phone turns. False where
// the browser cannot say, so anything unsure gets the wide layout.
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
