import { onBeforeUnmount, onMounted, ref } from 'vue'

/** Reactive `matchMedia`, e.g. `useMediaQuery('(min-width: 1280px)')`. */
export function useMediaQuery(query: string) {
  const matches = ref(typeof window !== 'undefined' && window.matchMedia?.(query).matches === true)
  let media: MediaQueryList | undefined
  const update = (event: MediaQueryListEvent) => (matches.value = event.matches)

  onMounted(() => {
    media = window.matchMedia?.(query)
    if (!media) return
    matches.value = media.matches
    media.addEventListener('change', update)
  })
  onBeforeUnmount(() => media?.removeEventListener('change', update))

  return matches
}
