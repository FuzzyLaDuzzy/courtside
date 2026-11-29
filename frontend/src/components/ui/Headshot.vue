<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { initials, parseHex, readableOn } from '@/lib/colors'

const props = withDefaults(defineProps<{ src: string | null; name: string; size?: number; color?: string | null }>(), {
  size: 32,
  color: null,
})

const failed = ref(false)
watch(
  () => props.src,
  () => (failed.value = false),
)

const box = computed(() => ({ width: `${props.size}px`, height: `${props.size}px` }))
const fallback = computed(() => {
  const background = parseHex(props.color) ? props.color! : '#5f687b'
  return { background, color: readableOn(background), fontSize: `${Math.round(props.size * 0.38)}px` }
})
</script>

<template>
  <span class="relative block shrink-0 overflow-hidden rounded-full bg-surface-2 ring-1 ring-line" :style="box">
    <img
      v-if="src && !failed"
      :src="src"
      alt=""
      class="absolute inset-0 size-full object-cover object-top"
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      crossorigin="anonymous"
      @error="failed = true"
    />
    <span
      v-else
      class="absolute inset-0 grid place-items-center font-display font-bold"
      :style="fallback"
      aria-hidden="true"
    >
      {{ initials(name) }}
    </span>
  </span>
</template>
