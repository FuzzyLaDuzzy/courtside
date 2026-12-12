<script setup lang="ts">
import { CalendarClock, RefreshCw, SearchX, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import type { TeamBox } from '@/api/types'
import BoxScoreTable from '@/components/game/BoxScoreTable.vue'
import GameHero from '@/components/game/GameHero.vue'
import GameSkeleton from '@/components/game/GameSkeleton.vue'
import InjuryReport from '@/components/game/InjuryReport.vue'
import LineScore from '@/components/game/LineScore.vue'
import PlayByPlay from '@/components/game/PlayByPlay.vue'
import SeasonLeaders from '@/components/game/SeasonLeaders.vue'
import SeriesList from '@/components/game/SeriesList.vue'
import ShotChart from '@/components/game/ShotChart.vue'
import StoryCard from '@/components/game/StoryCard.vue'
import WinProbabilityCard from '@/components/game/WinProbabilityCard.vue'
import TeamComparison from '@/components/game/TeamComparison.vue'
import TopPerformers from '@/components/game/TopPerformers.vue'
import BackButton from '@/components/ui/BackButton.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { usePolling } from '@/composables/usePolling'
import { usePullToRefresh } from '@/composables/usePullToRefresh'
import { matchupAccents } from '@/lib/colors'
import { dayDiff, dayInZone, LEAGUE_TZ, leagueToday } from '@/lib/dates'
import { pollInterval } from '@/lib/games'
import { gameComparison, seasonComparison } from '@/lib/stats'
import { useGameStore } from '@/stores/details'
import { useSettingsStore } from '@/stores/settings'

const route = useRoute()
const store = useGameStore()
const settings = useSettingsStore()

const id = computed(() => String(route.params.id))
watch(id, (value) => void store.load(value), { immediate: true })

const entry = computed(() => store.get(id.value))
const detail = computed(() => entry.value.data)
const game = computed(() => detail.value?.game ?? null)

const leagueDay = computed(() =>
  game.value?.date ? dayInZone(new Date(game.value.date), LEAGUE_TZ) : leagueToday(),
)
const accents = computed(() =>
  game.value
    ? matchupAccents(game.value.away.team, game.value.home.team, settings.theme)
    : { away: '#9aa3b5', home: '#9aa3b5' },
)

const isPre = computed(() => !game.value || ['pre', 'postponed', 'canceled'].includes(game.value.status.state))
/** ESPN's injury report is today's: it speaks for a game today or tomorrow, not one weeks away or already played. */
const injuriesApply = computed(
  () => game.value?.status.state === 'pre' && dayDiff(leagueToday(), leagueDay.value) <= 1,
)

/** Away and home box scores paired with their team. */
const sides = computed(() => {
  if (!game.value || !detail.value) return []
  const byId = new Map(detail.value.teams.map((box) => [box.teamId, box]))
  return (['away', 'home'] as const).map((side) => {
    const team = game.value![side].team
    const empty: TeamBox = { teamId: team.id, players: [], totals: null, stats: null, season: null }
    return {
      side,
      team,
      accent: accents.value[side],
      box: byId.get(team.id) ?? empty,
      leaders: detail.value!.leaders.find((l) => l.teamId === team.id),
    }
  })
})

const comparison = computed(() => {
  const [away, home] = sides.value
  if (!away || !home) return null
  if (away.box.stats && home.box.stats) return { title: 'Team stats', rows: gameComparison(away.box.stats, home.box.stats) }
  if (away.box.season && home.box.season)
    return { title: 'Season averages', rows: seasonComparison(away.box.season, home.box.season) }
  return null
})
const hasBoxScore = computed(() => sides.value.some((s) => s.box.players.length > 0))

// Box score: one team at a time on narrow screens, both stacked on wide ones.
const wide = useMediaQuery('(min-width: 1280px)')
const boxSide = ref<'away' | 'home'>('away')
const boxOptions = computed(() => sides.value.map((s) => ({ value: s.side, label: s.team.abbreviation })))

// ------------------------------------------------------------- refreshing

const refresh = () => store.load(id.value, { fresh: true })
usePolling(
  () => store.load(id.value),
  computed(() => (game.value ? pollInterval([game.value]) : null)),
)
const pull = usePullToRefresh(refresh)

watchEffect(() => {
  if (!game.value) return
  const { away, home, status } = game.value
  const score = status.state === 'pre' ? '' : ` ${away.score ?? 0}-${home.score ?? 0}`
  document.title = `${away.team.abbreviation} @ ${home.team.abbreviation}${score} · Courtside`
})

const errorCopy = computed(() => {
  const kind = entry.value.error?.kind
  if (kind === 'not_found') return { icon: SearchX, title: 'Game not found', body: "We couldn't find that game." }
  if (kind === 'offline') return { icon: WifiOff, title: "You're offline", body: 'This game will load when you reconnect.' }
  return { icon: TriangleAlert, title: "Couldn't load this game", body: 'The data provider may be having trouble.' }
})
</script>

<template>
  <div>
    <div
      class="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+3.5rem)] z-20 flex justify-center lg:hidden"
      :style="{ transform: `translateY(${pull.distance.value - 44}px)`, opacity: pull.progress.value }"
      aria-hidden="true"
    >
      <span class="glass grid size-10 place-items-center rounded-full text-accent">
        <RefreshCw class="size-5" :class="pull.refreshing.value ? 'animate-spin' : ''" />
      </span>
    </div>

    <div class="mb-4 hidden lg:block"><BackButton /></div>

    <GameSkeleton v-if="!detail && entry.status !== 'error'" :morph="`game:${id}`" />

    <StateMessage
      v-else-if="!detail"
      :icon="errorCopy.icon"
      :title="errorCopy.title"
      :body="errorCopy.body"
      tone="error"
    >
      <UiButton v-if="entry.error?.kind !== 'not_found'" variant="primary" @click="refresh">
        <RefreshCw class="size-4" /> Try again
      </UiButton>
      <RouterLink to="/" class="rounded-full border border-line px-4 py-2 text-sm font-semibold">Scores</RouterLink>
    </StateMessage>

    <template v-else-if="game">
      <GameHero :game="game" :league-day="leagueDay" :accents="accents" :attendance="detail.attendance" />
      <StoryCard :game="game" class="mt-6" />
      <WinProbabilityCard
        v-if="game.status.state !== 'postponed' && game.status.state !== 'canceled'"
        class="mt-6"
        :game="game"
        :win-probability="detail.winProbability"
        :accents="accents"
        :rating="detail.rating"
        :runs="detail.runs"
      />

      <!-- before tip-off: season comparison and leaders -->
      <div v-if="isPre" class="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard v-if="comparison" :title="comparison.title">
          <TeamComparison :rows="comparison.rows" :away="game.away.team" :home="game.home.team" :accents="accents" />
        </SectionCard>
        <SectionCard title="Season leaders">
          <SeasonLeaders :teams="sides.map((s) => ({ team: s.team, leaders: s.leaders, accent: s.accent }))" />
        </SectionCard>
        <SectionCard v-if="injuriesApply && detail.injuries?.length" title="Injuries" data-testid="injuries">
          <InjuryReport :injuries="detail.injuries" :sides="sides" />
        </SectionCard>
        <SectionCard v-if="detail.series?.length" title="Season series" data-testid="season-series">
          <SeriesList :series="detail.series" :game-id="game.id" :away="game.away.team" :home="game.home.team" />
        </SectionCard>
        <StateMessage
          class="lg:col-span-2"
          :icon="CalendarClock"
          :title="game.status.state === 'pre' ? 'Box score at tip-off' : 'No box score'"
          :body="
            game.status.state === 'pre'
              ? 'Player stats appear here once the game starts, updating every 30 seconds.'
              : `This game was ${game.status.state}.`
          "
        />
      </div>

      <!-- live or final -->
      <div v-else class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
        <div class="space-y-6">
          <SectionCard title="Score by quarter">
            <LineScore :game="game" />
          </SectionCard>
          <SectionCard title="Top performers">
            <TopPerformers :boxes="sides.map((s) => ({ team: s.team, box: s.box, accent: s.accent }))" />
          </SectionCard>
          <SectionCard v-if="comparison" :title="comparison.title">
            <TeamComparison :rows="comparison.rows" :away="game.away.team" :home="game.home.team" :accents="accents" />
          </SectionCard>
          <SectionCard v-if="detail.series?.length" title="Season series" data-testid="season-series">
            <SeriesList :series="detail.series" :game-id="game.id" :away="game.away.team" :home="game.home.team" />
          </SectionCard>
        </div>

        <SectionCard title="Box score" solid>
          <template v-if="!wide && hasBoxScore" #aside>
            <SegmentedControl v-model="boxSide" :options="boxOptions" label="Team" />
          </template>
          <div v-if="hasBoxScore" class="space-y-8">
            <template v-for="s in sides" :key="s.side">
              <BoxScoreTable v-if="wide || boxSide === s.side" :box="s.box" :team="s.team" :show-heading="wide" />
            </template>
          </div>
          <p v-else class="text-sm text-ink-muted">Player stats aren't available for this game yet.</p>
        </SectionCard>
      </div>

      <SectionCard v-if="!isPre && detail.shots?.length" title="Shot chart" class="mt-6" data-testid="shot-chart">
        <ShotChart :shots="detail.shots" :sides="sides" />
      </SectionCard>

      <SectionCard v-if="!isPre && detail.plays?.length" title="Play-by-play" class="mt-6" data-testid="play-by-play">
        <PlayByPlay :plays="detail.plays" :sides="sides" />
      </SectionCard>
    </template>
  </div>
</template>
