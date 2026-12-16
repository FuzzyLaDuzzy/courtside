<script setup lang="ts">
import { ArrowDown, ArrowUp, Minus, RefreshCw, Shuffle, Ticket, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import StandingsNav from '@/components/standings/StandingsNav.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { prefersReducedMotion } from '@/lib/motion'
import { ordinal } from '@/lib/sim'
import { DRAWN_PICKS, drawLottery, type LotteryTeam, lotteryTeams, pickOdds } from '@/sim/lottery'
import { mulberry32, randomSeed } from '@/sim/random'
import { useLeagueStore } from '@/stores/league'

const league = useLeagueStore()
onMounted(() => void league.loadStandings())
const entry = computed(() => league.standings)

const teams = computed(() => (entry.value.data ? lotteryTeams(entry.value.data) : []))
const odds = computed(() => pickOdds(teams.value))
const rows = computed(() =>
  teams.value.map((team, i) => {
    const row = odds.value[i] ?? []
    const lowest = row.reduce((last, p, pick) => (p > 0 ? pick + 1 : last), team.slot)
    return {
      team,
      first: row[0] ?? 0,
      topFour: row.slice(0, DRAWN_PICKS).reduce((a, b) => a + b, 0),
      lowest,
    }
  }),
)
const pct = (p: number) => `${(p * 100).toFixed(1)}%`

// ------------------------------------------------------------------- the draw

const result = ref<LotteryTeam[] | null>(null)
/** How many picks are on screen, counting up from the last one (the broadcast reveals 14th first). */
const shown = ref(0)
const drawing = ref(false)
let run = 0
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function draw() {
  if (!teams.value.length) return
  const mine = ++run
  result.value = drawLottery(teams.value, mulberry32(randomSeed()))
  const total = result.value.length
  if (prefersReducedMotion()) {
    shown.value = total
    return
  }
  shown.value = 0
  drawing.value = true
  for (let k = 1; k <= total; k++) {
    const pick = total - k + 1
    await sleep(pick > DRAWN_PICKS ? 260 : 1100)
    if (mine !== run) return
    shown.value = k
  }
  drawing.value = false
}
function skip() {
  run++
  shown.value = result.value?.length ?? 0
  drawing.value = false
}
onBeforeUnmount(() => run++)

const board = computed(() =>
  (result.value ?? []).map((team, i) => {
    const pick = i + 1
    return { pick, team, visible: pick > (result.value!.length - shown.value), moved: team.slot - pick }
  }),
)

const refresh = () => league.loadStandings({ fresh: true })
const errorCopy = computed(() =>
  entry.value.error?.kind === 'offline'
    ? { icon: WifiOff, title: "You're offline", body: 'The lottery will load when you reconnect.' }
    : { icon: TriangleAlert, title: "Couldn't load standings", body: 'The data provider may be having trouble.' },
)
</script>

<template>
  <div>
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="eyebrow flex items-center gap-1.5 text-accent"><Ticket class="size-3.5" aria-hidden="true" /> If the season ended today</p>
        <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">Draft lottery</h1>
      </div>
      <StandingsNav />
    </header>

    <div v-if="!entry.data && entry.status !== 'error'" class="mt-6 rounded-2xl border border-line bg-canvas-raised p-5" aria-busy="true" aria-label="Loading the lottery">
      <div v-for="r in 14" :key="r" class="skeleton mb-2 h-8" />
    </div>

    <StateMessage v-else-if="!entry.data" class="mt-6" :icon="errorCopy.icon" :title="errorCopy.title" :body="errorCopy.body" tone="error">
      <UiButton variant="primary" @click="refresh"><RefreshCw class="size-4" /> Try again</UiButton>
    </StateMessage>

    <div v-else class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
      <SectionCard title="The odds" solid>
        <p class="-mt-1 mb-4 text-sm text-ink-muted">
          The 14 teams outside the top 8 seeds (the 7 and 8 seeds are assumed to win the play-in), worst record first.
          Four picks are drawn; everyone else picks in reverse order of record, so no team falls more than four spots.
        </p>
        <div class="@container -mx-4 overflow-x-auto scroll-fade-x sm:mx-0">
          <table class="w-full text-sm tabular" data-testid="lottery-odds">
            <caption class="sr-only">Draft lottery odds</caption>
            <thead>
              <tr class="text-[11px] text-ink-dim uppercase">
                <th scope="col" class="w-8 py-2 pl-4 text-left font-semibold sm:pl-0">#</th>
                <th scope="col" class="py-2 text-left font-semibold">Team</th>
                <th scope="col" class="hidden px-1.5 py-2 text-right font-semibold @md:table-cell">Record</th>
                <th scope="col" class="hidden px-1.5 py-2 text-right font-semibold @lg:table-cell" title="Ping-pong ball combinations out of 1,000">Combos</th>
                <th scope="col" class="px-1.5 py-2 text-right font-semibold">1st pick</th>
                <th scope="col" class="px-1.5 py-2 text-right font-semibold">Top 4</th>
                <th scope="col" class="py-2 pr-4 pl-1.5 text-right font-semibold sm:pr-0" title="The lowest the team can pick">Worst</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.team.team.id" class="border-t border-line" data-testid="lottery-row">
                <td class="py-2 pl-4 text-ink-dim sm:pl-0">{{ row.team.slot }}</td>
                <td class="py-1.5">
                  <RouterLink :to="`/team/${row.team.team.id}`" class="flex items-center gap-2.5 font-semibold hover:text-accent">
                    <TeamLogo :team="row.team.team" :size="24" />
                    <span class="@md:hidden">{{ row.team.team.abbreviation }}</span>
                    <span class="hidden @md:inline">{{ row.team.team.name }}</span>
                  </RouterLink>
                </td>
                <td class="hidden px-1.5 text-right text-ink-muted @md:table-cell">{{ row.team.wins }}-{{ row.team.losses }}</td>
                <td class="hidden px-1.5 text-right text-ink-muted @lg:table-cell">{{ Number.isInteger(row.team.chances) ? row.team.chances : row.team.chances.toFixed(1) }}</td>
                <td class="px-1.5 text-right font-semibold">{{ pct(row.first) }}</td>
                <td class="px-1.5 text-right">{{ pct(row.topFour) }}</td>
                <td class="py-2 pr-4 pl-1.5 text-right text-ink-muted sm:pr-0">{{ ordinal(row.lowest) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="mt-3 text-xs text-ink-dim">Teams with the same record share their combinations; here their order is alphabetical, where the NBA draws lots.</p>
      </SectionCard>

      <section class="glass order-first self-start rounded-2xl p-4 sm:p-5 xl:sticky xl:top-6 xl:order-none" aria-labelledby="draw-title">
        <header class="flex items-center justify-between gap-3">
          <h2 id="draw-title" class="flex items-center gap-2 font-display text-xl font-bold tracking-tight uppercase">
            <Shuffle class="size-5 text-accent" aria-hidden="true" /> Lottery night
          </h2>
          <button v-if="drawing" type="button" class="text-sm text-ink-muted hover:text-ink" @click="skip">Skip</button>
        </header>
        <p v-if="!result" class="mt-2 text-sm text-ink-muted">Run the draw with the real odds and see where everyone lands.</p>
        <UiButton variant="primary" class="mt-4 w-full justify-center" :disabled="drawing" data-testid="lottery-draw" @click="draw">
          <Shuffle class="size-4" /> {{ result ? 'Draw again' : 'Run the lottery' }}
        </UiButton>

        <ol v-if="result" class="mt-4 space-y-1.5" aria-live="polite" data-testid="lottery-board">
          <li
            v-for="row in board"
            :key="row.pick"
            class="flex items-center gap-3 rounded-xl border px-3 py-2 transition"
            :class="row.pick <= DRAWN_PICKS ? 'border-accent/30 bg-accent/8' : 'border-line bg-surface'"
          >
            <span class="w-7 font-display text-lg leading-none font-extrabold tabular" :class="row.pick <= DRAWN_PICKS ? 'text-accent' : 'text-ink-dim'">
              {{ row.pick }}
            </span>
            <template v-if="row.visible">
              <span class="pop-in flex min-w-0 flex-1 items-center gap-2.5" data-testid="lottery-pick">
                <TeamLogo :team="row.team.team" :size="28" />
                <span class="truncate font-semibold">{{ row.team.team.displayName }}</span>
              </span>
              <span
                class="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold tabular"
                :class="row.moved > 0 ? 'text-win' : row.moved < 0 ? 'text-live' : 'text-ink-dim'"
                :aria-label="row.moved > 0 ? `up ${row.moved}` : row.moved < 0 ? `down ${-row.moved}` : 'no change'"
              >
                <component :is="row.moved > 0 ? ArrowUp : row.moved < 0 ? ArrowDown : Minus" class="size-3" aria-hidden="true" />
                {{ row.moved ? Math.abs(row.moved) : '' }}
              </span>
            </template>
            <span v-else class="skeleton h-5 flex-1" aria-label="Not drawn yet" />
          </li>
        </ol>
      </section>
    </div>
  </div>
</template>
