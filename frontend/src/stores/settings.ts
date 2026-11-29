import { defineStore } from 'pinia'
import { nextTick, ref, watch } from 'vue'
import { CANVAS, type Theme } from '@/lib/colors'
import { viewTransitions } from '@/lib/motion'
import { storage } from '@/lib/storage'

const THEME_KEY = 'courtside:theme'

function applyTheme(theme: Theme) {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('light', theme === 'light')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', CANVAS[theme])
}

export const useSettingsStore = defineStore('settings', () => {
  const theme = ref<Theme>(storage.get(THEME_KEY) === 'light' ? 'light' : 'dark')

  watch(
    theme,
    (value) => {
      applyTheme(value)
      storage.set(THEME_KEY, value)
    },
    { immediate: true },
  )

  /** Switch theme; with `origin` (a click point) the new theme spreads in a circle from there. */
  function toggleTheme(origin?: { x: number; y: number }) {
    const next: Theme = theme.value === 'dark' ? 'light' : 'dark'
    const start = viewTransitions()
    if (!start || !origin) {
      theme.value = next
      return
    }
    const html = document.documentElement
    const radius = Math.hypot(Math.max(origin.x, innerWidth - origin.x), Math.max(origin.y, innerHeight - origin.y))
    html.style.setProperty('--reveal-x', `${origin.x}px`)
    html.style.setProperty('--reveal-y', `${origin.y}px`)
    html.style.setProperty('--reveal-r', `${radius}px`)
    html.classList.add('theme-switching')
    start(async () => {
      theme.value = next
      await nextTick()
    }).finished.finally(() => html.classList.remove('theme-switching'))
  }

  return { theme, toggleTheme }
})
