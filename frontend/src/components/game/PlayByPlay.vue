<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Play, TeamRef } from '@/api/types'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { latestPeriod, playsToShow } from '@/lib/plays'
import { periodLabel, periodOptions } from '@/lib/shots'

/** Every play of the game in words, newest first, one quarter at a time. */
const props = defineProps<{ plays: Play[]; sides: { side: 'away' | 'home'; team: TeamRef; accent: string }[] }>()

const periods = computed(() => periodOptions(props.plays.map((p) => p.period)))
// Follows the quarter being played until the user picks one.
const picked = ref<string | null>(null)
const period = computed({
  get: () => picked.value ?? String(latestPeriod(props.plays)),
  set: (value: string) => (picked.value = value),
})
const periodNumber = computed(() => (period.value === 'all' ? null : Number(period.value)))

const shown = ref<'all' | 'scoring'>('all')
const shownOptions = [
  { value: 'all' as const, label: 'All plays' },
  { value: 'scoring' as const, label: 'Scoring' },
]

const teams = computed(() => new Map(props.sides.map((s) => [s.team.id, s])))
const rows = computed(() =>
  playsToShow(props.plays, periodNumber.value, shown.value === 'scoring').map((play) => ({
    play,
    team: play.teamId ? teams.value.get(play.teamId) : undefined,
  })),
)
const emptyCopy = computed(() => {
  const where = periodNumber.value === null ? 'this game' : periodLabel(periodNumber.value)
  return shown.value === 'scoring' ? `No scoring plays in ${where}.` : `No plays in ${where}.`
})
</script>

<template>
  <div>
    <div class="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
      <SegmentedControl v-model="period" :options="periods" label="Play-by-play quarter" />
      <SegmentedControl v-model="shown" :options="shownOptions" label="Plays shown" />
    </div>
    <ol v-if="rows.length" class="divide-y divide-line" aria-label="Plays, newest first">
      <li
        v-for="{ play, team } in rows"
        :key="play.id"
        class="flex items-baseline gap-3 py-2 text-sm"
        :class="play.scoring ? 'font-semibold text-ink' : 'text-ink-muted'"
        data-testid="play"
      >
        <!-- clock over team on phones, side by side when there's room -->
        <span class="flex w-12 shrink-0 flex-col gap-0.5 text-xs sm:w-auto sm:flex-row sm:gap-3">
          <span class="tabular sm:w-10">{{ play.clock }}</span>
          <span class="flex items-center gap-1.5 font-semibold text-ink sm:w-12">
            <template v-if="team">
              <span class="h-3.5 w-1 rounded-full" :style="{ backgroundColor: team.accent }" aria-hidden="true" />
              {{ team.team.abbreviation }}
            </template>
          </span>
        </span>
        <span class="min-w-0 flex-1">{{ play.text }}</span>
        <span v-if="play.scoring" class="shrink-0 tabular" data-testid="play-score">
          {{ play.awayScore }}–{{ play.homeScore }}
        </span>
      </li>
    </ol>
    <p v-else class="text-sm text-ink-muted">{{ emptyCopy }}</p>
  </div>
</template>
