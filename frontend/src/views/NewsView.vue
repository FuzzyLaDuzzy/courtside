<script setup lang="ts">
import { ArrowLeftRight, Newspaper, RefreshCw, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import NewsRow from '@/components/news/NewsRow.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { formatDay, leagueToday, relativeDay } from '@/lib/dates'
import { movesByDay } from '@/lib/news'
import { useLeagueStore } from '@/stores/league'

type Show = 'headlines' | 'trades' | 'moves'

const league = useLeagueStore()
const route = useRoute()
const router = useRouter()

// In the address, so back and reload keep it.
const show = computed<Show>({
  get: () => (route.query.show === 'trades' || route.query.show === 'moves' ? route.query.show : 'headlines'),
  set: (value) => void router.replace({ query: value === 'headlines' ? {} : { show: value } }),
})
const headlines = computed(() => show.value === 'headlines')
const entry = computed(() => (headlines.value ? league.news : league.moves))
const load = (fresh = false) => (headlines.value ? league.loadNews({ fresh }) : league.loadMoves({ fresh }))
watch(headlines, () => void load(), { immediate: true })

const stories = computed(() => league.news.data ?? [])
const days = computed(() => movesByDay((league.moves.data ?? []).filter((move) => show.value === 'moves' || move.trade)))
const today = leagueToday()
const dayLabel = (day: string) => relativeDay(day, today) ?? formatDay(day, { weekday: 'long', month: 'long', day: 'numeric' })

const errorCopy = computed(() =>
  entry.value.error?.kind === 'offline'
    ? { icon: WifiOff, title: "You're offline", body: 'The news will load when you reconnect.' }
    : { icon: TriangleAlert, title: "Couldn't load the news", body: 'ESPN may be having trouble. Try again in a moment.' },
)
</script>

<template>
  <div>
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="eyebrow text-accent">From ESPN</p>
        <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">News</h1>
      </div>
      <SegmentedControl
        v-model="show"
        :options="[
          { value: 'headlines', label: 'Headlines' },
          { value: 'trades', label: 'Trades' },
          { value: 'moves', label: 'All moves' },
        ]"
        label="Show"
      />
    </header>

    <div v-if="!entry.data && entry.status !== 'error'" class="mt-6 grid grid-cols-1 gap-3" :class="headlines ? 'xl:grid-cols-2' : 'max-w-3xl'" aria-busy="true" aria-label="Loading news">
      <div v-for="n in 6" :key="n" class="glass h-28 rounded-2xl p-3"><div class="skeleton h-full" /></div>
    </div>

    <StateMessage v-else-if="!entry.data" class="mt-6" :icon="errorCopy.icon" :title="errorCopy.title" :body="errorCopy.body" tone="error">
      <UiButton variant="primary" @click="load(true)"><RefreshCw class="size-4" /> Try again</UiButton>
    </StateMessage>

    <template v-else-if="headlines">
      <StateMessage v-if="!stories.length" class="mt-6" :icon="Newspaper" title="No news right now" />
      <ul v-else class="mt-6 grid grid-cols-1 gap-3 xl:grid-cols-2">
        <li v-for="story in stories" :key="story.id" class="glass rounded-2xl p-1">
          <NewsRow :story="story" summary class="h-full" />
        </li>
      </ul>
      <p class="mt-4 text-xs text-ink-muted">Stories open on ESPN.</p>
    </template>

    <template v-else>
      <StateMessage
        v-if="!days.length"
        class="mt-6"
        :icon="ArrowLeftRight"
        :title="show === 'trades' ? 'No trades lately' : 'No moves lately'"
      />
      <section v-for="day in days" :key="day.day" class="mt-6 max-w-3xl" :aria-labelledby="`day-${day.day}`">
        <h2 :id="`day-${day.day}`" class="mb-2 font-display text-xl font-bold tracking-tight uppercase">{{ dayLabel(day.day) }}</h2>
        <ul class="glass divide-y divide-line rounded-2xl px-2">
          <li v-for="(move, i) in day.moves" :key="i" class="py-1">
            <RouterLink
              :to="{ name: 'team', params: { id: move.team.id } }"
              class="flex items-start gap-3 rounded-xl p-2 transition hover:bg-surface-2"
              data-testid="move"
            >
              <TeamLogo :team="move.team" :size="36" />
              <span class="min-w-0">
                <span class="block text-sm font-semibold">{{ move.team.displayName }}</span>
                <span class="block text-sm text-ink-muted">{{ move.text }}</span>
              </span>
            </RouterLink>
          </li>
        </ul>
      </section>
      <p v-if="days.length" class="mt-4 text-xs text-ink-muted">From the league's latest 100 moves, in ESPN's words.</p>
    </template>
  </div>
</template>
