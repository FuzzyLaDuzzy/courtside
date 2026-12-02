<script setup lang="ts">
import { useOnReturn } from '@/composables/useOnReturn'
import { RefreshCw, Search, TriangleAlert } from '@lucide/vue'
import { computed, onMounted } from 'vue'
import LeaderCard from '@/components/player/LeaderCard.vue'
import Headshot from '@/components/ui/Headshot.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { teamAccent } from '@/lib/colors'
import { useFavoritesStore } from '@/stores/favorites'
import { useLeagueStore } from '@/stores/league'
import { useSettingsStore } from '@/stores/settings'

const league = useLeagueStore()
const favorites = useFavoritesStore()
const settings = useSettingsStore()
onMounted(() => void league.loadLeaders())
useOnReturn(() => league.loadLeaders())

const entry = computed(() => league.leaders)
const categories = computed(() => entry.value.data?.categories ?? [])
</script>

<template>
  <div>
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="eyebrow text-accent">{{ entry.data?.season ? `${entry.data.season} leaders` : 'League leaders' }}</p>
        <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">Players</h1>
      </div>
      <RouterLink
        to="/search"
        class="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink-muted transition hover:bg-surface-2 hover:text-ink"
      >
        <Search class="size-4" /> Find any player
      </RouterLink>
    </header>

    <SectionCard v-if="favorites.players.length" class="mt-6" title="Following">
      <ul class="flex gap-2 overflow-x-auto pb-1">
        <li v-for="(player, i) in favorites.players" :key="player.id" class="rise shrink-0" :style="{ '--i': i }">
          <RouterLink
            :to="{ name: 'player', params: { id: player.id } }"
            class="lift flex items-center gap-3 rounded-xl border border-line bg-surface py-2 pr-4 pl-2"
          >
            <Headshot
              :src="player.headshot"
              :name="player.name"
              :size="36"
              :color="player.team ? teamAccent(player.team, settings.theme) : null"
            />
            <span>
              <span class="block font-semibold whitespace-nowrap">{{ player.name }}</span>
              <span class="block text-xs text-ink-muted">{{ player.team?.abbreviation }}</span>
            </span>
          </RouterLink>
        </li>
      </ul>
    </SectionCard>

    <div
      v-if="!entry.data && entry.status !== 'error'"
      class="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
      aria-busy="true"
      aria-label="Loading leaders"
    >
      <div v-for="n in 6" :key="n" class="glass h-80 rounded-2xl p-4"><div class="skeleton h-full" /></div>
    </div>

    <StateMessage
      v-else-if="!entry.data"
      class="mt-6"
      :icon="TriangleAlert"
      title="Couldn't load leaders"
      body="The data provider may be having trouble."
      tone="error"
    >
      <UiButton variant="primary" @click="league.loadLeaders({ fresh: true })"><RefreshCw class="size-4" /> Try again</UiButton>
    </StateMessage>

    <div v-else class="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <LeaderCard
        v-for="(category, i) in categories"
        :key="category.key"
        class="rise"
        :style="{ '--i': i }"
        :category="category"
      />
    </div>
  </div>
</template>
