<script setup lang="ts">
import { ArrowDown, ArrowUp } from '@lucide/vue'
import { computed, ref } from 'vue'
import type { SimPlayer } from '@/api/types'
import Headshot from '@/components/ui/Headshot.vue'
import { fmtNum } from '@/lib/stats'

/** Every player's per-game averages for a season; click a column to sort by it. */
const props = defineProps<{ players: SimPlayer[]; accent: string }>()

type Key = 'games' | 'minutes' | 'points' | 'reb' | 'ast' | 'stl' | 'blk' | 'tov' | 'fgPct' | 'tpPct' | 'ftPct'
interface Column {
  key: Key
  label: string
  title: string
  cls: string
  value: (p: SimPlayer) => number | null
  format: (p: SimPlayer) => string
}

const pct = (made: number, attempts: number) => (attempts > 0 ? (made / attempts) * 100 : null)
const avg = (field: 'minutes' | 'points' | 'reb' | 'ast' | 'stl' | 'blk' | 'tov'): Pick<Column, 'value' | 'format'> => ({
  value: (p) => p[field],
  format: (p) => fmtNum(p[field], 1),
})
const shooting = (made: 'fgm' | 'tpm' | 'ftm', attempts: 'fga' | 'tpa' | 'fta'): Pick<Column, 'value' | 'format'> => ({
  value: (p) => pct(p[made], p[attempts]),
  format: (p) => fmtNum(pct(p[made], p[attempts]), 1),
})

const COLUMNS: Column[] = [
  { key: 'games', label: 'GP', title: 'Games played', cls: '', value: (p) => p.games, format: (p) => String(p.games) },
  { key: 'minutes', label: 'MIN', title: 'Minutes per game', cls: 'hidden @md:table-cell', ...avg('minutes') },
  { key: 'points', label: 'PTS', title: 'Points per game', cls: '', ...avg('points') },
  { key: 'reb', label: 'REB', title: 'Rebounds per game', cls: '', ...avg('reb') },
  { key: 'ast', label: 'AST', title: 'Assists per game', cls: '', ...avg('ast') },
  { key: 'stl', label: 'STL', title: 'Steals per game', cls: 'hidden @xl:table-cell', ...avg('stl') },
  { key: 'blk', label: 'BLK', title: 'Blocks per game', cls: 'hidden @xl:table-cell', ...avg('blk') },
  { key: 'tov', label: 'TO', title: 'Turnovers per game', cls: 'hidden @2xl:table-cell', ...avg('tov') },
  { key: 'fgPct', label: 'FG%', title: 'Field goal percentage', cls: 'hidden @lg:table-cell', ...shooting('fgm', 'fga') },
  { key: 'tpPct', label: '3P%', title: 'Three-point percentage', cls: 'hidden @2xl:table-cell', ...shooting('tpm', 'tpa') },
  { key: 'ftPct', label: 'FT%', title: 'Free throw percentage', cls: 'hidden @2xl:table-cell', ...shooting('ftm', 'fta') },
]

const sortKey = ref<Key>('points')
const descending = ref(true)
function sortBy(key: Key) {
  if (sortKey.value === key) descending.value = !descending.value
  else {
    sortKey.value = key
    descending.value = true // biggest first is what you usually want
  }
}

const rows = computed(() => {
  const column = COLUMNS.find((c) => c.key === sortKey.value)!
  const direction = descending.value ? -1 : 1
  return [...props.players].sort((a, b) => {
    const x = column.value(a)
    const y = column.value(b)
    if (x == null && y == null) return 0
    if (x == null) return 1 // no attempts: always last
    if (y == null) return -1
    return (x - y) * direction || b.minutes * b.games - a.minutes * a.games
  })
})
</script>

<template>
  <div class="@container -mx-4 overflow-x-auto scroll-fade-x sm:mx-0">
    <table class="w-full text-sm whitespace-nowrap tabular" data-testid="team-stats">
      <caption class="sr-only">Player per-game averages, sorted by {{ COLUMNS.find((c) => c.key === sortKey)!.title.toLowerCase() }}</caption>
      <thead>
        <tr class="text-[11px] text-ink-dim uppercase">
          <th scope="col" class="py-2 pl-4 text-left font-semibold sm:pl-0">Player</th>
          <th
            v-for="c in COLUMNS"
            :key="c.key"
            scope="col"
            class="py-1 text-right font-semibold last:pr-4 sm:last:pr-0"
            :class="c.cls"
            :aria-sort="sortKey === c.key ? (descending ? 'descending' : 'ascending') : 'none'"
          >
            <button
              type="button"
              class="ml-auto inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 uppercase transition hover:bg-surface-2 hover:text-ink"
              :class="sortKey === c.key ? 'text-accent' : ''"
              :title="`Sort by ${c.title.toLowerCase()}`"
              :data-testid="`sort-${c.key}`"
              @click="sortBy(c.key)"
            >
              <component :is="descending ? ArrowDown : ArrowUp" v-if="sortKey === c.key" class="size-3" aria-hidden="true" />
              {{ c.label }}
            </button>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="player in rows" :key="player.id" class="border-t border-line" data-testid="stats-player">
          <th scope="row" class="py-1.5 pl-4 text-left font-semibold sm:pl-0">
            <RouterLink :to="`/player/${player.id}`" class="flex items-center gap-2.5 hover:text-accent">
              <Headshot :src="player.headshot" :name="player.name" :size="24" :color="accent" />
              <span class="truncate">{{ player.shortName }}</span>
              <span v-if="player.position" class="hidden text-xs font-normal text-ink-dim @sm:inline">{{ player.position }}</span>
              <span
                v-if="player.traded"
                class="rounded-full border border-line px-1.5 text-[10px] font-semibold text-ink-muted"
                :title="
                  player.left
                    ? 'Traded away during the season: these are the numbers with this team'
                    : 'Joined during the season: these are the numbers with this team'
                "
                data-testid="traded-tag"
              >
                {{ player.left ? 'left' : 'joined' }}
              </span>
            </RouterLink>
          </th>
          <td
            v-for="c in COLUMNS"
            :key="c.key"
            class="px-1.5 text-right last:pr-4 sm:last:pr-0"
            :class="[c.cls, sortKey === c.key ? 'font-semibold text-ink' : c.key === 'games' || c.key === 'minutes' ? 'text-ink-muted' : '']"
          >
            {{ c.format(player) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
