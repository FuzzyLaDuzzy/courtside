<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { PlayerSeasons, SeasonLine } from '@/api/types'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { fmtInt, fmtNum } from '@/lib/stats'

/** Per-game averages for every season of a career; regular season or playoffs. */
const props = defineProps<{ seasons: PlayerSeasons; currentSeason: number }>()

const split = ref<'regular' | 'playoffs'>('regular')
const hasPlayoffs = computed(() => props.seasons.playoffs.seasons.length > 0)
watch(hasPlayoffs, (has) => !has && (split.value = 'regular'))
const options = [
  { value: 'regular' as const, label: 'Regular season' },
  { value: 'playoffs' as const, label: 'Playoffs' },
]

const data = computed(() => props.seasons[split.value])
/** The season he scored the most (ignoring the combined line of a traded season). */
const best = computed(() => {
  let top: SeasonLine | null = null
  for (const line of data.value.seasons) {
    if (line.total || line.points == null || line.games < 10) continue
    if (!top || line.points > (top.points ?? 0)) top = line
  }
  return top
})
const teamLink = (line: SeasonLine) =>
  line.team ? (line.season === props.currentSeason ? `/team/${line.team.id}` : `/team/${line.team.id}?season=${line.season}`) : null
const pct = (value: number | null) => fmtNum(value, 1)

const COLUMNS = [
  { key: 'games', label: 'GP', title: 'Games played', cls: '' },
  { key: 'minutes', label: 'MIN', title: 'Minutes per game', cls: 'hidden @lg:table-cell' },
  { key: 'points', label: 'PTS', title: 'Points per game', cls: '' },
  { key: 'rebounds', label: 'REB', title: 'Rebounds per game', cls: '' },
  { key: 'assists', label: 'AST', title: 'Assists per game', cls: '' },
  { key: 'steals', label: 'STL', title: 'Steals per game', cls: 'hidden @2xl:table-cell' },
  { key: 'blocks', label: 'BLK', title: 'Blocks per game', cls: 'hidden @2xl:table-cell' },
  { key: 'fgPct', label: 'FG%', title: 'Field goal percentage', cls: 'hidden @md:table-cell' },
  { key: 'tpPct', label: '3P%', title: 'Three-point percentage', cls: 'hidden @xl:table-cell' },
  { key: 'ftPct', label: 'FT%', title: 'Free throw percentage', cls: 'hidden @xl:table-cell' },
] as const
const cell = (line: SeasonLine, key: (typeof COLUMNS)[number]['key']) => {
  const value = line[key]
  if (key === 'games') return fmtInt(value)
  return key.endsWith('Pct') ? pct(value) : fmtNum(value, 1)
}
</script>

<template>
  <div>
    <SegmentedControl v-if="hasPlayoffs" v-model="split" class="mb-4" :options="options" label="Season type" />

    <p v-if="!data.seasons.length" class="text-sm text-ink-muted">No {{ split === 'playoffs' ? 'playoff ' : '' }}games yet.</p>
    <div v-else class="@container -mx-4 overflow-x-auto scroll-fade-x sm:mx-0">
      <table class="w-full text-sm whitespace-nowrap tabular" data-testid="career-table">
        <caption class="sr-only">Career averages by season, {{ split === 'playoffs' ? 'playoffs' : 'regular season' }}</caption>
        <thead>
          <tr class="text-[11px] text-ink-dim uppercase">
            <th scope="col" class="py-2 pl-4 text-left font-semibold sm:pl-0">Season</th>
            <th scope="col" class="py-2 text-left font-semibold">Team</th>
            <th v-for="c in COLUMNS" :key="c.key" scope="col" class="px-1.5 py-2 text-right font-semibold last:pr-4 sm:last:pr-0" :class="c.cls" :title="c.title">
              {{ c.label }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(line, i) in data.seasons"
            :key="`${line.season}-${line.team?.id ?? 'total'}-${i}`"
            class="border-t border-line"
            :class="line.total ? 'text-ink-muted' : ''"
            data-testid="career-row"
          >
            <td class="py-2 pl-4 sm:pl-0" :class="line.total ? 'text-xs' : 'font-semibold'">{{ line.total ? '' : line.label }}</td>
            <td class="py-1.5 pr-2">
              <RouterLink v-if="line.team && teamLink(line)" :to="teamLink(line)!" class="inline-flex items-center gap-2 font-semibold hover:text-accent">
                <TeamLogo :team="line.team" :size="20" />
                {{ line.team.abbreviation }}
              </RouterLink>
              <span v-else class="text-xs">{{ line.total ? `${line.label} total` : '–' }}</span>
            </td>
            <td
              v-for="c in COLUMNS"
              :key="c.key"
              class="px-1.5 text-right last:pr-4 sm:last:pr-0"
              :class="[c.cls, c.key === 'points' && best === line ? 'font-bold text-accent' : c.key === 'points' && !line.total ? 'font-semibold' : '']"
            >
              {{ cell(line, c.key) }}
            </td>
          </tr>
        </tbody>
        <tfoot v-if="data.career">
          <tr class="border-t border-line-strong font-semibold">
            <th scope="row" class="py-2 pl-4 text-left sm:pl-0" colspan="2">Career</th>
            <td v-for="c in COLUMNS" :key="c.key" class="px-1.5 text-right last:pr-4 sm:last:pr-0" :class="c.cls">{{ cell(data.career, c.key) }}</td>
          </tr>
        </tfoot>
      </table>
    </div>
    <p v-if="best" class="mt-3 text-xs text-ink-muted">
      Highlighted: the best scoring season, {{ fmtNum(best.points, 1) }} points a game in {{ best.label }}. Tap a past team to see that season's roster.
    </p>
  </div>
</template>
