<script setup lang="ts">
import { RefreshCw, SearchX, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, nextTick, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import RosterGrid from '@/components/team/RosterGrid.vue'
import TeamGames from '@/components/team/TeamGames.vue'
import TeamHero from '@/components/team/TeamHero.vue'
import TeamMoves from '@/components/team/TeamMoves.vue'
import TeamStatsTable from '@/components/team/TeamStatsTable.vue'
import BackButton from '@/components/ui/BackButton.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { usePolling } from '@/composables/usePolling'
import { usePullToRefresh } from '@/composables/usePullToRefresh'
import { teamAccent } from '@/lib/colors'
import { leagueToday } from '@/lib/dates'
import { pollInterval } from '@/lib/games'
import { currentSeason, seasonLabel } from '@/lib/sim'
import { useTeamStore } from '@/stores/details'
import { flyingImage, teamMorph } from '@/lib/morph'
import { useHistoryStore } from '@/stores/history'
import { useSettingsStore } from '@/stores/settings'

const route = useRoute()
const store = useTeamStore()
const settings = useSettingsStore()

const id = computed(() => String(route.params.id))
const flyingLogo = flyingImage(teamMorph(id.value))
watch(id, (value) => void store.load(value), { immediate: true })

const entry = computed(() => store.get(id.value))
const detail = computed(() => entry.value.data)
const accent = computed(() => (detail.value ? teamAccent(detail.value.team, settings.theme) : 'var(--c-accent)'))

// ------------------------------------------------------------ past seasons

const router = useRouter()
const history = useHistoryStore()
const thisSeason = currentSeason(leagueToday())
const PAST_SEASONS = 20
const seasonOptions = Array.from({ length: PAST_SEASONS + 1 }, (_, i) => thisSeason - i)
const season = computed(() => {
  const value = Number(route.query.season)
  return Number.isInteger(value) && value < thisSeason && value >= thisSeason - PAST_SEASONS ? value : thisSeason
})
const pastSeason = computed(() => season.value < thisSeason)
/** Everyone's per-game averages in the chosen season (this one by default). */
const stats = computed(() => history.teamSeason(id.value, season.value))
/** One list of players at a time: who's on the team now, or everyone's numbers (where past seasons live). */
const players = ref<'roster' | 'stats'>(pastSeason.value ? 'stats' : 'roster')
watch(pastSeason, (past) => past && (players.value = 'stats'))
/** ESPN sends the whole league's numbers (~225 KB), so wait until they're first asked for. */
const statsWanted = ref(false)
watch(players, (shown) => shown === 'stats' && (statsWanted.value = true), { immediate: true })
watch([id, season, statsWanted], ([teamId, year, wanted]) => wanted && void history.loadTeamSeason(teamId, year), { immediate: true })
const pickSeason = (value: number) => void router.replace({ query: value === thisSeason ? {} : { season: String(value) } })
// Arriving from a player's career row: bring the roster into view once the page is there.
const scrolled = ref(false)
watch(
  () => !!detail.value && pastSeason.value,
  (ready) => {
    if (!ready || scrolled.value) return
    scrolled.value = true
    void nextTick(() => document.getElementById('player-stats')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  },
  { immediate: true },
)

const refresh = () => store.load(id.value, { fresh: true })
const pull = usePullToRefresh(refresh)
// Follow a live or imminent game; quiet otherwise.
usePolling(
  () => store.load(id.value),
  computed(() => {
    const next = detail.value?.nextGames[0]
    return next ? pollInterval([next]) : null
  }),
)

watchEffect(() => {
  if (detail.value) document.title = `${detail.value.team.displayName} · Courtside`
})

const errorCopy = computed(() => {
  const kind = entry.value.error?.kind
  if (kind === 'not_found') return { icon: SearchX, title: 'Team not found', body: "We couldn't find that team." }
  if (kind === 'offline') return { icon: WifiOff, title: "You're offline", body: 'This team will load when you reconnect.' }
  return { icon: TriangleAlert, title: "Couldn't load this team", body: 'The data provider may be having trouble.' }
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

    <div v-if="!detail && entry.status !== 'error'" aria-busy="true" aria-label="Loading team" data-testid="team-skeleton">
      <!-- Laid out like TeamHero: the tapped logo lands here while the page loads (lib/morph.ts),
           and has to be in the same place when it has. -->
      <div class="glass flex flex-col gap-5 rounded-3xl p-5 sm:flex-row sm:items-center sm:gap-8 sm:p-8">
        <img
          v-if="flyingLogo"
          :src="flyingLogo"
          alt=""
          class="size-20 shrink-0 object-contain sm:size-28"
          :data-morph="teamMorph(id)"
          data-morph-hero
        />
        <div v-else class="skeleton size-20 shrink-0 rounded-full sm:size-28" :data-morph="teamMorph(id)" data-morph-hero />
        <div class="flex-1 space-y-3">
          <div class="skeleton h-4 w-24" />
          <div class="skeleton h-12 w-56" />
          <div class="skeleton h-4 w-32" />
          <div class="skeleton h-9 w-40 rounded-full" />
        </div>
      </div>
      <div class="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div class="glass h-80 rounded-2xl p-5"><div class="skeleton h-full" /></div>
        <div class="glass h-80 rounded-2xl p-5"><div class="skeleton h-full" /></div>
      </div>
    </div>

    <StateMessage v-else-if="!detail" :icon="errorCopy.icon" :title="errorCopy.title" :body="errorCopy.body" tone="error">
      <UiButton v-if="entry.error?.kind !== 'not_found'" variant="primary" @click="refresh">
        <RefreshCw class="size-4" /> Try again
      </UiButton>
    </StateMessage>

    <template v-else>
      <TeamHero :detail="detail" :accent="accent" />

      <div class="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Next 5">
          <template #aside>
            <RouterLink
              :to="{ name: 'team-schedule', params: { id: detail.team.id } }"
              class="text-sm font-semibold text-accent hover:underline"
            >
              Full schedule
            </RouterLink>
          </template>
          <TeamGames :games="detail.nextGames" :team-id="detail.team.id" empty="No upcoming games scheduled." />
        </SectionCard>
        <SectionCard title="Last 5">
          <TeamGames :games="detail.lastGames" :team-id="detail.team.id" empty="No games played yet this season." />
        </SectionCard>
      </div>

      <SectionCard
        id="player-stats"
        :title="players === 'roster' ? 'Roster' : pastSeason ? `${seasonLabel(season)} player stats` : 'Player stats'"
        class="mt-6 scroll-mt-20"
        solid
      >
        <template #aside>
          <div class="flex flex-wrap items-center gap-2">
            <template v-if="players === 'stats'">
              <label class="sr-only" for="stats-season">Season</label>
              <select
                id="stats-season"
                :value="season"
                class="rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-semibold"
                data-testid="stats-season"
                @change="pickSeason(Number(($event.target as HTMLSelectElement).value))"
              >
                <option v-for="year in seasonOptions" :key="year" :value="year">
                  {{ year === thisSeason ? `${seasonLabel(year)} (now)` : seasonLabel(year) }}
                </option>
              </select>
            </template>
            <SegmentedControl
              v-model="players"
              :options="[
                { value: 'roster', label: 'Roster' },
                { value: 'stats', label: 'Stats' },
              ]"
              label="Show players as"
            />
          </div>
        </template>
        <RosterGrid v-if="players === 'roster'" :roster="detail.roster" :accent="accent" />
        <template v-else>
          <p class="-mt-1 mb-3 text-sm text-ink-muted" data-testid="season-note">
            <template v-if="pastSeason && stats.data?.record">
              Finished <b class="text-ink">{{ stats.data.record }}</b> in {{ stats.data.label }}. Everyone who played for
              the team that season; traded players show their numbers here only.
            </template>
            <template v-else-if="pastSeason">Everyone who played for the team that season; traded players show their numbers here only.</template>
            <template v-else>Per-game averages this season, including anyone traded in or out.</template>
            Tap a column to sort.
          </p>
          <div v-if="!stats.data && stats.status !== 'error'" class="space-y-2" aria-busy="true" aria-label="Loading player stats">
            <div v-for="n in 8" :key="n" class="skeleton h-9" />
          </div>
          <p v-else-if="!stats.data" class="text-sm text-ink-muted">
            Couldn't load player stats.
            <button type="button" class="ml-1 font-semibold text-accent" @click="history.loadTeamSeason(id, season)">Try again</button>
          </p>
          <p v-else-if="!stats.data.players.length" class="text-sm text-ink-muted">No player stats for that season.</p>
          <TeamStatsTable v-else :players="stats.data.players" :accent="accent" />
        </template>
      </SectionCard>

      <TeamMoves :team="detail.team" class="mt-6" />
    </template>
  </div>
</template>
