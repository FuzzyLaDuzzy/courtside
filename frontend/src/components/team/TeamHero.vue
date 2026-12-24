<script setup lang="ts">
import { computed } from 'vue'
import type { TeamDetail } from '@/api/types'
import AlertBell from '@/components/ui/AlertBell.vue'
import AskLink from '@/components/ui/AskLink.vue'
import StarButton from '@/components/ui/StarButton.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { useFavoritesStore } from '@/stores/favorites'

const props = defineProps<{ detail: TeamDetail; accent: string }>()
const favorites = useFavoritesStore()

const records = computed(() =>
  [
    ['Record', props.detail.record.overall],
    ['Home', props.detail.record.home],
    ['Road', props.detail.record.road],
  ].filter(([, value]) => value) as [string, string][],
)
const facts = computed(() =>
  [props.detail.coach ? `Coach ${props.detail.coach}` : null, props.detail.venue].filter(Boolean),
)
</script>

<template>
  <section class="glass relative overflow-hidden rounded-3xl" aria-label="Team">
    <div
      class="pointer-events-none absolute inset-0"
      :style="{ background: `radial-gradient(90% 130% at 0% 0%, ${accent}4d, transparent 62%)` }"
      aria-hidden="true"
    />
    <TeamLogo
      :team="detail.team"
      :size="320"
      fluid
      :morph="false"
      class="pointer-events-none absolute -top-10 -right-12 size-64 opacity-[0.07] sm:size-80"
    />

    <div class="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:gap-8 sm:p-8">
      <TeamLogo :team="detail.team" :size="112" fluid decorative data-morph-hero class="size-20 sm:size-28" />
      <div class="min-w-0">
        <p class="eyebrow text-ink-muted">{{ detail.team.location }}</p>
        <h1 class="font-display text-5xl leading-[0.9] font-extrabold tracking-tight uppercase sm:text-6xl">
          {{ detail.team.name }}
        </h1>
        <p v-if="detail.standing" class="mt-2 text-sm font-medium text-ink-muted">{{ detail.standing }}</p>
        <div class="mt-4 flex flex-wrap gap-2">
          <StarButton
            :active="favorites.isTeam(detail.team.id)"
            :label="detail.team.displayName"
            @toggle="favorites.toggleTeam(detail.team)"
          />
          <AlertBell :topic="`team-${detail.team.id}`" :label="detail.team.displayName" />
          <AskLink :query="{ team: detail.team.id }" :label="detail.team.displayName" />
        </div>
      </div>

      <dl v-if="records.length" class="flex gap-6 sm:ml-auto sm:gap-8">
        <div v-for="([label, value], i) in records" :key="label">
          <dt class="eyebrow text-[10px] text-ink-dim">{{ label }}</dt>
          <dd class="font-display leading-none font-extrabold" :class="i === 0 ? 'text-5xl' : 'mt-2 text-2xl text-ink-muted'">
            {{ value }}
          </dd>
        </div>
      </dl>
    </div>

    <p v-if="facts.length" class="relative border-t border-line px-5 py-3 text-xs text-ink-muted sm:px-8">
      {{ facts.join(' · ') }}
    </p>
  </section>
</template>
