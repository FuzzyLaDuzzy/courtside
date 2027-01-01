<script setup lang="ts">
import { CalendarX2, RefreshCw, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DateStrip from '@/components/games/DateStrip.vue'
import GameCard from '@/components/games/GameCard.vue'
import GameCardSkeleton from '@/components/games/GameCardSkeleton.vue'
import BestPerformances from '@/components/recap/BestPerformances.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { usePolling } from '@/composables/usePolling'
import { dayDiff, formatDay, isDay, leagueToday, shiftDay } from '@/lib/dates'
import { BADGE_AT, comebackLine } from '@/lib/flow'
import { pollInterval } from '@/lib/games'
import { pickRecord } from '@/lib/picks'
import { bestLines, biggestUpset, gameOfTheNight, lastNight } from '@/lib/recap'
import { currentSeason, fmtChance } from '@/lib/sim'
import { usePicksStore } from '@/stores/picks'
import { useScoreboardStore } from '@/stores/scoreboard'

const route = useRoute()
const router = useRouter()
const scores = useScoreboardStore()
const picks = usePicksStore()

// ------------------------------------------------------------------ the day

const today = ref(leagueToday())
void scores.load(today.value)
void scores.loadCalendar()
/** The latest night there is: known once today's scores are in (a saved copy may not know they ended), or can't be. */
const latest = ref<string | null>(null)
watch(
  () => [scores.get(today.value), scores.get(today.value).updatedAt, scores.get(today.value).status, scores.gameDays] as const,
  ([entry]) => {
    if (entry.status === 'error' || (entry.data && !entry.saved)) latest.value = lastNight(today.value, entry.data?.games ?? [], scores.gameDays)
  },
  { immediate: true },
)
const selected = computed(() => (isDay(route.query.d) ? route.query.d : latest.value))
const strip = computed({
  get: () => selected.value ?? shiftDay(today.value, -1),
  set: (day: string) => void router.replace({ query: day === latest.value ? {} : { d: day } }),
})
const isLastNight = computed(() => !selected.value || (selected.value === latest.value && dayDiff(selected.value, today.value) <= 1))

// ---------------------------------------------------------------- the data

watch(selected, (day) => day && void scores.load(day), { immediate: true })
const entry = computed(() => scores.get(strip.value))
const games = computed(() => (selected.value && entry.value.data?.games) || [])
const finished = computed(() => games.value.filter((g) => g.status.state === 'post'))
usePolling(
  () => {
    today.value = leagueToday()
    return scores.load(strip.value)
  },
  computed(() => pollInterval(games.value)),
)

const loadRecap = (fresh = false) => scores.loadRecap(strip.value, { fresh })
watch(
  () => [strip.value, entry.value.updatedAt, finished.value.length] as const,
  () => {
    if (!finished.value.length) return
    void loadRecap()
    picks.update(finished.value, null)
  },
  { immediate: true },
)
const recap = computed(() => scores.getRecap(strip.value))
const recaps = computed(() => recap.value.data?.games ?? [])

const failed = computed(() => (!entry.value.data ? entry.value : finished.value.length && !recap.value.data ? recap.value : null))
const error = computed(() => (failed.value?.status === 'error' ? failed.value.error : null))
const retry = () => (entry.value.data ? loadRecap(true) : scores.load(strip.value, { fresh: true }))

// --------------------------------------------------------------- the night

const byId = (id: string | undefined) => games.value.find((g) => g.id === id)
const best = computed(() => bestLines(recaps.value))
const top = computed(() => {
  const found = gameOfTheNight(recaps.value)
  const game = byId(found?.gameId)
  if (!found?.rating || !game) return null
  const { rating } = found
  // The card has the rating's own badge from BADGE_AT up.
  const notes = [...(rating.score! < BADGE_AT ? [`Rated ${rating.score!.toFixed(1)} out of 10`] : []), ...rating.tags]
  return { game, rating, notes: notes.join(' · '), comeback: comebackLine(game, rating) }
})
const upset = computed(() => {
  const found = biggestUpset(finished.value, recaps.value)
  const game = byId(found?.gameId)
  return found && game ? { game, line: `${game[found.side].team.abbreviation} had a ${fmtChance(found.chance)} chance at tip-off.` } : null
})
/** Only when that's known of every game. */
const noUpset = computed(() => !upset.value && finished.value.every((g) => recaps.value.some((r) => r.gameId === g.id && r.homeChance !== null)))

const record = computed(() => {
  const day = strip.value
  const { you, model } = pickRecord(Object.fromEntries(Object.entries(picks.picks).filter(([, pick]) => pick.day === day)), currentSeason(day))
  const got = ({ won, lost }: typeof you) => `got ${won} of ${won + lost}.`
  if (!(you.won + you.lost)) return null
  return `You ${got(you)}${model.won + model.lost ? ` The model ${got(model)}` : ''}`
})
</script>

<template>
  <div>
    <header class="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div>
        <p class="eyebrow text-accent">{{ selected ? formatDay(selected, { weekday: 'long', month: 'long', day: 'numeric' }) : '&nbsp;' }}</p>
        <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">{{ isLastNight ? 'Last night' : 'Recap' }}</h1>
      </div>
      <p v-if="finished.length" class="text-sm text-ink-muted">
        {{ finished.length < games.length ? `${finished.length} of ${games.length} games over` : `${games.length} ${games.length === 1 ? 'game' : 'games'}` }}
        <RouterLink :to="{ name: 'home', query: { d: strip } }" class="ml-3 font-semibold text-accent hover:underline">All results</RouterLink>
      </p>
    </header>

    <DateStrip v-model="strip" class="mt-5 max-w-3xl" :today="today" :game-days="scores.gameDays" />

    <StateMessage
      v-if="error"
      class="mt-6"
      :icon="error.kind === 'offline' ? WifiOff : TriangleAlert"
      :title="error.kind === 'offline' ? 'You\'re offline' : 'Couldn\'t load the recap'"
      :body="error.kind === 'offline' ? 'The recap will load when you reconnect.' : 'The data provider may be having trouble. Try again in a moment.'"
      tone="error"
    >
      <UiButton variant="primary" @click="retry"><RefreshCw class="size-4" /> Try again</UiButton>
    </StateMessage>
    <StateMessage
      v-else-if="selected && entry.data && !finished.length"
      class="mt-6"
      :icon="CalendarX2"
      :title="games.length ? 'Nothing to recap yet' : 'No games'"
      :body="games.length ? 'The recap starts with the first game that ends.' : 'Choose another day to see its recap.'"
    />

    <div v-else class="mt-6 grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,1fr)_25rem]" :aria-busy="!recap.data">
      <section aria-labelledby="best-heading">
        <h2 id="best-heading" class="mb-3 font-display text-2xl font-bold tracking-tight uppercase">Best performances</h2>
        <BestPerformances v-if="recap.data" :lines="best" :games="games" />
        <div v-else class="glass rounded-2xl p-4">
          <div class="skeleton h-44 sm:h-52" />
          <div v-for="n in 7" :key="n" class="flex h-14 items-center"><div class="skeleton h-9 flex-1" /></div>
        </div>
        <p class="mt-3 text-xs text-ink-muted">Ranked by game score, which weighs everything in the box score, not only the points.</p>
      </section>

      <div class="grid grid-cols-1 gap-8 sm:grid-cols-2 xl:grid-cols-1">
        <section v-if="!recap.data || top" aria-labelledby="top-heading">
          <h2 id="top-heading" class="mb-3 font-display text-2xl font-bold tracking-tight uppercase">Game of the night</h2>
          <GameCardSkeleton v-if="!top" />
          <template v-else>
            <GameCard :game="top.game" :league-day="strip" :rating="top.rating" />
            <div class="mt-2 space-y-1 px-1 text-sm text-ink-muted">
              <p v-if="top.notes">{{ top.notes }}</p>
              <p v-if="top.comeback">{{ top.comeback }}</p>
              <p v-if="upset?.game.id === top.game.id">Also the biggest upset: {{ upset.line }}</p>
            </div>
          </template>
        </section>

        <section v-if="recap.data && ((upset && upset.game.id !== top?.game.id) || noUpset)" aria-labelledby="upset-heading">
          <h2 id="upset-heading" class="mb-3 font-display text-2xl font-bold tracking-tight uppercase">Biggest upset</h2>
          <template v-if="upset">
            <GameCard :game="upset.game" :league-day="strip" />
            <p class="mt-2 px-1 text-sm text-ink-muted">{{ upset.line }}</p>
          </template>
          <p v-else class="glass rounded-2xl p-4 text-sm text-ink-muted">None: every favorite won.</p>
        </section>

        <section v-if="recap.data" aria-labelledby="picks-heading">
          <h2 id="picks-heading" class="mb-3 font-display text-2xl font-bold tracking-tight uppercase">Your picks</h2>
          <div class="glass rounded-2xl p-4 text-sm">
            <p>{{ record ?? "You didn't pick any of these games." }}</p>
            <RouterLink :to="{ name: 'picks', query: record ? { d: strip } : {} }" class="mt-2 inline-block font-semibold text-accent hover:underline">
              {{ record ? 'See them all' : 'Pick the next winners' }}
            </RouterLink>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
