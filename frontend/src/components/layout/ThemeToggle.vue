<script setup lang="ts">
import { Moon, Sun } from '@lucide/vue'
import { computed } from 'vue'
import { useSettingsStore } from '@/stores/settings'

defineProps<{ withLabel?: boolean }>()

const settings = useSettingsStore()
const next = computed(() => (settings.theme === 'dark' ? 'light' : 'dark'))
</script>

<template>
  <button
    type="button"
    class="inline-flex items-center gap-3 rounded-full border border-line bg-surface text-ink-muted transition hover:bg-surface-2 hover:text-ink"
    :class="withLabel ? 'w-full px-3 py-2.5 text-sm font-semibold' : 'size-10 justify-center'"
    :aria-label="`Switch to ${next} mode`"
    @click="(e: MouseEvent) => settings.toggleTheme({ x: e.clientX, y: e.clientY })"
  >
    <Transition name="spin" mode="out-in">
      <Sun v-if="settings.theme === 'dark'" key="sun" class="size-[18px] shrink-0" />
      <Moon v-else key="moon" class="size-[18px] shrink-0" />
    </Transition>
    <span v-if="withLabel">{{ next === 'light' ? 'Light mode' : 'Dark mode' }}</span>
  </button>
</template>
