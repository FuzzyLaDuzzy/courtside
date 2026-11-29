<script setup lang="ts">
import { ref, watch } from 'vue'

/** A score that briefly pops when it changes (live games). */
const props = defineProps<{ value: number | null }>()

const bumping = ref(false)
watch(
  () => props.value,
  (now, before) => {
    if (now == null || before == null || now === before) return
    bumping.value = false
    requestAnimationFrame(() => (bumping.value = true))
  },
)
</script>

<template>
  <span :class="bumping ? 'score-bump' : ''" data-testid="score" @animationend="bumping = false">{{ value ?? '–' }}</span>
</template>
