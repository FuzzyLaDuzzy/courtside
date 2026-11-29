<script setup lang="ts">
import { computed } from 'vue'
import type { StatusView } from '@/lib/gameStatus'

const props = defineProps<{ status: StatusView; size?: 'sm' | 'lg' }>()

const tone = computed(
  () =>
    ({
      live: 'bg-live/14 text-live',
      final: 'bg-surface-2 text-ink',
      upcoming: 'bg-surface-2 text-ink',
      alert: 'bg-accent/15 text-accent',
    })[props.status.tone],
)
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 rounded-full font-display font-bold tracking-wide uppercase tabular"
    :class="[tone, size === 'lg' ? 'px-3.5 py-1 text-base' : 'px-2.5 py-0.5 text-[13px]']"
    data-testid="game-status"
  >
    <span v-if="status.tone === 'live'" class="relative flex size-2" aria-hidden="true">
      <span class="absolute inline-flex size-full animate-ping rounded-full bg-live opacity-70" />
      <span class="relative inline-flex size-2 rounded-full bg-live" />
    </span>
    {{ status.label }}
  </span>
</template>
