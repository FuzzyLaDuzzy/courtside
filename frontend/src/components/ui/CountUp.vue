<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { prefersReducedMotion, tween } from '@/lib/motion'
import { fmtNum } from '@/lib/stats'

/** A number that counts up to its value when it first appears. */
const props = withDefaults(defineProps<{ value: number | null; digits?: number; duration?: number }>(), {
  digits: 1,
  duration: 750,
})

// Start from 0 (not "–") so a real number shows even before the first animation frame.
const shown = ref<number | null>(props.value == null ? null : 0)
let frame = 0

watch(
  () => props.value,
  (to) => {
    cancelAnimationFrame(frame)
    if (to == null || prefersReducedMotion()) {
      shown.value = to
      return
    }
    const from = shown.value ?? 0
    const start = performance.now()
    const step = (now: number) => {
      const t = (now - start) / props.duration
      shown.value = t >= 1 ? to : tween(from, to, t)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  },
  { immediate: true },
)
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <span>{{ fmtNum(shown, digits) }}</span>
</template>
