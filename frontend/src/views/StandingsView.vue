<script setup lang="ts">
import { useOnReturn } from '@/composables/useOnReturn'
import { RefreshCw, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import StandingsNav from '@/components/standings/StandingsNav.vue'
import StandingsTable from '@/components/standings/StandingsTable.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { usePullToRefresh } from '@/composables/usePullToRefresh'
import { useLeagueStore } from '@/stores/league'

const league = useLeagueStore()
onMounted(() => void league.loadStandings())
useOnReturn(() => league.loadStandings())

const entry = computed(() => league.standings)
const conferences = computed(() => entry.value.data?.conferences ?? [])

const wide = useMediaQuery('(min-width: 1280px)')
const selected = ref('')
const options = computed(() => conferences.value.map((c) => ({ value: c.id, label: c.shortName })))
const active = computed({
  get: () => selected.value || conferences.value[0]?.id || '',
  set: (id: string) => (selected.value = id),
})

const refresh = () => league.loadStandings({ fresh: true })
const pull = usePullToRefresh(refresh)

const errorCopy = computed(() =>
  entry.value.error?.kind === 'offline'
    ? { icon: WifiOff, title: "You're offline", body: 'Standings will load when you reconnect.' }
    : { icon: TriangleAlert, title: "Couldn't load standings", body: 'The data provider may be having trouble.' },
)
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

    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="eyebrow text-accent">{{ entry.data?.season ? `${entry.data.season} season` : 'Season' }}</p>
        <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">Standings</h1>
      </div>
      <StandingsNav />
    </header>
    <SegmentedControl v-if="!wide && options.length > 1" v-model="active" class="mt-4" :options="options" label="Conference" />

    <div v-if="!entry.data && entry.status !== 'error'" class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2" aria-busy="true" aria-label="Loading standings">
      <div v-for="n in 2" :key="n" class="rounded-2xl border border-line bg-canvas-raised p-5">
        <div class="skeleton mb-4 h-6 w-48" />
        <div v-for="r in 15" :key="r" class="skeleton mb-2 h-8" />
      </div>
    </div>

    <StateMessage
      v-else-if="!entry.data"
      class="mt-6"
      :icon="errorCopy.icon"
      :title="errorCopy.title"
      :body="errorCopy.body"
      tone="error"
    >
      <UiButton variant="primary" @click="refresh"><RefreshCw class="size-4" /> Try again</UiButton>
    </StateMessage>

    <template v-else>
      <div class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <template v-for="conference in conferences" :key="conference.id">
          <SectionCard v-if="wide || active === conference.id" :title="conference.name" solid>
            <StandingsTable :conference="conference" />
          </SectionCard>
        </template>
      </div>

      <ul class="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-muted" aria-label="Legend">
        <li class="flex items-center gap-2"><span class="h-3 w-[3px] rounded-full bg-accent" aria-hidden="true" /> Playoffs (1–6)</li>
        <li class="flex items-center gap-2"><span class="h-3 w-[3px] rounded-full bg-ink-dim" aria-hidden="true" /> Play-in (7–10)</li>
        <li>GB: games behind the conference leader</li>
      </ul>
    </template>
  </div>
</template>
