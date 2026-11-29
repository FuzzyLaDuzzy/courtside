<script setup lang="ts">
import { RotateCcw, Wand2 } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import type { SeasonSimInput, SimGame } from '@/api/types'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { LEAGUE_TZ } from '@/lib/dates'
import { fmtChance } from '@/lib/sim'
import { homeWinChance, type Overrides, type Winner } from '@/sim/season'

const props = defineProps<{ input: SeasonSimInput; overrides: Overrides; busy: boolean }>()
const teamId = defineModel<string>('team', { required: true })
const emit = defineEmits<{ set: [entries: [gameId: string, winner: Winner | null][]]; reset: [] }>()

const PREVIEW = 8
const showAll = ref(false)
watch(teamId, () => (showAll.value = false))

const teams = computed(() => [...props.input.teams].sort((a, b) => a.team.displayName.localeCompare(b.team.displayName)))
const refs = computed(() => new Map(props.input.teams.map((t) => [t.team.id, t.team])))
const team = computed(() => refs.value.get(teamId.value))

const games = computed(() =>
  props.input.remaining
    .filter((g) => g.home === teamId.value || g.away === teamId.value)
    .map((game) => {
      const home = game.home === teamId.value
      const opponent = refs.value.get(home ? game.away : game.home)
      const chance = home ? homeWinChance(props.input, game.home, game.away) : 1 - homeWinChance(props.input, game.home, game.away)
      const picked = props.overrides[game.id]
      const result: 'W' | 'L' | null = picked ? ((picked === 'home') === home ? 'W' : 'L') : null
      return { game, home, opponent, chance, result }
    }),
)
const visible = computed(() => (showAll.value ? games.value : games.value.slice(0, PREVIEW)))
const picked = computed(() => Object.keys(props.overrides).length)

const winnerFor = (game: SimGame, result: 'W' | 'L'): Winner =>
  (game.home === teamId.value) === (result === 'W') ? 'home' : 'away'

function choose(row: (typeof games.value)[number], result: 'W' | 'L') {
  emit('set', [[row.game.id, row.result === result ? null : winnerFor(row.game, result)]])
}
function all(result: 'W' | 'L' | null) {
  emit('set', games.value.map((row) => [row.game.id, result ? winnerFor(row.game, result) : null]))
}

const dayFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: LEAGUE_TZ })
const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: LEAGUE_TZ })
const fmtDay = (iso: string | null) => (iso ? dayFmt.format(new Date(iso)) : 'TBD')
const fmtWeekday = (iso: string | null) => (iso ? weekdayFmt.format(new Date(iso)) : '')
</script>

<template>
  <section class="glass rounded-2xl p-4 sm:p-5" aria-labelledby="what-if-title" data-testid="what-if">
    <header class="flex items-start justify-between gap-3">
      <div>
        <h2 id="what-if-title" class="flex items-center gap-2 font-display text-xl font-bold tracking-tight uppercase">
          <Wand2 class="size-5 text-accent" aria-hidden="true" /> What if…
        </h2>
        <p class="mt-1 text-sm text-ink-muted">Decide any remaining game and the odds re-run around your picks.</p>
      </div>
      <button
        v-if="picked"
        type="button"
        class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-ink-muted transition hover:bg-surface-2 hover:text-ink"
        @click="emit('reset')"
      >
        <RotateCcw class="size-3.5" /> Reset {{ picked }}
      </button>
    </header>

    <label class="mt-4 block text-xs font-semibold text-ink-dim uppercase" for="what-if-team">Team</label>
    <div class="mt-1 flex items-center gap-2">
      <TeamLogo v-if="team" :team="team" :size="32" />
      <select
        id="what-if-team"
        v-model="teamId"
        class="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 font-semibold"
        data-testid="what-if-team"
      >
        <option v-for="t in teams" :key="t.team.id" :value="t.team.id">{{ t.team.displayName }}</option>
      </select>
    </div>

    <div class="mt-3 flex flex-wrap gap-2 text-sm">
      <button type="button" class="rounded-full border border-line bg-surface px-3 py-1 font-semibold transition hover:bg-surface-2" @click="all('W')">
        Win them all
      </button>
      <button type="button" class="rounded-full border border-line bg-surface px-3 py-1 font-semibold transition hover:bg-surface-2" @click="all('L')">
        Lose them all
      </button>
      <button type="button" class="rounded-full px-3 py-1 text-ink-muted transition hover:text-ink" @click="all(null)">Clear</button>
    </div>

    <p v-if="!games.length" class="mt-4 text-sm text-ink-muted">No games left on the schedule.</p>
    <ul v-else class="mt-3 divide-y divide-line" aria-live="polite">
      <li v-for="row in visible" :key="row.game.id" class="flex items-center gap-3 py-2" data-testid="what-if-game">
        <div class="w-12 shrink-0 text-xs text-ink-muted sm:w-24">
          <span class="hidden sm:inline">{{ fmtWeekday(row.game.date) }} </span>{{ fmtDay(row.game.date) }}
        </div>
        <div class="flex min-w-0 flex-1 items-center gap-2">
          <span class="w-4 text-xs text-ink-dim">{{ row.home ? 'vs' : '@' }}</span>
          <TeamLogo v-if="row.opponent" :team="row.opponent" :size="20" />
          <span class="font-semibold">{{ row.opponent?.abbreviation }}</span>
          <span class="ml-auto text-xs text-ink-dim tabular" :title="`${team?.abbreviation} win chance`">{{ fmtChance(row.chance) }}</span>
        </div>
        <div class="flex shrink-0 gap-1" role="group" :aria-label="`Result against ${row.opponent?.displayName ?? 'opponent'}`">
          <button
            v-for="result in ['W', 'L'] as const"
            :key="result"
            type="button"
            class="grid size-8 place-items-center rounded-lg border text-xs font-bold transition"
            :class="
              row.result === result
                ? result === 'W'
                  ? 'border-win/50 bg-win/15 text-win'
                  : 'border-live/50 bg-live/15 text-live'
                : 'border-line bg-surface text-ink-muted hover:text-ink'
            "
            :aria-pressed="row.result === result"
            :aria-label="`${team?.abbreviation} ${result === 'W' ? 'win' : 'loss'}`"
            @click="choose(row, result)"
          >
            {{ result }}
          </button>
        </div>
      </li>
    </ul>
    <button
      v-if="games.length > PREVIEW"
      type="button"
      class="mt-2 text-sm font-semibold text-accent hover:underline"
      @click="showAll = !showAll"
    >
      {{ showAll ? 'Show fewer' : `Show all ${games.length} games` }}
    </button>
    <p class="mt-3 text-xs text-ink-dim" aria-live="polite">{{ busy ? 'Re-running 10,000 seasons…' : '' }}</p>
  </section>
</template>
