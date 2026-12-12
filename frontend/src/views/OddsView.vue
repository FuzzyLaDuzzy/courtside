<script setup lang="ts">
import { Dices, Microscope, RefreshCw, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import OddsTable from '@/components/sim/OddsTable.vue'
import WhatIfPanel from '@/components/sim/WhatIfPanel.vue'
import StandingsNav from '@/components/standings/StandingsNav.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { SEASON_SIMS, useSeasonOdds } from '@/composables/useSeasonOdds'
import { dateFormatter } from '@/lib/dates'
import { useFavoritesStore } from '@/stores/favorites'
import { useSimStore } from '@/stores/sim'

const sim = useSimStore()
const favorites = useFavoritesStore()
onMounted(() => void sim.loadSeason())

const entry = computed(() => sim.season)
const input = computed(() => entry.value.data)
const { odds, baseline, scenario, busy } = useSeasonOdds(input, computed(() => sim.overrides))

const conferences = computed(() => [...new Set(input.value?.teams.map((t) => t.conference) ?? [])])
const conference = ref('')
const active = computed({
  get: () => conference.value || conferences.value[0] || '',
  set: (value: string) => (conference.value = value),
})
const refs = computed(() => new Map(input.value?.teams.map((t) => [t.team.id, t.team]) ?? []))
const teamsHere = computed(() => odds.value?.teams.filter((t) => t.conference === active.value) ?? [])
const rowsHere = computed(() => input.value?.teams.filter((t) => t.conference === active.value).length ?? 15)
const baselineMap = computed(() => (scenario.value && baseline.value ? new Map(baseline.value.teams.map((t) => [t.id, t])) : null))

// The "what if" team: one you follow, else the conference's best.
const whatIfTeam = ref('')
watch(
  [input, odds],
  () => {
    if (whatIfTeam.value || !input.value) return
    const followed = favorites.teams.find((t) => refs.value.has(t.id))
    const best = [...(odds.value?.teams ?? [])].sort((a, b) => b.projectedWins - a.projectedWins)[0]
    whatIfTeam.value = followed?.id ?? best?.id ?? input.value.teams[0]?.team.id ?? ''
  },
  { immediate: true },
)
function selectTeam(id: string) {
  whatIfTeam.value = id
  if (window.matchMedia('(max-width: 1279px)').matches) {
    document.getElementById('what-if-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

const updated = computed(() => {
  const iso = input.value?.updated
  return iso ? dateFormatter(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : ''
})
const refresh = () => sim.loadSeason({ fresh: true })
const errorCopy = computed(() =>
  entry.value.error?.kind === 'offline'
    ? { icon: WifiOff, title: "You're offline", body: 'Playoff odds will load when you reconnect.' }
    : { icon: TriangleAlert, title: "Couldn't load the schedule", body: 'The data provider may be having trouble.' },
)
</script>

<template>
  <div>
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="eyebrow flex items-center gap-1.5 text-accent">
          <Dices class="size-3.5" aria-hidden="true" /> {{ SEASON_SIMS.toLocaleString() }} simulated seasons
        </p>
        <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">Playoff odds</h1>
      </div>
      <StandingsNav />
    </header>

    <div v-if="!input && entry.status !== 'error'" class="mt-6 rounded-2xl border border-line bg-canvas-raised p-5" aria-busy="true" aria-label="Loading playoff odds">
      <div class="skeleton mb-4 h-6 w-48" />
      <div v-for="r in 15" :key="r" class="skeleton mb-2 h-8" />
    </div>

    <StateMessage v-else-if="!input" class="mt-6" :icon="errorCopy.icon" :title="errorCopy.title" :body="errorCopy.body" tone="error">
      <UiButton variant="primary" @click="refresh"><RefreshCw class="size-4" /> Try again</UiButton>
    </StateMessage>

    <div v-else class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <SectionCard :title="`${active} conference`" solid>
        <template #aside>
          <SegmentedControl v-if="conferences.length > 1" v-model="active" :options="conferences.map((c) => ({ value: c, label: c }))" label="Conference" />
        </template>
        <!-- The table's own shape (a 2rem header, then 41px rows) so nothing moves when it arrives. -->
        <div v-if="!odds" aria-busy="true" data-testid="odds-placeholder">
          <p class="flex h-8 items-center text-xs text-ink-muted">Simulating the season…</p>
          <div v-for="r in rowsHere" :key="r" class="flex h-[2.5625rem] items-center border-t border-line">
            <div class="skeleton h-4 w-full" />
          </div>
        </div>
        <OddsTable
          v-else
          :conference="active"
          :teams="teamsHere"
          :refs="refs"
          :baseline="baselineMap"
          :selected="whatIfTeam"
          @select="selectTeam"
        />
        <p v-if="scenario" class="mt-3 text-xs text-ink-muted">
          <span class="font-semibold text-accent">With your {{ sim.overrideCount }} picks.</span> Arrows show the change from the real odds.
        </p>
      </SectionCard>

      <div class="space-y-4 xl:sticky xl:top-6 xl:self-start">
        <WhatIfPanel
          v-model:team="whatIfTeam"
          :input="input"
          :overrides="sim.overrides"
          :busy="busy"
          @set="sim.setWinners"
          @reset="sim.clearOverrides"
        />
        <RouterLink
          to="/standings/accuracy"
          class="glass lift flex items-center gap-3 rounded-2xl p-4"
          data-testid="odds-accuracy-link"
        >
          <Microscope class="size-5 shrink-0 text-accent" aria-hidden="true" />
          <span class="min-w-0">
            <b class="block">How accurate is this?</b>
            <span class="text-sm text-ink-muted">Last season, replayed through the same model</span>
          </span>
        </RouterLink>
        <details class="rounded-2xl border border-line px-4 py-3 text-sm text-ink-muted">
          <summary class="cursor-pointer font-semibold text-ink select-none">How this works</summary>
          <div class="mt-2 space-y-2">
            <p>
              Each team gets a strength rating from its point margin this season, adjusted for the opponents it has
              played and for home court. Early on it leans on last season (60% of last season's margin) and shifts to
              this season's games as they add up.
            </p>
            <p>
              Every remaining game is then played {{ SEASON_SIMS.toLocaleString() }} times with realistic game-to-game
              swings, followed by the play-in and four rounds of best-of-7 series. Games not on the schedule yet (NBA Cup
              dates still to be set) are played against an average team, so everyone reaches 82. A team's odds are how
              often each outcome happened.
            </p>
            <p>
              Ties use the NBA's rules: head-to-head, division leader, division and conference records, record against
              playoff teams, then point differential. Updated {{ updated }}.
            </p>
          </div>
        </details>
      </div>
    </div>
  </div>
</template>
