<script setup lang="ts">
import { computed } from 'vue'
import type { BoxPlayer, StatLine, TeamBox, TeamRef } from '@/api/types'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { fmtInt, fmtMadeAttempted, fmtPct, fmtPlusMinus, groupRoster, pct } from '@/lib/stats'

const props = defineProps<{ box: TeamBox; team: TeamRef; showHeading?: boolean }>()

interface Column {
  key: string
  label: string
  title: string
  value: (s: StatLine) => string
  strong?: boolean
  wide?: boolean
}

const COLUMNS: Column[] = [
  { key: 'min', label: 'MIN', title: 'Minutes', value: (s) => fmtInt(s.minutes) },
  { key: 'pts', label: 'PTS', title: 'Points', value: (s) => fmtInt(s.points), strong: true },
  { key: 'reb', label: 'REB', title: 'Rebounds', value: (s) => fmtInt(s.reb) },
  { key: 'ast', label: 'AST', title: 'Assists', value: (s) => fmtInt(s.ast) },
  { key: 'stl', label: 'STL', title: 'Steals', value: (s) => fmtInt(s.stl) },
  { key: 'blk', label: 'BLK', title: 'Blocks', value: (s) => fmtInt(s.blk) },
  { key: 'tov', label: 'TO', title: 'Turnovers', value: (s) => fmtInt(s.tov) },
  { key: 'fg', label: 'FG', title: 'Field goals', value: (s) => fmtMadeAttempted(s.fgm, s.fga) },
  { key: 'tp', label: '3PT', title: 'Three-pointers', value: (s) => fmtMadeAttempted(s.tpm, s.tpa) },
  { key: 'ft', label: 'FT', title: 'Free throws', value: (s) => fmtMadeAttempted(s.ftm, s.fta) },
  { key: 'oreb', label: 'OREB', title: 'Offensive rebounds', value: (s) => fmtInt(s.oreb), wide: true },
  { key: 'dreb', label: 'DREB', title: 'Defensive rebounds', value: (s) => fmtInt(s.dreb), wide: true },
  { key: 'pf', label: 'PF', title: 'Personal fouls', value: (s) => fmtInt(s.pf), wide: true },
  { key: 'pm', label: '+/-', title: 'Plus/minus', value: (s) => fmtPlusMinus(s.plusMinus) },
]

const roster = computed(() => groupRoster(props.box.players))
const groups = computed(() =>
  [
    { label: 'Starters', players: roster.value.starters },
    { label: 'Bench', players: roster.value.bench },
  ].filter((g) => g.players.length),
)
const shooting = computed(() => {
  const t = props.box.totals
  if (!t) return null
  return [
    ['FG', pct(t.fgm, t.fga)],
    ['3PT', pct(t.tpm, t.tpa)],
    ['FT', pct(t.ftm, t.fta)],
  ] as const
})

const cell = (player: BoxPlayer, column: Column) => (player.stats ? column.value(player.stats) : '–')
</script>

<template>
  <div>
    <div v-if="showHeading" class="mb-2 flex items-center gap-2">
      <TeamLogo :team="team" :size="24" />
      <h3 class="font-display text-lg font-bold uppercase">{{ team.displayName }}</h3>
    </div>

    <div class="@container -mx-4 overflow-x-auto scroll-fade-x sm:mx-0">
      <table class="w-full min-w-[560px] text-sm tabular" data-testid="box-score">
        <caption class="sr-only">{{ team.displayName }} box score</caption>
        <template v-for="(group, g) in groups" :key="group.label">
          <thead>
            <tr class="text-[11px] text-ink-dim uppercase" :class="g ? 'border-t border-line-strong' : ''">
              <th
                scope="col"
                class="sticky left-0 z-10 bg-canvas-raised py-2 pr-2 pl-4 text-left font-semibold sm:pl-0"
              >
                {{ group.label }}
              </th>
              <th
                v-for="column in COLUMNS"
                :key="column.key"
                scope="col"
                :title="column.title"
                class="px-1.5 py-2 text-right font-semibold"
                :class="column.wide ? 'hidden @3xl:table-cell' : ''"
              >
                <abbr :title="column.title" class="no-underline">{{ column.label }}</abbr>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="player in group.players" :key="player.id" class="group border-t border-line">
              <th
                scope="row"
                class="sticky left-0 z-10 bg-canvas-raised py-2 pr-2 pl-4 text-left font-normal group-hover:bg-row-hover sm:pl-0"
              >
                <RouterLink
                  :to="{ name: 'player', params: { id: player.id } }"
                  class="flex max-w-[11rem] items-baseline gap-1.5 hover:text-accent"
                >
                  <span class="truncate font-medium">{{ player.shortName }}</span>
                  <span v-if="player.position" class="shrink-0 text-[11px] text-ink-dim">{{ player.position }}</span>
                  <span v-if="player.ejected" class="shrink-0 text-[11px] font-semibold text-live">EJ</span>
                </RouterLink>
              </th>
              <td
                v-for="column in COLUMNS"
                :key="column.key"
                class="px-1.5 py-2 text-right whitespace-nowrap group-hover:bg-row-hover"
                :class="[column.strong ? 'font-semibold text-ink' : 'text-ink-muted', column.wide ? 'hidden @3xl:table-cell' : '']"
              >
                {{ cell(player, column) }}
              </td>
            </tr>
          </tbody>
        </template>
        <tfoot v-if="box.totals">
          <tr class="border-t border-line-strong font-semibold">
            <th scope="row" class="sticky left-0 z-10 bg-canvas-raised py-2.5 pr-2 pl-4 text-left sm:pl-0">Totals</th>
            <td
              v-for="column in COLUMNS"
              :key="column.key"
              class="px-1.5 py-2.5 text-right whitespace-nowrap"
              :class="column.wide ? 'hidden @3xl:table-cell' : ''"
            >
              {{ column.key === 'min' || column.key === 'pm' ? '' : column.value(box.totals) }}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
      <span v-for="[label, value] in shooting ?? []" :key="label" class="tabular">
        {{ label }} <span class="font-semibold text-ink">{{ fmtPct(value) }}%</span>
      </span>
    </div>
    <p v-if="roster.inactive.length" class="mt-2 text-xs text-ink-dim">
      <span class="font-semibold text-ink-muted">Did not play:</span>
      <template v-for="(player, i) in roster.inactive" :key="player.id">
        {{ i ? ', ' : ' ' }}{{ player.shortName }}<template v-if="player.reason"> ({{ player.reason.toLowerCase() }})</template>
      </template>
    </p>
  </div>
</template>
