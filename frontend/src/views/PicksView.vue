<script setup lang="ts">
import { CalendarX2, RefreshCw, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DateStrip from '@/components/games/DateStrip.vue'
import PickCard from '@/components/picks/PickCard.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { usePolling } from '@/composables/usePolling'
import { formatDay, isDay, leagueToday, relativeDay } from '@/lib/dates'
import { pollInterval, sortGames } from '@/lib/games'
import { canPick, openDays, pickRecord } from '@/lib/picks'
import { currentSeason, seasonLabel } from '@/lib/sim'
import { useFavoritesStore } from '@/stores/favorites'
import { usePicksStore } from '@/stores/picks'
import { useScoreboardStore } from '@/stores/scoreboard'
import { useSimStore } from '@/stores/sim'

const route = useRoute()
const router = useRouter()
const scores = useScoreboardStore()
const favorites = useFavoritesStore()
const store = usePicksStore()
const sim = useSimStore()

const today = ref(leagueToday())
const selected = computed({
  get: () => (isDay(route.query.d) ? route.query.d : today.value),
  set: (day: string) => void router.replace({ query: day === today.value ? {} : { d: day } }),
})
watch(selected, (day) => void scores.load(day), { immediate: true })
void scores.loadCalendar()
void sim.loadSeason()

const entry = computed(() => scores.get(selected.value))
const games = computed(() => sortGames(entry.value.data?.games ?? [], favorites.followedTeams))
usePolling(() => {
  today.value = leagueToday()
  return scores.load(selected.value)
}, computed(() => pollInterval(entry.value.data?.games ?? [])))

// Results that came in since the last visit.
const waiting = openDays(store.picks, today.value)
for (const day of waiting) if (day !== selected.value) void scores.load(day)
watch(
  () => [sim.season.data, ...new Set([selected.value, ...waiting])].map((day) => (typeof day === 'string' ? scores.get(day).data : day)),
  () => {
    for (const day of new Set([selected.value, ...waiting])) store.update(scores.get(day).data?.games ?? [], sim.season.data)
  },
  { immediate: true },
)

// Picks close at tip-off, whether or not the scores have been refreshed by then.
const now = ref(Date.now())
const clock = setInterval(() => (now.value = Date.now()), 10_000)
onBeforeUnmount(() => clearInterval(clock))

const season = currentSeason(today.value)
const record = computed(() => pickRecord(store.picks, season))
const sides = computed(() =>
  (['you', 'model'] as const).map((who) => {
    const { won, lost } = record.value[who]
    return { label: who === 'you' ? 'You' : 'The model', won, lost, share: won + lost ? `${Math.round((100 * won) / (won + lost))}% right` : 'No results yet' }
  }),
)

const heading = computed(() => relativeDay(selected.value, today.value) ?? formatDay(selected.value, { weekday: 'long' }))
const picked = computed(() => games.value.filter((g) => store.picks[g.id]).length)
const errorCopy = computed(() =>
  entry.value.error?.kind === 'offline'
    ? { icon: WifiOff, title: "You're offline", body: 'The games will load when you reconnect.' }
    : { icon: TriangleAlert, title: "Couldn't load the games", body: 'The data provider may be having trouble. Try again in a moment.' },
)
</script>

<template>
  <div>
    <header>
      <p class="eyebrow text-accent">You against the model</p>
      <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">Picks</h1>
    </header>

    <section class="glass mt-5 grid max-w-3xl grid-cols-2 divide-x divide-line rounded-2xl py-4" :aria-label="`Record, ${seasonLabel(season)}`" data-testid="pick-record">
      <div v-for="side in sides" :key="side.label" class="px-4 sm:px-5">
        <p class="text-sm font-semibold text-ink-muted">{{ side.label }}</p>
        <p class="mt-1 font-display text-4xl leading-none font-extrabold tabular">{{ side.won }}–{{ side.lost }}</p>
        <p class="mt-1.5 text-xs text-ink-muted">{{ side.share }}</p>
      </div>
    </section>

    <DateStrip v-model="selected" class="mt-5 max-w-3xl" :today="today" :game-days="scores.gameDays" />

    <section class="mt-6" aria-labelledby="picks-day">
      <div class="mb-3 flex items-baseline justify-between">
        <h2 id="picks-day" class="font-display text-2xl font-bold tracking-tight uppercase">{{ heading }}</h2>
        <span v-if="games.length" class="text-sm text-ink-muted">{{ picked }} of {{ games.length }} picked</span>
      </div>

      <div v-if="!entry.data && entry.status !== 'error'" class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading games">
        <div v-for="n in 6" :key="n" class="glass h-40 rounded-2xl p-3.5"><div class="skeleton h-full" /></div>
      </div>
      <StateMessage v-else-if="!entry.data" :icon="errorCopy.icon" :title="errorCopy.title" :body="errorCopy.body" tone="error">
        <UiButton variant="primary" @click="scores.load(selected, { fresh: true })"><RefreshCw class="size-4" /> Try again</UiButton>
      </StateMessage>
      <StateMessage v-else-if="!games.length" :icon="CalendarX2" title="No games" body="Choose another day to pick its winners." />
      <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <PickCard
          v-for="game in games"
          :key="game.id"
          :game="game"
          :league-day="selected"
          :pick="store.picks[game.id]"
          :open="canPick(game, now)"
          @pick="store.choose(game, selected, $event, sim.season.data)"
        />
      </div>
    </section>

    <p class="mt-5 max-w-3xl text-xs text-ink-muted">
      The model shows its pick once you've made yours. It's the one behind the playoff odds: it goes by results and home court, and doesn't know who's injured. Your picks
      are saved on this device.
    </p>
  </div>
</template>
