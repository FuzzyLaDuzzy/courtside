<script setup lang="ts">
import { useOnReturn } from '@/composables/useOnReturn'
import { RefreshCw, Swords, TriangleAlert } from '@lucide/vue'
import { computed, onMounted } from 'vue'
import type { StandingsEntry } from '@/api/types'
import SectionCard from '@/components/ui/SectionCard.vue'
import StarButton from '@/components/ui/StarButton.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { teamAccent } from '@/lib/colors'
import { streakTone } from '@/lib/standings'
import { useFavoritesStore } from '@/stores/favorites'
import { useLeagueStore } from '@/stores/league'
import { useSettingsStore } from '@/stores/settings'

const league = useLeagueStore()
const favorites = useFavoritesStore()
const settings = useSettingsStore()
onMounted(() => void league.loadStandings())
useOnReturn(() => league.loadStandings())

const entry = computed(() => league.standings)
/** Conferences, teams in alphabetical order (standings has the ranked view). */
const conferences = computed(() =>
  (entry.value.data?.conferences ?? []).map((c) => ({
    ...c,
    entries: [...c.entries].sort((a, b) => a.team.displayName.localeCompare(b.team.displayName)),
  })),
)
const followed = computed(() =>
  conferences.value.flatMap((c) => c.entries).filter((e) => favorites.isTeam(e.team.id)),
)

const ordinal = (n: number) => {
  const rest = n % 100
  const suffix = rest >= 11 && rest <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'
  return `${n}${suffix}`
}
const wash = (e: StandingsEntry) =>
  `linear-gradient(100deg, ${teamAccent(e.team, settings.theme)}26, transparent 55%)`
</script>

<template>
  <div>
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="eyebrow text-accent">{{ entry.data?.season ? `${entry.data.season} season` : 'League' }}</p>
        <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">Teams</h1>
      </div>
      <RouterLink
        to="/matchup"
        class="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-sm font-semibold transition hover:bg-surface-2"
        data-testid="teams-matchup-link"
      >
        <Swords class="size-4 text-accent" aria-hidden="true" /> Simulate a matchup
      </RouterLink>
    </header>

    <div v-if="!entry.data && entry.status !== 'error'" class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2" aria-busy="true">
      <div v-for="n in 2" :key="n" class="glass rounded-2xl p-5">
        <div class="skeleton mb-4 h-6 w-48" />
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div v-for="r in 8" :key="r" class="skeleton h-16 rounded-xl" />
        </div>
      </div>
    </div>

    <StateMessage
      v-else-if="!entry.data"
      class="mt-6"
      :icon="TriangleAlert"
      title="Couldn't load teams"
      body="The data provider may be having trouble."
      tone="error"
    >
      <UiButton variant="primary" @click="league.loadStandings({ fresh: true })"><RefreshCw class="size-4" /> Try again</UiButton>
    </StateMessage>

    <template v-else>
      <SectionCard v-if="followed.length" class="mt-6" title="Your teams">
        <ul class="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <li v-for="(e, i) in followed" :key="e.team.id" class="rise" :style="{ '--i': i }">
            <RouterLink
              :to="{ name: 'team', params: { id: e.team.id } }"
              class="lift flex items-center gap-3 rounded-xl border border-line bg-surface p-3"
              :style="{ backgroundImage: wash(e) }"
            >
              <TeamLogo :team="e.team" :size="40" />
              <span class="min-w-0">
                <span class="block truncate font-semibold">{{ e.team.displayName }}</span>
                <span class="text-xs text-ink-muted tabular">{{ e.wins }}-{{ e.losses }}</span>
              </span>
            </RouterLink>
          </li>
        </ul>
      </SectionCard>

      <div class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <SectionCard v-for="conference in conferences" :key="conference.id" :title="conference.name">
          <ul class="grid grid-cols-1 gap-2 sm:grid-cols-2" :data-testid="`teams-${conference.shortName.toLowerCase()}`">
            <li
              v-for="(e, i) in conference.entries"
              :key="e.team.id"
              class="rise flex items-center gap-1 rounded-xl border border-line bg-surface pr-2"
              :style="{ '--i': i, backgroundImage: wash(e) }"
            >
              <RouterLink
                :to="{ name: 'team', params: { id: e.team.id } }"
                class="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-3 transition hover:text-accent"
                data-testid="team-card"
              >
                <TeamLogo :team="e.team" :size="40" />
                <span class="min-w-0" :title="e.team.displayName">
                  <span class="block truncate font-semibold">{{ e.team.name }}</span>
                  <span class="flex items-center gap-1.5 text-xs text-ink-muted tabular">
                    <span class="font-semibold text-ink">{{ e.wins }}-{{ e.losses }}</span>
                    <span v-if="e.seed">· {{ ordinal(e.seed) }}</span>
                    <span
                      v-if="e.streak"
                      :class="streakTone(e.streak) === 'win' ? 'text-win' : streakTone(e.streak) === 'loss' ? 'text-live' : ''"
                    >
                      · {{ e.streak }}
                    </span>
                  </span>
                </span>
              </RouterLink>
              <StarButton
                size="sm"
                :active="favorites.isTeam(e.team.id)"
                :label="e.team.displayName"
                @toggle="favorites.toggleTeam(e.team)"
              />
            </li>
          </ul>
        </SectionCard>
      </div>
    </template>
  </div>
</template>
