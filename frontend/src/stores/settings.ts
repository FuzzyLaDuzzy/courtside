import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { CANVAS, type Theme } from '@/lib/colors'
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

  function toggleTheme() {
    theme.value = theme.value === 'dark' ? 'light' : 'dark'
  }

  return { theme, toggleTheme }
})
