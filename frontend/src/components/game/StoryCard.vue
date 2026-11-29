<script setup lang="ts">
import { ArrowRight, RefreshCw, Sparkles } from '@lucide/vue'
import { computed, watch } from 'vue'
import type { GameSummary } from '@/api/types'
import { usePolling } from '@/composables/usePolling'
import { useAiStore } from '@/stores/ai'

/** AI-written recap (final), take (live) or preview (before tip-off), from the game's own data. */
const props = defineProps<{ game: GameSummary }>()
const ai = useAiStore()

const supported = computed(() => !['postponed', 'canceled'].includes(props.game.status.state))
const entry = computed(() => ai.story(props.game.id))
const story = computed(() => entry.value.data)

watch(
  [() => ai.enabled, () => props.game.id, () => props.game.status.state],
  ([on]) => {
    if (on && supported.value) void ai.loadStory(props.game.id)
  },
  { immediate: true },
)
// A live take goes stale quickly: refresh it every 3 minutes while the game is on.
usePolling(
  () => ai.loadStory(props.game.id, { fresh: true }),
  computed(() => (ai.enabled && props.game.status.state === 'in' ? 180_000 : null)),
)

const title = computed(
  () =>
    ({ recap: 'AI recap', live: 'AI take: so far', preview: 'AI preview' })[
      story.value?.kind ?? (props.game.status.state === 'post' ? 'recap' : props.game.status.state === 'in' ? 'live' : 'preview')
    ],
)
const errorText = computed(() => {
  const error = entry.value.error
  if (!error) return ''
  if (error.kind === 'unavailable') return 'AI is not set up on this server.'
  return "Couldn't write this right now. The AI service may be busy."
})
</script>

<template>
  <section
    v-if="ai.enabled && supported"
    class="glass relative overflow-hidden rounded-2xl p-4 sm:p-5"
    :aria-label="title"
    data-testid="story-card"
  >
    <div
      class="pointer-events-none absolute inset-0"
      style="background: radial-gradient(80% 120% at 0% 0%, color-mix(in srgb, var(--c-accent) 14%, transparent), transparent 60%)"
      aria-hidden="true"
    />
    <div class="relative">
      <header class="flex items-center justify-between gap-3">
        <h2 class="flex items-center gap-2 font-display text-xl font-bold tracking-tight uppercase">
          <Sparkles class="size-5 text-accent" aria-hidden="true" /> {{ title }}
        </h2>
        <button
          v-if="story && game.status.state === 'in'"
          type="button"
          class="grid size-8 place-items-center rounded-full text-ink-muted transition hover:bg-surface-2 hover:text-ink"
          aria-label="Refresh"
          :disabled="entry.status === 'loading'"
          @click="ai.loadStory(game.id, { fresh: true })"
        >
          <RefreshCw class="size-4" :class="entry.status === 'loading' ? 'animate-spin' : ''" />
        </button>
      </header>

      <div v-if="!story && entry.status !== 'error'" class="mt-3 space-y-2" aria-busy="true" aria-label="Writing">
        <div class="skeleton h-3.5 w-full" />
        <div class="skeleton h-3.5 w-11/12" />
        <div class="skeleton h-3.5 w-3/4" />
      </div>
      <p v-else-if="story" class="mt-3 max-w-3xl leading-relaxed text-ink" data-testid="story-text">{{ story.text }}</p>
      <p v-else class="mt-3 text-sm text-ink-muted">
        {{ errorText }}
        <button type="button" class="ml-1 font-semibold text-accent" @click="ai.loadStory(game.id, { fresh: true })">
          Try again
        </button>
      </p>

      <footer class="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-ink-dim">
        <span>Written by AI{{ story ? ` (${story.model})` : '' }} from the game data. It can make mistakes.</span>
        <RouterLink
          :to="{ name: 'ask', query: { game: game.id } }"
          class="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
        >
          Ask about this game <ArrowRight class="size-3.5" />
        </RouterLink>
      </footer>
    </div>
  </section>
</template>
