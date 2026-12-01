<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TeamRef } from '@/api/types'
import { parseHex, readableOn } from '@/lib/colors'
import { teamMorph } from '@/lib/morph'
import { useSettingsStore } from '@/stores/settings'

/** `fluid`: size comes from the caller's classes (responsive); `size` then only sets the image's intrinsic size. */
const props = withDefaults(
  defineProps<{ team: TeamRef; size?: number; decorative?: boolean; fluid?: boolean; morph?: boolean }>(),
  { size: 40, decorative: true, morph: true },
)

const settings = useSettingsStore()
const failed = ref(false)

const src = computed(() =>
  settings.theme === 'dark' ? (props.team.logoDark ?? props.team.logo) : (props.team.logo ?? props.team.logoDark),
)
watch(src, () => (failed.value = false))

const badge = computed(() => {
  const background = parseHex(props.team.color) ? props.team.color! : '#5f687b'
  return { background, color: readableOn(background) }
})
const box = computed(() => (props.fluid ? {} : { width: `${props.size}px`, height: `${props.size}px` }))
const label = computed(() => (props.decorative ? undefined : `${props.team.displayName} logo`))
// Lets the logo fly between pages (lib/morph.ts).
const morphKey = computed(() => (props.morph ? teamMorph(props.team.id) : undefined))
</script>

<template>
  <img
    v-if="src && !failed"
    :src="src"
    :alt="label ?? ''"
    :width="size"
    :height="size"
    :style="box"
    :data-morph="morphKey"
    class="shrink-0 object-contain"
    loading="lazy"
    decoding="async"
    referrerpolicy="no-referrer"
      crossorigin="anonymous"
    @error="failed = true"
  />
  <span
    v-else
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
    :data-morph="morphKey"
    class="grid shrink-0 place-items-center rounded-full font-display font-extrabold tracking-tight"
    :style="{ ...box, ...badge, fontSize: `${Math.round(size * (fluid ? 0.28 : 0.36))}px` }"
  >
    {{ team.abbreviation.slice(0, 4) }}
  </span>
</template>
