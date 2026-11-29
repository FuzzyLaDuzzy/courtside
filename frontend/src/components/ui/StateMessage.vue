<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{ icon: Component; title: string; body?: string; tone?: 'neutral' | 'error' }>()
</script>

<template>
  <div class="glass flex flex-col items-center rounded-2xl px-6 py-12 text-center" role="status">
    <span
      class="grid size-14 place-items-center rounded-2xl"
      :class="tone === 'error' ? 'bg-live/12 text-live' : 'bg-surface-2 text-ink-muted'"
    >
      <component :is="icon" class="size-7" />
    </span>
    <h3 class="mt-4 font-display text-2xl font-bold uppercase tracking-tight">{{ title }}</h3>
    <p v-if="body" class="mt-1 max-w-sm text-sm text-ink-muted">{{ body }}</p>
    <div v-if="$slots.default" class="mt-5 flex flex-wrap justify-center gap-2">
      <slot />
    </div>
  </div>
</template>
