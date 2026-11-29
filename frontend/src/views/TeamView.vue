<script setup lang="ts">
import { RefreshCw, SearchX, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import RosterGrid from '@/components/team/RosterGrid.vue'
import TeamGames from '@/components/team/TeamGames.vue'
import TeamHero from '@/components/team/TeamHero.vue'
import BackButton from '@/components/ui/BackButton.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { usePolling } from '@/composables/usePolling'
import { usePullToRefresh } from '@/composables/usePullToRefresh'
import { teamAccent } from '@/lib/colors'
import { pollInterval } from '@/lib/games'
import { useTeamStore } from '@/stores/details'
import { useSettingsStore } from '@/stores/settings'

const route = useRoute()
const store = useTeamStore()
const settings = useSettingsStore()

const id = computed(() => String(route.params.id))
watch(id, (value) => void store.load(value), { immediate: true })

const entry = computed(() => store.get(id.value))
const detail = computed(() => entry.value.data)
const accent = computed(() => (detail.value ? teamAccent(detail.value.team, settings.theme) : 'var(--c-accent)'))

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

    <div class="mb-4 hidden lg:block"><BackButton fallback="/standings" /></div>

    <div v-if="!detail && entry.status !== 'error'" aria-busy="true" aria-label="Loading team" data-testid="team-skeleton">
      <div class="glass flex items-center gap-6 rounded-3xl p-5 sm:p-8">
        <div class="skeleton size-20 rounded-full sm:size-28" />
        <div class="flex-1 space-y-3">
          <div class="skeleton h-4 w-24" />
          <div class="skeleton h-12 w-56" />
        </div>
      </div>
      <div class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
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

      <div class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]">
        <div class="grid grid-cols-1 gap-6 self-start lg:grid-cols-2 xl:grid-cols-1">
          <SectionCard title="Next 5">
            <TeamGames :games="detail.nextGames" :team-id="detail.team.id" empty="No upcoming games scheduled." />
          </SectionCard>
          <SectionCard title="Last 5">
            <TeamGames :games="detail.lastGames" :team-id="detail.team.id" empty="No games played yet this season." />
          </SectionCard>
        </div>

        <SectionCard title="Roster" class="self-start">
          <template #aside>
            <span class="text-sm text-ink-muted">{{ detail.roster.length }} players</span>
          </template>
          <RosterGrid :roster="detail.roster" :accent="accent" />
        </SectionCard>
      </div>
    </template>
  </div>
</template>
