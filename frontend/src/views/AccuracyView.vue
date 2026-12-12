<script setup lang="ts">
import { ArrowLeft, Microscope, RefreshCw, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Backtest } from '@/api/types'
import CalibrationChart from '@/components/sim/CalibrationChart.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { calibrationVerdict, type CheckpointRow, checkpointRows, type Result, summarize } from '@/lib/backtest'
import { dateFormatter } from '@/lib/dates'
import { fmtChance } from '@/lib/sim'
import { createSeasonRunner } from '@/sim/runner'
import type { SeasonOdds } from '@/sim/season'
import { useSimStore } from '@/stores/sim'

const sim = useSimStore()
onMounted(() => void sim.loadBacktest())
const entry = computed(() => sim.backtest)
const data = computed<Backtest | null>(() => entry.value.data)
const games = computed(() => data.value?.games ?? null)

const pct = (v: number) => `${Math.round(v * 100)}%`
const verdict = computed(() => (games.value ? calibrationVerdict(games.value.calibration) : null))
const monthName = (month: string) =>
  dateFormatter(undefined, { month: 'short', timeZone: 'UTC' }).format(new Date(`${month}-15T00:00:00Z`))
const dayFmt = (iso: string | null) =>
  iso ? dateFormatter(undefined, { month: 'short', day: 'numeric', timeZone: 'America/New_York' }).format(new Date(iso)) : ''

// --------------------------------------------- playoff odds at each checkpoint

const CHECKPOINT_SIMS = 5_000
const SEED = 20_260_412
const runner = createSeasonRunner()
onBeforeUnmount(() => runner.dispose())
const odds = shallowRef<Record<string, SeasonOdds>>({})
const selected = ref('')
watch(
  data,
  async (value) => {
    if (!value) return
    selected.value ||= value.checkpoints.at(-1)?.date ?? ''
    for (const checkpoint of value.checkpoints) {
      if (odds.value[checkpoint.date]) continue
      const result = await runner.simulate(checkpoint.input, { sims: CHECKPOINT_SIMS, seed: SEED })
      odds.value = { ...odds.value, [checkpoint.date]: result }
    }
  },
  { immediate: true },
)
const checkpoint = computed(() => data.value?.checkpoints.find((c) => c.date === selected.value) ?? null)
const rows = computed<CheckpointRow[] | null>(() => {
  const at = checkpoint.value
  const result = at && odds.value[at.date]
  return at && result && data.value ? checkpointRows(at.input, result, data.value.outcome) : null
})
const summary = computed(() => (rows.value ? summarize(rows.value) : null))
const champion = computed(() => {
  const id = data.value?.outcome.champion
  if (!id || !data.value) return null
  const team = data.value.checkpoints[0]?.input.teams.find((t) => t.team.id === id)?.team
  const path = data.value.checkpoints.map((c) => ({ label: c.label, title: odds.value[c.date]?.teams.find((t) => t.id === id)?.title ?? null }))
  return team ? { team, path } : null
})

const RESULT_LABEL: Record<Result, string> = { champion: 'Champion', finals: 'Finals', playoffs: 'Playoffs', missed: 'Missed' }
const RESULT_CLASS: Record<Result, string> = {
  champion: 'bg-accent/20 text-accent',
  finals: 'bg-accent/12 text-accent',
  playoffs: 'bg-win/15 text-win',
  missed: 'bg-surface-2 text-ink-muted',
}

const refresh = () => sim.loadBacktest({ fresh: true })
const errorCopy = computed(() =>
  entry.value.error?.kind === 'offline'
    ? { icon: WifiOff, title: "You're offline", body: 'The replay will load when you reconnect.' }
    : { icon: TriangleAlert, title: "Couldn't replay last season", body: 'The data provider may be having trouble.' },
)
</script>

<template>
  <div>
    <RouterLink to="/standings/odds" class="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
      <ArrowLeft class="size-4" /> Playoff odds
    </RouterLink>
    <header>
      <p class="eyebrow flex items-center gap-1.5 text-accent">
        <Microscope class="size-3.5" aria-hidden="true" /> Model check{{ data ? ` · ${data.season} replayed` : '' }}
      </p>
      <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">How good are the odds?</h1>
      <p class="mt-2 max-w-3xl text-sm text-ink-muted">
        Last season, replayed through the same model using only what was known on each day: every game predicted the day
        before it was played, and the playoff odds as they stood on four dates, compared with what really happened.
      </p>
    </header>

    <div v-if="!data && entry.status !== 'error'" class="mt-6 space-y-4" aria-busy="true" aria-label="Replaying last season">
      <p class="text-sm text-ink-muted">Replaying last season… the first time takes a few seconds.</p>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div v-for="n in 3" :key="n" class="skeleton h-28 rounded-2xl" />
      </div>
      <div class="skeleton h-80 rounded-2xl" />
    </div>

    <StateMessage v-else-if="!data" class="mt-6" :icon="errorCopy.icon" :title="errorCopy.title" :body="errorCopy.body" tone="error">
      <UiButton variant="primary" @click="refresh"><RefreshCw class="size-4" /> Try again</UiButton>
    </StateMessage>

    <template v-else-if="games">
      <!-- headline numbers -->
      <div class="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3" data-testid="backtest-tiles">
        <div class="rounded-2xl border border-line bg-canvas-raised p-4">
          <p class="eyebrow text-ink-dim">Favourite won</p>
          <p class="mt-1 font-display text-5xl leading-none font-extrabold tabular">{{ pct(games.accuracy) }}</p>
          <p class="mt-2 text-xs text-ink-muted">
            "Better record wins": {{ pct(games.recordAccuracy) }} · "home team wins": {{ pct(games.homeAccuracy) }}
          </p>
        </div>
        <div class="rounded-2xl border border-line bg-canvas-raised p-4">
          <p class="eyebrow text-ink-dim">Brier score</p>
          <p class="mt-1 font-display text-5xl leading-none font-extrabold tabular">{{ games.brier.toFixed(3) }}</p>
          <p class="mt-2 text-xs text-ink-muted">Lower is better · coin flip 0.250 · home-team rate {{ games.homeBrier.toFixed(3) }}</p>
        </div>
        <div class="rounded-2xl border border-line bg-canvas-raised p-4">
          <p class="eyebrow text-ink-dim">Games predicted</p>
          <p class="mt-1 font-display text-5xl leading-none font-extrabold tabular">{{ games.games.toLocaleString() }}</p>
          <p class="mt-2 text-xs text-ink-muted">Each one the day before it was played, with no look-ahead</p>
        </div>
      </div>

      <div class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <SectionCard title="Calibration" solid>
          <p class="-mt-1 mb-4 text-sm text-ink-muted">
            When the model calls a game 70–30, the favourite should win about 7 times in 10. Across the season it was
            <b class="text-ink">{{ verdict?.text }}</b>.
          </p>
          <CalibrationChart :bins="games.calibration" />
        </SectionCard>

        <div class="space-y-6">
          <SectionCard title="Through the season" solid>
            <p class="-mt-1 mb-4 text-sm text-ink-muted">How often the favourite won, month by month. The model learns as games come in.</p>
            <ol class="flex h-40 items-end gap-2" aria-label="Accuracy by month" data-testid="backtest-months">
              <li v-for="m in games.byMonth" :key="m.month" class="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span class="text-[11px] font-semibold tabular">{{ pct(m.accuracy) }}</span>
                <span class="w-full rounded-t-[4px] bg-series-1" :style="{ height: `${m.accuracy * 100}%` }" :title="`${m.games} games`" />
                <span class="text-[11px] text-ink-dim">{{ monthName(m.month) }}</span>
              </li>
            </ol>
          </SectionCard>

          <SectionCard title="Biggest upsets" solid>
            <ul class="space-y-2 text-sm" data-testid="backtest-upsets">
              <li v-for="u in games.upsets" :key="u.gameId" class="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span class="w-12 shrink-0 text-xs text-ink-dim">{{ dayFmt(u.date) }}</span>
                <span class="flex min-w-0 flex-1 items-center gap-1.5">
                  <TeamLogo :team="u.underdog" :size="20" />
                  <b>{{ u.underdog.abbreviation }}</b>
                  <span class="text-ink-muted">beat</span>
                  <TeamLogo :team="u.favorite" :size="20" />
                  <b>{{ u.favorite.abbreviation }}</b>
                </span>
                <!-- Under the teams on phones, at the end of the line on wider screens. -->
                <span class="w-full pl-15 text-xs text-ink-muted tabular sm:w-auto sm:pl-0">
                  {{ u.underdogScore }}-{{ u.favoriteScore }} · {{ u.favorite.abbreviation }} was {{ pct(u.chance) }}
                </span>
              </li>
            </ul>
          </SectionCard>
        </div>
      </div>

      <SectionCard class="mt-6" title="Playoff odds, then and now" solid>
        <template #aside>
          <SegmentedControl
            v-model="selected"
            :options="data.checkpoints.map((c) => ({ value: c.date, label: c.label }))"
            label="Odds as of"
          />
        </template>
        <div v-if="!rows" class="py-10 text-center text-sm text-ink-muted" aria-busy="true">Simulating the season as it stood on {{ checkpoint?.label }}…</div>
        <template v-else>
          <p v-if="summary" class="-mt-1 mb-4 text-sm text-ink-muted" data-testid="checkpoint-summary">
            Teams given 80% or more: <b class="text-ink">{{ summary.confident.made }} of {{ summary.confident.total }}</b> made the
            playoffs. Teams given 20% or less: <b class="text-ink">{{ summary.longShots.made }} of {{ summary.longShots.total }}</b>.
            Brier score <b class="text-ink">{{ summary.brier.toFixed(3) }}</b>, against {{ summary.baselineBrier.toFixed(3) }} for
            "the top 8 that day make it".
          </p>
          <p v-if="champion" class="mb-4 text-sm text-ink-muted">
            <TeamLogo :team="champion.team" :size="18" class="mr-1 inline" />
            <b class="text-ink">{{ champion.team.displayName }}</b> won the title. Their title odds:
            <template v-for="(step, i) in champion.path" :key="step.label">
              {{ i ? ' → ' : '' }}{{ step.label }} <b class="text-ink">{{ step.title == null ? '…' : fmtChance(step.title) }}</b>
            </template>
          </p>
          <div class="@container -mx-4 overflow-x-auto scroll-fade-x sm:mx-0">
            <table class="w-full text-sm whitespace-nowrap tabular" data-testid="checkpoint-table">
              <caption class="sr-only">Playoff odds on {{ checkpoint?.label }} and what happened</caption>
              <thead>
                <tr class="text-[11px] text-ink-dim uppercase">
                  <th scope="col" class="py-2 pl-4 text-left font-semibold sm:pl-0">Team</th>
                  <th scope="col" class="hidden px-1.5 py-2 text-right font-semibold @md:table-cell">Record then</th>
                  <th scope="col" class="px-1.5 py-2 text-right font-semibold">Playoffs</th>
                  <th scope="col" class="hidden px-1.5 py-2 text-right font-semibold @md:table-cell">Title</th>
                  <th scope="col" class="py-2 pr-4 pl-3 text-left font-semibold sm:pr-0">What happened</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in rows" :key="row.team.id" class="border-t border-line" data-testid="checkpoint-row">
                  <th scope="row" class="py-1.5 pl-4 text-left font-semibold sm:pl-0">
                    <span class="flex items-center gap-2"><TeamLogo :team="row.team" :size="22" /> {{ row.team.abbreviation }}</span>
                  </th>
                  <td class="hidden px-1.5 text-right text-ink-muted @md:table-cell">{{ row.wins }}-{{ row.losses }}</td>
                  <td class="px-1.5 text-right">
                    <div class="ml-auto flex w-16 flex-col items-end gap-1">
                      <span class="font-semibold">{{ fmtChance(row.playoffs) }}</span>
                      <span class="block h-1 w-full overflow-hidden rounded-full bg-line" aria-hidden="true">
                        <span class="block h-full rounded-full bg-accent" :style="{ width: `${row.playoffs * 100}%` }" />
                      </span>
                    </div>
                  </td>
                  <td class="hidden px-1.5 text-right text-ink-muted @md:table-cell">{{ fmtChance(row.title) }}</td>
                  <td class="py-1.5 pr-4 pl-3 sm:pr-0">
                    <span class="rounded-full px-2 py-0.5 text-xs font-semibold" :class="RESULT_CLASS[row.result]">{{ RESULT_LABEL[row.result] }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </SectionCard>

      <p class="mt-6 max-w-3xl text-xs text-ink-dim">
        One season is a small sample, so read these numbers as a sense of scale rather than a guarantee. The model only sees
        results: it doesn't know about injuries, trades or rest days, which explains many of the misses. Checkpoint odds use
        {{ CHECKPOINT_SIMS.toLocaleString() }} simulated seasons each.
      </p>
    </template>
  </div>
</template>
