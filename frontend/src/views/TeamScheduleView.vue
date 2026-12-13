<script setup lang="ts">
import { CalendarPlus, RefreshCw, SearchX, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '@/api'
import TeamGames from '@/components/team/TeamGames.vue'
import BackButton from '@/components/ui/BackButton.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { usePolling } from '@/composables/usePolling'
import { pollInterval } from '@/lib/games'
import { calendarLinks, monthsOf } from '@/lib/schedule'
import { restoredScroll } from '@/router'
import { useTeamScheduleStore } from '@/stores/details'

const route = useRoute()
const store = useTeamScheduleStore()

const id = computed(() => String(route.params.id))
watch(id, (value) => void store.load(value), { immediate: true })

const entry = computed(() => store.get(id.value))
const schedule = computed(() => entry.value.data)
const months = computed(() => monthsOf(schedule.value?.games ?? []))
/** The game on now, or the next one. */
const next = computed(() => schedule.value?.games.find((g) => g.status.state === 'in' || g.status.state === 'pre'))
const links = computed(() => calendarLinks(api.teamCalendarUrl(id.value)))

// A fresh visit opens at the next game's month; coming back, the router's saved position wins.
// The timeout runs after the router has placed the page (see restoredScroll).
let placed = false
watch(
  next,
  (game) => {
    if (placed || !game) return
    placed = true
    const month = months.value.find((m) => m.games.includes(game))
    setTimeout(() => {
      if (!restoredScroll) document.getElementById(`month-${month?.key}`)?.scrollIntoView({ block: 'start' })
    })
  },
  { immediate: true },
)

// Follow a live or imminent game; quiet otherwise.
usePolling(
  () => store.load(id.value),
  computed(() => (next.value ? pollInterval([next.value]) : null)),
)

watchEffect(() => {
  if (schedule.value) document.title = `${schedule.value.team.displayName} schedule · Courtside`
})

const errorCopy = computed(() => {
  const kind = entry.value.error?.kind
  if (kind === 'not_found') return { icon: SearchX, title: 'Team not found', body: "We couldn't find that team." }
  if (kind === 'offline') return { icon: WifiOff, title: "You're offline", body: 'The schedule will load when you reconnect.' }
  return { icon: TriangleAlert, title: "Couldn't load the schedule", body: 'The data provider may be having trouble.' }
})

const pill =
  'inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold transition hover:bg-surface-2'
</script>

<template>
  <div>
    <div class="mb-4 hidden lg:block"><BackButton /></div>

    <div v-if="!schedule && entry.status !== 'error'" aria-busy="true" aria-label="Loading schedule">
      <div class="skeleton h-4 w-40" />
      <div class="skeleton mt-2 h-12 w-56" />
      <div v-for="n in 2" :key="n" class="glass mt-6 h-96 rounded-2xl p-5"><div class="skeleton h-full" /></div>
    </div>

    <StateMessage v-else-if="!schedule" :icon="errorCopy.icon" :title="errorCopy.title" :body="errorCopy.body" tone="error">
      <UiButton v-if="entry.error?.kind !== 'not_found'" variant="primary" @click="store.load(id, { fresh: true })">
        <RefreshCw class="size-4" /> Try again
      </UiButton>
    </StateMessage>

    <template v-else>
      <header>
        <RouterLink :to="{ name: 'team', params: { id } }" class="eyebrow inline-flex items-center gap-2 text-accent hover:underline">
          <TeamLogo :team="schedule.team" :size="20" :morph="false" />
          {{ schedule.team.displayName }}
        </RouterLink>
        <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">Schedule</h1>
      </header>

      <details class="mt-4">
        <summary :class="pill" class="cursor-pointer list-none text-ink-muted hover:text-ink [&::-webkit-details-marker]:hidden">
          <CalendarPlus class="size-4" /> Add to calendar
        </summary>
        <div class="mt-3 flex flex-wrap gap-2">
          <a :href="links.apple" :class="pill">Apple Calendar</a>
          <a :href="links.google" :class="pill" target="_blank" rel="noopener">Google Calendar</a>
          <a :href="links.file" :class="pill" download>Download file</a>
        </div>
        <p class="mt-2 text-xs text-ink-muted">
          Apple and Google calendars keep the games up to date: new times, TV channels and playoff games. A downloaded
          file stays as it is.
        </p>
      </details>

      <p v-if="!months.length" class="mt-6 text-sm text-ink-muted">No games scheduled yet.</p>
      <SectionCard v-for="month in months" :id="`month-${month.key}`" :key="month.key" :title="month.label" class="mt-6 scroll-mt-20">
        <TeamGames :games="month.games" :team-id="id" empty="" />
      </SectionCard>
    </template>
  </div>
</template>
