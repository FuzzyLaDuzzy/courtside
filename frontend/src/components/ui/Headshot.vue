<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { initials, parseHex } from '@/lib/colors'
import { playerMorph } from '@/lib/morph'

/**
 * Player headshot as the provider's transparent cut-out, with no frame. The box has
 * the image's own shape (160x116), so there is no empty space above or below it.
 * `size` is the height in pixels.
 */
const ASPECT = 160 / 116

const props = withDefaults(defineProps<{ src: string | null; name: string; size?: number; color?: string | null }>(), {
  size: 32,
  color: null,
})

const failed = ref(false)
watch(
  () => props.src,
  () => (failed.value = false),
)

// Lets the photo fly between pages (lib/morph.ts).
const morphKey = computed(() => playerMorph(props.src))
const box = computed(() => ({ width: `${Math.round(props.size * ASPECT)}px`, height: `${props.size}px` }))
// No photo: a light team-coloured tint with initials, never a heavy solid block.
const fallback = computed(() => {
  const tint = parseHex(props.color) ? props.color! : 'var(--c-accent)'
  return {
    background: `color-mix(in srgb, ${tint} 20%, transparent)`,
    border: `1px solid color-mix(in srgb, ${tint} 35%, transparent)`,
    color: 'var(--c-ink)',
    fontSize: `${Math.round(props.size * 0.34)}px`,
  }
})
</script>

<template>
  <span class="relative block shrink-0" :style="box" :data-morph="morphKey">
    <img
      v-if="src && !failed"
      :src="src"
      alt=""
      class="size-full object-contain object-bottom"
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      crossorigin="anonymous"
      @error="failed = true"
    />
    <span
      v-else
      class="grid size-full place-items-center rounded-lg font-display font-bold"
      :style="fallback"
      aria-hidden="true"
    >
      {{ initials(name) }}
    </span>
  </span>
</template>
