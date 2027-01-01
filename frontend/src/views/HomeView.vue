<script setup lang="ts">
import { ArrowDown, CalendarX2, Medal, RefreshCw, TriangleAlert, UserRoundSearch, WifiOff } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DateStrip from '@/components/games/DateStrip.vue'
import GameCard from '@/components/games/GameCard.vue'
import GameCardSkeleton from '@/components/games/GameCardSkeleton.vue'
import LatestNews from '@/components/news/LatestNews.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { useOnReturn } from '@/composables/useOnReturn'
import { usePolling } from '@/composables/usePolling'
import { usePullToRefresh } from '@/composables/usePullToRefresh'
import { formatDay, isDay, leagueToday, localTimeZone, relativeDay, shiftDay } from '@/lib/dates'
import { involvesTeam, isLive, pollInterval, sortGames } from '@/lib/games'
import { useFavoritesStore } from '@/stores/favorites'
import { useLeagueStore } from '@/stores/league'
import { useScoreboardStore } from '@/stores/scoreboard'

const route = useRoute()
const router = useRouter()
const store = useScoreboardStore()
const favorites = useFavoritesStore()
const league = useLeagueStore()

// ------------------------------------------------------------------ the day

const today = ref(leagueToday())
const refreshToday = () => (today.value = leagueToday())

const selected = computed({
  get: () => (isDay(route.query.d) ? route.query.d : today.value),
  set: (day: string) => void router.replace({ query: day === today.value ? {} : { d: day } }),
})
const isToday = computed(() => selected.value === today.value)
const yesterday = computed(() => shiftDay(today.value, -1))

const heading = computed(() => formatDay(selected.value, { weekday: 'long', month: 'long', day: 'numeric' }))
const eyebrow = computed(() => relativeDay(selected.value, today.value) ?? formatDay(selected.value, { year: 'numeric' }))
const zoneName = localTimeZone().split('/').pop()?.replaceAll('_', ' ') ?? 'local'

// ---------------------------------------------------------------- the data

watch(
  [selected, isToday],
  () => {
    void store.load(selected.value)
    if (isToday.value) void store.load(yesterday.value)
  },
  { immediate: true },
)
onMounted(() => void store.loadCalendar())
// Kept built between visits: shown again, catch up with the day and its scores.
useOnReturn(() => {
  refreshToday()
  if (isToday.value) void league.loadNews()
  return store.load(selected.value)
})

// Fetch (and so save on the device) tomorrow's schedule too: the first visit tomorrow then shows
// its games at once, even while a sleeping server wakes up.
let tomorrowTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => isToday.value && store.get(today.value).status === 'ready',
  (ready) => {
    const tomorrow = shiftDay(today.value, 1)
    if (ready && store.get(tomorrow).status === 'idle') tomorrowTimer = setTimeout(() => void store.load(tomorrow), 3_000)
  },
  { immediate: true },
)
onBeforeUnmount(() => clearTimeout(tomorrowTimer))

const main = computed(() => store.get(selected.value))
const games = computed(() => sortGames(main.value.data?.games ?? [], favorites.followedTeams))
const liveCount = computed(() => games.value.filter(isLive).length)
const showSkeleton = computed(() => !main.value.data && main.value.status !== 'error')

const prior = computed(() => (isToday.value ? store.get(yesterday.value) : null))

// How exciting each game is (badges on the cards): loaded once a day's scores are in, and again
// whenever they change (live games).
const ratingsFor = (day: string) => new Map((store.getRatings(day).data?.games ?? []).map((r) => [r.gameId, r]))
const mainRatings = computed(() => ratingsFor(selected.value))
const priorRatings = computed(() => (isToday.value ? ratingsFor(yesterday.value) : new Map()))
const anyStarted = (day: { data: { games: { status: { state: string } }[] } | null } | null | undefined) =>
  day?.data?.games.some((g) => g.status.state === 'in' || g.status.state === 'post') ?? false
watch(
  () => [selected.value, main.value.updatedAt] as const,
  ([day]) => {
    if (anyStarted(main.value)) void store.loadRatings(day)
  },
  { immediate: true },
)
watch(
  () => [yesterday.value, prior.value?.updatedAt] as const,
  ([day]) => {
    if (isToday.value && anyStarted(prior.value)) void store.loadRatings(day)
  },
  { immediate: true },
)
const priorGames = computed(() => sortGames(prior.value?.data?.games ?? [], favorites.followedTeams))
const isFavorite = (game: Parameters<typeof involvesTeam>[0]) => involvesTeam(game, favorites.followedTeams)
const showPrior = computed(
  () => isToday.value && (priorGames.value.length > 0 || (!prior.value?.data && prior.value?.status !== 'error')),
)

// Under today's games, once the scores (or their absence) are settled: the news never slows them down.
watch(
  () => isToday.value && ['ready', 'error'].includes(main.value.status),
  (settled) => {
    if (settled && league.news.status === 'idle') void league.loadNews()
  },
  { immediate: true },
)
const showNews = computed(() => isToday.value && (league.news.data ? league.news.data.length > 0 : league.news.status !== 'error'))

const neighbours = computed(() => {
  const days = store.gameDays ? [...store.gameDays] : []
  return {
    previous: days.filter((d) => d < selected.value).at(-1) ?? null,
    next: days.find((d) => d > selected.value) ?? null,
  }
})

// --------------------------------------------------------------- refreshing

const refresh = () => {
  if (isToday.value) void league.loadNews({ fresh: true })
  return store.load(selected.value, { fresh: true })
}

const interval = computed(() => pollInterval(main.value.data?.games ?? []))
usePolling(() => {
  refreshToday()
  return store.load(selected.value)
}, interval)

const pull = usePullToRefresh(refresh)

const now = ref(Date.now())
const clock = setInterval(() => (now.value = Date.now()), 15_000)
onBeforeUnmount(() => clearInterval(clock))
const updatedAgo = computed(() => {
  const at = main.value.updatedAt
  if (!at) return null
  const seconds = Math.max(0, Math.round((now.value - at) / 1000))
  if (seconds < 45) return 'just now'
  const minutes = Math.round(seconds / 60)
  return minutes < 60 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`
})

const errorCopy = computed(() => {
  const kind = main.value.error?.kind
  if (kind === 'offline') return { icon: WifiOff, title: "You're offline", body: 'Scores will load when you reconnect.' }
  if (kind === 'timeout') return { icon: TriangleAlert, title: 'Taking too long', body: 'The scores service is slow right now.' }
  return { icon: TriangleAlert, title: "Couldn't load scores", body: 'The data provider may be having trouble. Try again in a moment.' }
})
</script>

<template>
  <div>
    <!-- pull-to-refresh indicator (touch only) -->
    <div
      class="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+3.5rem)] z-20 flex justify-center lg:hidden"
      :style="{ transform: `translateY(${pull.distance.value - 44}px)`, opacity: pull.progress.value }"
      aria-hidden="true"
    >
      <span class="glass grid size-10 place-items-center rounded-full text-accent">
        <RefreshCw v-if="pull.refreshing.value" class="size-5 animate-spin" />
        <ArrowDown
          v-else
          class="size-5 transition-transform"
          :style="{ transform: `rotate(${pull.progress.value >= 1 ? 180 : 0}deg)` }"
        />
      </span>
    </div>

    <header class="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div>
        <p class="eyebrow text-accent">{{ eyebrow }}</p>
        <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">
          {{ heading }}
        </h1>
      </div>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-ink-dim">
        <span v-if="liveCount" class="inline-flex items-center gap-1.5 font-semibold text-live">
          <span class="size-1.5 rounded-full bg-live" /> {{ liveCount }} live
        </span>
        <!-- On a computer these are in the sidebar. -->
        <RouterLink
          :to="{ name: 'last-night' }"
          class="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-3 py-1.5 text-sm font-semibold text-accent transition hover:bg-accent/25 lg:hidden"
        >
          <Medal class="size-4" aria-hidden="true" /> Last night
        </RouterLink>
        <RouterLink
          :to="{ name: 'guess' }"
          class="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-3 py-1.5 text-sm font-semibold text-accent transition hover:bg-accent/25 lg:hidden"
        >
          <UserRoundSearch class="size-4" aria-hidden="true" /> Guess the player
        </RouterLink>
        <span>Times in {{ zoneName }} time</span>
        <button
          type="button"
          class="hidden items-center gap-1.5 rounded-full px-2 py-1 transition hover:bg-surface hover:text-ink lg:inline-flex"
          :disabled="main.status === 'loading'"
          @click="refresh"
        >
          <RefreshCw class="size-3.5" :class="main.status === 'loading' && main.data ? 'animate-spin' : ''" />
          <span v-if="updatedAgo">Updated {{ updatedAgo }}</span>
          <span v-else>Refresh</span>
        </button>
      </div>
    </header>

    <DateStrip v-model="selected" class="mt-5 max-w-3xl" :today="today" :game-days="store.gameDays" />

    <div
      v-if="main.error && main.data"
      class="mt-4 flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink-muted"
      role="status"
    >
      <WifiOff class="size-4 shrink-0" />
      Couldn't refresh. Showing scores from {{ updatedAgo ?? 'earlier' }}.
    </div>

    <div class="mt-6 grid grid-cols-1 gap-8" :class="showPrior ? 'xl:grid-cols-[minmax(0,1fr)_22rem] xl:grid-rows-[auto_1fr] 2xl:grid-cols-[minmax(0,1fr)_25rem]' : ''">
      <section aria-labelledby="games-heading">
        <div class="mb-3 flex items-baseline justify-between">
          <h2 id="games-heading" class="font-display text-2xl font-bold tracking-tight uppercase">
            {{ isToday ? "Today's games" : 'Games' }}
          </h2>
          <span v-if="main.data" class="text-sm text-ink-muted">
            {{ games.length }} {{ games.length === 1 ? 'game' : 'games' }}
            <RouterLink v-if="isToday && games.length" :to="{ name: 'picks' }" class="ml-3 font-semibold text-accent hover:underline">Your picks</RouterLink>
          </span>
        </div>

        <div
          v-if="showSkeleton"
          class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:gap-4"
          :class="showPrior ? '2xl:grid-cols-3' : 'xl:grid-cols-3 2xl:grid-cols-4'"
          aria-busy="true"
          aria-label="Loading games"
        >
          <GameCardSkeleton v-for="n in 6" :key="n" />
        </div>

        <StateMessage
          v-else-if="main.status === 'error' && !main.data"
          :icon="errorCopy.icon"
          :title="errorCopy.title"
          :body="errorCopy.body"
          tone="error"
        >
          <UiButton variant="primary" @click="refresh"><RefreshCw class="size-4" /> Try again</UiButton>
        </StateMessage>

        <StateMessage
          v-else-if="games.length === 0"
          :icon="CalendarX2"
          :title="'No games'"
          :body="`Nothing is scheduled for ${heading}.`"
        >
          <UiButton v-if="neighbours.previous" @click="selected = neighbours.previous">
            Previous game day
          </UiButton>
          <UiButton v-if="neighbours.next" variant="primary" @click="selected = neighbours.next">
            Next game day
          </UiButton>
        </StateMessage>

        <!-- Cards rise in with plain CSS (.rise); the group only animates re-ordering. -->
        <TransitionGroup
          v-else
          tag="div"
          name="cards"
          class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:gap-4"
          :class="showPrior ? '2xl:grid-cols-3' : 'xl:grid-cols-3 2xl:grid-cols-4'"
        >
          <GameCard
            v-for="(game, i) in games"
            :key="game.id"
            :game="game"
            :league-day="selected"
            :favorite="isFavorite(game)"
            :rating="mainRatings.get(game.id)"
            class="rise"
            :style="{ '--i': i }"
          />
        </TransitionGroup>
      </section>

      <LatestNews v-if="showNews" :stories="league.news.data" />

      <!-- In its own column (xl), beside the games and the news. -->
      <section v-if="showPrior" class="xl:col-start-2 xl:row-span-2 xl:row-start-1" aria-labelledby="yesterday-heading">
        <div class="mb-3 flex items-baseline justify-between">
          <h2 id="yesterday-heading" class="font-display text-2xl font-bold tracking-tight uppercase">Yesterday</h2>
          <RouterLink :to="{ query: { d: yesterday } }" class="text-sm text-ink-muted hover:text-ink">All results</RouterLink>
        </div>
        <div v-if="!prior?.data" class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
          <GameCardSkeleton v-for="n in 3" :key="n" compact />
        </div>
        <TransitionGroup v-else tag="div" name="cards" class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
          <GameCard
            v-for="(game, i) in priorGames"
            :key="game.id"
            :game="game"
            :league-day="yesterday"
            compact
            :favorite="isFavorite(game)"
            :rating="priorRatings.get(game.id)"
            class="rise"
            :style="{ '--i': i + games.length }"
          />
        </TransitionGroup>
      </section>
    </div>
  </div>
</template>
