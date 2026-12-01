<script setup lang="ts">
import { useRoute } from 'vue-router'

/** Standings, playoff odds and the draft lottery: three views of the same table. */
const route = useRoute()
const links = [
  { name: 'standings', label: 'Standings' },
  { name: 'odds', label: 'Playoff odds' },
  { name: 'lottery', label: 'Lottery' },
] as const
</script>

<template>
  <nav class="inline-flex rounded-full border border-line bg-surface p-1" aria-label="Standings views" data-testid="standings-nav">
    <RouterLink
      v-for="link in links"
      :key="link.name"
      :to="{ name: link.name }"
      replace
      class="rounded-full px-3.5 py-1 text-sm font-semibold whitespace-nowrap transition"
      :class="route.name === link.name ? 'bg-surface-2 text-ink shadow-sm' : 'text-ink-muted hover:text-ink'"
      :aria-current="route.name === link.name ? 'page' : undefined"
    >
      {{ link.label }}
    </RouterLink>
  </nav>
</template>
