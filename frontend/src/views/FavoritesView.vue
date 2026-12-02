<script setup lang="ts">
import { useOnReturn } from '@/composables/useOnReturn'
import { Star } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameCard from '@/components/games/GameCard.vue'
import GameCardSkeleton from '@/components/games/GameCardSkeleton.vue'
import Headshot from '@/components/ui/Headshot.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import StarButton from '@/components/ui/StarButton.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { teamAccent } from '@/lib/colors'
import { leagueToday } from '@/lib/dates'
import { involvesTeam, sortGames } from '@/lib/games'
import { useFavoritesStore } from '@/stores/favorites'
import { useScoreboardStore } from '@/stores/scoreboard'
import { useSettingsStore } from '@/stores/settings'

const favorites = useFavoritesStore()
const scoreboard = useScoreboardStore()
const settings = useSettingsStore()

const today = ref(leagueToday())
onMounted(() => {
  if (favorites.count) void scoreboard.load(today.value)
})
useOnReturn(() => {
  today.value = leagueToday()
  if (favorites.count) void scoreboard.load(today.value)
})

const todayEntry = computed(() => scoreboard.get(today.value))
const todaysGames = computed(() =>
  sortGames(todayEntry.value.data?.games ?? []).filter((g) => involvesTeam(g, favorites.followedTeams)),
)

// "Undo" for a few seconds after removing something.
const showUndo = ref(false)
let undoTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => favorites.lastRemoved,
  (removed) => {
    clearTimeout(undoTimer)
    showUndo.value = !!removed
    if (removed) undoTimer = setTimeout(() => (showUndo.value = false), 5000)
  },
)
onBeforeUnmount(() => clearTimeout(undoTimer))
const removedName = computed(() => {
  const removed = favorites.lastRemoved
  if (!removed) return ''
  return removed.kind === 'team' ? removed.item.displayName : removed.item.name
})
</script>

<template>
  <div>
    <header>
      <p class="eyebrow text-accent">Following</p>
      <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">Favorites</h1>
    </header>

    <StateMessage
      v-if="!favorites.count"
      class="mt-6"
      :icon="Star"
      title="Nothing starred yet"
      body="Tap Follow on any team or player. Their games will show first on Home and collect here."
    >
      <RouterLink to="/search" class="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink">Find teams and players</RouterLink>
      <RouterLink to="/standings" class="rounded-full border border-line px-4 py-2 text-sm font-semibold">Standings</RouterLink>
    </StateMessage>

    <div v-else class="mt-6 space-y-6">
      <SectionCard title="Today">
        <div v-if="!todayEntry.data && todayEntry.status !== 'error'" class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <GameCardSkeleton v-for="n in 2" :key="n" />
        </div>
        <p v-else-if="!todaysGames.length" class="text-sm text-ink-muted">None of your teams play today.</p>
        <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <GameCard
            v-for="(game, i) in todaysGames"
            :key="game.id"
            class="rise"
            :style="{ '--i': i }"
            :game="game"
            :league-day="today"
            favorite
          />
        </div>
      </SectionCard>

      <div class="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <SectionCard title="Teams">
          <template #aside><span class="text-sm text-ink-muted">{{ favorites.teams.length }}</span></template>
          <p v-if="!favorites.teams.length" class="text-sm text-ink-muted">No teams yet.</p>
          <ul v-else class="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="favorite-teams">
            <li v-for="team in favorites.teams" :key="team.id" class="flex items-center gap-2 rounded-xl border border-line bg-surface p-2.5 pr-3">
              <RouterLink :to="{ name: 'team', params: { id: team.id } }" class="flex min-w-0 flex-1 items-center gap-3 hover:text-accent">
                <TeamLogo :team="team" :size="36" />
                <span class="truncate font-semibold">{{ team.displayName }}</span>
              </RouterLink>
              <StarButton size="sm" active :label="team.displayName" @toggle="favorites.toggleTeam(team)" />
            </li>
          </ul>
        </SectionCard>

        <SectionCard title="Players">
          <template #aside><span class="text-sm text-ink-muted">{{ favorites.players.length }}</span></template>
          <p v-if="!favorites.players.length" class="text-sm text-ink-muted">No players yet.</p>
          <ul v-else class="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="favorite-players">
            <li v-for="player in favorites.players" :key="player.id" class="flex items-center gap-2 rounded-xl border border-line bg-surface p-2.5 pr-3">
              <RouterLink :to="{ name: 'player', params: { id: player.id } }" class="flex min-w-0 flex-1 items-center gap-3 hover:text-accent">
                <Headshot
                  :src="player.headshot"
                  :name="player.name"
                  :size="40"
                  :color="player.team ? teamAccent(player.team, settings.theme) : null"
                />
                <span class="min-w-0">
                  <span class="block truncate font-semibold">{{ player.name }}</span>
                  <span class="block truncate text-xs text-ink-muted">
                    {{ [player.team?.abbreviation, player.position].filter(Boolean).join(' · ') }}
                  </span>
                </span>
              </RouterLink>
              <StarButton size="sm" active :label="player.name" @toggle="favorites.togglePlayer(player)" />
            </li>
          </ul>
        </SectionCard>
      </div>
    </div>

    <Transition name="fade">
      <div
        v-if="showUndo && favorites.lastRemoved"
        class="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-sm items-center gap-3 rounded-2xl border border-line-strong bg-canvas-raised px-4 py-3 text-sm shadow-xl lg:bottom-8"
        role="status"
      >
        <span class="min-w-0 flex-1 truncate">Removed {{ removedName }}</span>
        <button type="button" class="font-semibold text-accent" @click="favorites.undo()">Undo</button>
      </div>
    </Transition>
  </div>
</template>
