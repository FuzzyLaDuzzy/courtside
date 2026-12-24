<script setup lang="ts">
import { computed } from 'vue'
import type { GameSummary } from '@/api/types'
import AlertBell from '@/components/ui/AlertBell.vue'
import ScoreNumber from '@/components/ui/ScoreNumber.vue'
import StatusPill from '@/components/ui/StatusPill.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { dateFormatter, formatTipoff, localTimeZone } from '@/lib/dates'
import { gameStatusView } from '@/lib/gameStatus'

const props = defineProps<{
  game: GameSummary
  leagueDay: string
  accents: { away: string; home: string }
  attendance?: number | null
}>()

const status = computed(() => {
  const view = gameStatusView(props.game, props.leagueDay)
  // The tip-off time is already the hero's centrepiece before the game.
  return view.tone === 'upcoming' ? { ...view, label: 'Upcoming' } : view
})
const started = computed(() => props.game.status.state === 'in' || props.game.status.state === 'post')
const sides = computed(() => [props.game.away, props.game.home] as const)

const wash = computed(
  () =>
    `radial-gradient(90% 140% at 0% 0%, ${props.accents.away}38, transparent 60%),` +
    `radial-gradient(90% 140% at 100% 0%, ${props.accents.home}38, transparent 60%)`,
)

const when = computed(() => {
  if (!props.game.date) return null
  const date = new Date(props.game.date)
  return dateFormatter(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: localTimeZone(),
  }).format(date)
})
const tipoff = computed(() => (props.game.date ? formatTipoff(props.game.date, props.leagueDay) : 'TBD'))
const facts = computed(() =>
  [
    when.value,
    props.game.venue,
    props.attendance ? `${props.attendance.toLocaleString()} fans` : null,
    props.game.broadcast,
    props.game.note,
  ].filter(Boolean),
)
</script>

<template>
  <section
    class="glass relative overflow-hidden rounded-3xl"
    aria-label="Scoreboard"
    :data-morph="`game:${game.id}`"
    data-morph-hero
  >
    <div class="pointer-events-none absolute inset-0" :style="{ background: wash }" aria-hidden="true" />
    <div class="relative px-3 pt-5 pb-5 sm:px-8 sm:pt-7 sm:pb-6">
      <div class="flex justify-center">
        <StatusPill :status="status" size="lg" />
      </div>
      <div v-if="game.status.state === 'pre' || game.status.state === 'in'" class="absolute top-3 right-3 sm:top-5 sm:right-5">
        <AlertBell
          :topic="`game-${game.id}`"
          :label="`${game.away.team.abbreviation} @ ${game.home.team.abbreviation}`"
          :teams="[game.away.team, game.home.team]"
        />
      </div>

      <div class="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-6">
        <template v-for="(side, index) in sides" :key="side.homeAway">
          <RouterLink
            :to="{ name: 'team', params: { id: side.team.id } }"
            class="group flex min-w-0 flex-col items-center gap-1.5 text-center"
            :class="index === 0 ? 'col-start-1' : 'col-start-3'"
          >
            <TeamLogo :team="side.team" :size="96" fluid class="size-14 transition group-hover:scale-105 sm:size-24" />
            <span class="font-display text-2xl leading-none font-extrabold tracking-tight uppercase sm:text-3xl">
              {{ side.team.abbreviation }}
            </span>
            <span class="hidden truncate text-sm text-ink-muted sm:block">{{ side.team.displayName }}</span>
            <span v-if="side.record" class="text-xs text-ink-dim tabular">{{ side.record }}</span>
          </RouterLink>

          <div v-if="index === 0" class="col-start-2 row-start-1 flex items-center justify-center">
            <div
              v-if="started"
              class="flex items-center gap-2 font-display leading-none font-extrabold sm:gap-5"
              data-testid="hero-score"
            >
              <span
                class="text-5xl sm:text-7xl lg:text-8xl"
                :class="game.away.winner === false ? 'text-ink-dim' : 'text-ink'"
              >
                <ScoreNumber :value="game.away.score ?? 0" />
              </span>
              <span class="text-2xl text-ink-dim sm:text-4xl" aria-hidden="true">–</span>
              <span
                class="text-5xl sm:text-7xl lg:text-8xl"
                :class="game.home.winner === false ? 'text-ink-dim' : 'text-ink'"
              >
                <ScoreNumber :value="game.home.score ?? 0" />
              </span>
            </div>
            <div v-else class="text-center">
              <div class="font-display text-3xl leading-none font-extrabold sm:text-5xl">{{ tipoff }}</div>
              <div class="mt-1 text-xs text-ink-muted">Tip-off, your time</div>
            </div>
          </div>
        </template>
      </div>

      <p class="mt-5 flex flex-wrap justify-center gap-x-2 text-center text-xs text-ink-muted">
        <template v-for="(fact, i) in facts" :key="i">
          <span v-if="i" aria-hidden="true">·</span>
          <span>{{ fact }}</span>
        </template>
      </p>
    </div>
  </section>
</template>
