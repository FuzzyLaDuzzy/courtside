<script setup lang="ts">
import { RefreshCw, SearchX, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import AverageTiles from '@/components/player/AverageTiles.vue'
import CareerTable from '@/components/player/CareerTable.vue'
import GameLogTable from '@/components/player/GameLogTable.vue'
import PlayerHero from '@/components/player/PlayerHero.vue'
import PointsTrendChart from '@/components/player/PointsTrendChart.vue'
import BackButton from '@/components/ui/BackButton.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { usePullToRefresh } from '@/composables/usePullToRefresh'
import { teamAccent } from '@/lib/colors'
import { leagueToday } from '@/lib/dates'
import { currentSeason } from '@/lib/sim'
import type { FavoritePlayer } from '@/lib/favorites'
import { usePlayerStore } from '@/stores/details'
import { flyingImage } from '@/lib/morph'
import { useHistoryStore } from '@/stores/history'
import { useFavoritesStore } from '@/stores/favorites'
import { useSettingsStore } from '@/stores/settings'

const route = useRoute()
const store = usePlayerStore()
const settings = useSettingsStore()
const favorites = useFavoritesStore()

const id = computed(() => String(route.params.id))
const flyingPhoto = flyingImage(`player:${id.value}`)
watch(id, (value) => void store.load(value), { immediate: true })

const history = useHistoryStore()
watch(id, (value) => void history.loadCareer(value), { immediate: true })
const career = computed(() => history.career(id.value))
const thisSeason = currentSeason(leagueToday())

const entry = computed(() => store.get(id.value))
const player = computed(() => entry.value.data)
const accent = computed(() =>
  player.value?.profile.team ? teamAccent(player.value.profile.team, settings.theme) : 'var(--c-accent)',
)
const lastTen = computed(() => player.value?.games.slice(0, 10) ?? [])
const seasonLabel = computed(() => (player.value?.season ? `${player.value.season} season` : 'This season'))

const snapshot = computed<FavoritePlayer | null>(() => {
  const profile = player.value?.profile
  if (!profile) return null
  return { id: profile.id, name: profile.name, headshot: profile.headshot, position: profile.positionAbbr, team: profile.team }
})
// Keep a starred player's saved team current (trades happen).
watch(snapshot, (value) => value && favorites.refreshPlayer(value))

const refresh = () => store.load(id.value, { fresh: true })
const pull = usePullToRefresh(refresh)

watchEffect(() => {
  if (player.value) document.title = `${player.value.profile.name} · Courtside`
})

const errorCopy = computed(() => {
  const kind = entry.value.error?.kind
  if (kind === 'not_found') return { icon: SearchX, title: 'Player not found', body: "We couldn't find that player." }
  if (kind === 'offline') return { icon: WifiOff, title: "You're offline", body: 'This player will load when you reconnect.' }
  return { icon: TriangleAlert, title: "Couldn't load this player", body: 'The data provider may be having trouble.' }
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

    <!-- loading -->
    <div v-if="!player && entry.status !== 'error'" aria-busy="true" aria-label="Loading player" data-testid="player-skeleton">
      <!-- Laid out like PlayerHero: the tapped photo lands here while the page loads (lib/morph.ts),
           and has to be in the same place when it has. -->
      <div class="glass relative flex min-h-[14.5rem] items-end overflow-hidden rounded-3xl sm:min-h-0 sm:flex-row-reverse sm:gap-8 sm:px-8 sm:pt-8">
        <img
          v-if="flyingPhoto"
          :src="flyingPhoto"
          alt=""
          class="absolute right-0 bottom-0 aspect-[520/378] w-[62%] max-w-[19rem] object-contain object-bottom sm:static sm:w-64 sm:max-w-none sm:shrink-0 lg:w-80"
          :data-morph="`player:${id}`"
          data-morph-hero
        />
        <div
          v-else
          class="skeleton absolute right-0 bottom-0 aspect-[520/378] w-[62%] max-w-[19rem] rounded-2xl sm:static sm:w-64 sm:max-w-none sm:shrink-0 lg:w-80"
          :data-morph="`player:${id}`"
          data-morph-hero
        />
        <div class="relative flex-1 px-5 pt-5 pb-5 sm:px-0 sm:pb-8">
          <div class="skeleton h-8 w-36 rounded-full" />
          <div class="skeleton mt-3 h-20 w-28 sm:h-24 sm:w-64 lg:h-27" />
          <div class="skeleton mt-2 h-5 w-24" />
          <div class="skeleton mt-4 h-10 w-28 rounded-full" />
        </div>
      </div>
      <div class="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
        <div v-for="n in 9" :key="n" class="skeleton h-20 rounded-xl" />
      </div>
      <div class="glass mt-6 h-72 rounded-2xl p-5"><div class="skeleton h-full" /></div>
    </div>

    <StateMessage v-else-if="!player" :icon="errorCopy.icon" :title="errorCopy.title" :body="errorCopy.body" tone="error">
      <UiButton v-if="entry.error?.kind !== 'not_found'" variant="primary" @click="refresh">
        <RefreshCw class="size-4" /> Try again
      </UiButton>
    </StateMessage>

    <template v-else>
      <PlayerHero
        :profile="player.profile"
        :accent="accent"
        :following="favorites.isPlayer(player.profile.id)"
        @follow="snapshot && favorites.togglePlayer(snapshot)"
      />

      <div class="mt-6 grid grid-cols-1 gap-6 2xl:grid-cols-2">
        <div class="space-y-6">
          <SectionCard :title="seasonLabel">
            <template #aside>
              <span v-if="player.averages?.gamesPlayed != null" class="text-sm text-ink-muted">
                {{ player.averages.gamesPlayed }} games · per game
              </span>
            </template>
            <AverageTiles v-if="player.averages" :averages="player.averages" :career="player.career" />
            <p v-else class="text-sm text-ink-muted">No stats recorded this season.</p>
          </SectionCard>

          <SectionCard title="Points per game">
            <PointsTrendChart :games="player.games" :season-average="player.averages?.points ?? null" />
          </SectionCard>
        </div>

        <SectionCard title="Last 10 games" solid class="self-start">
          <GameLogTable :games="lastTen" />
        </SectionCard>
      </div>

      <SectionCard title="Career" class="mt-6" solid data-testid="career">
        <div v-if="!career.data && career.status !== 'error'" class="space-y-2" aria-busy="true" aria-label="Loading career">
          <div v-for="n in 5" :key="n" class="skeleton h-8" />
        </div>
        <p v-else-if="!career.data" class="text-sm text-ink-muted">
          Couldn't load past seasons.
          <button type="button" class="ml-1 font-semibold text-accent" @click="history.loadCareer(id, { fresh: true })">Try again</button>
        </p>
        <CareerTable v-else :seasons="career.data" :current-season="thisSeason" />
      </SectionCard>
    </template>
  </div>
</template>
