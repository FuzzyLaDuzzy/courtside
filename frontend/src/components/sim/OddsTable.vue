<script setup lang="ts">
import { ArrowDown, ArrowUp } from '@lucide/vue'
import { computed } from 'vue'
import type { TeamRef } from '@/api/types'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { deltaPoints, fmtChance, fmtDelta, fmtRecord } from '@/lib/sim'
import type { TeamOdds } from '@/sim/season'

const props = defineProps<{
  conference: string
  teams: TeamOdds[]
  refs: Map<string, TeamRef>
  /** Odds before your "what if" picks; shown as changes when given. */
  baseline?: Map<string, TeamOdds> | null
  selected?: string | null
}>()
defineEmits<{ select: [teamId: string] }>()

const COLUMNS = [
  { key: 'top6', label: 'Top 6', title: 'Finish 1st to 6th: straight into the playoffs', cls: 'hidden @lg:table-cell' },
  { key: 'playoffs', label: 'Playoffs', title: 'Make the playoffs (top 6, or through the play-in)', cls: '' },
  { key: 'finals', label: 'Finals', title: 'Reach the NBA Finals', cls: 'hidden @2xl:table-cell' },
  { key: 'title', label: 'Title', title: 'Win the championship', cls: '' },
] as const

const rows = computed(() =>
  [...props.teams]
    .sort((a, b) => b.projectedWins - a.projectedWins || b.playoffs - a.playoffs)
    .map((odds) => {
      const before = props.baseline?.get(odds.id)
      const deltas = Object.fromEntries(
        COLUMNS.map((c) => [c.key, before ? deltaPoints(odds[c.key], before[c.key]) : null]),
      ) as Record<(typeof COLUMNS)[number]['key'], number | null>
      const likeliest = odds.seeds.reduce((best, p, i, all) => (p > all[best]! ? i : best), 0)
      return { odds, team: props.refs.get(odds.id)!, deltas, likeliest }
    })
    .filter((row) => row.team),
)

/** Sequential scale for the seed strip: one hue, stronger with probability (square root, so small chances still show). */
const cellStyle = (p: number) => ({
  backgroundColor: p > 0 ? `color-mix(in srgb, var(--c-accent) ${Math.round(Math.sqrt(p) * 100)}%, transparent)` : undefined,
})
</script>

<template>
  <div class="@container -mx-4 overflow-x-auto scroll-fade-x sm:mx-0">
    <table class="w-full text-sm tabular" :data-testid="`odds-${conference.toLowerCase()}`">
      <caption class="sr-only">{{ conference }} playoff odds</caption>
      <thead>
        <tr class="text-[11px] text-ink-dim uppercase">
          <th scope="col" class="w-8 py-2 pl-4 text-left font-semibold sm:pl-0">#</th>
          <th scope="col" class="py-2 text-left font-semibold">Team</th>
          <th scope="col" class="hidden px-1.5 py-2 text-right font-semibold @md:table-cell">Now</th>
          <th scope="col" class="px-1.5 py-2 text-right font-semibold" title="Average final record in the simulations">Proj.</th>
          <th v-for="c in COLUMNS" :key="c.key" scope="col" class="px-1.5 py-2 text-right font-semibold" :class="c.cls" :title="c.title">
            {{ c.label }}
          </th>
          <th scope="col" class="hidden py-2 pr-4 pl-3 text-left font-semibold @3xl:table-cell sm:pr-0">Seed chances 1–15</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(row, i) in rows"
          :key="row.odds.id"
          class="border-t border-line transition-colors hover:bg-row-hover"
          :class="[selected === row.odds.id ? 'bg-accent/8' : '', i === 6 || i === 10 ? 'border-t-line-strong' : '']"
          data-testid="odds-row"
        >
          <td class="py-2 pl-4 text-ink-dim sm:pl-0">{{ i + 1 }}</td>
          <td class="py-1.5">
            <button
              type="button"
              class="flex items-center gap-2.5 rounded-lg py-0.5 pr-2 text-left font-semibold hover:text-accent"
              :aria-pressed="selected === row.odds.id"
              :title="`Pick ${row.team.displayName} results`"
              @click="$emit('select', row.odds.id)"
            >
              <TeamLogo :team="row.team" :size="24" />
              <span class="@md:hidden">{{ row.team.abbreviation }}</span>
              <span class="hidden @md:inline">{{ row.team.name }}</span>
            </button>
          </td>
          <td class="hidden px-1.5 text-right text-ink-muted @md:table-cell">{{ row.odds.wins }}-{{ row.odds.losses }}</td>
          <td class="px-1.5 text-right font-semibold">{{ fmtRecord(row.odds.projectedWins, row.odds.projectedLosses) }}</td>
          <td v-for="c in COLUMNS" :key="c.key" class="px-1.5 text-right" :class="c.cls">
            <div class="ml-auto flex w-14 flex-col items-end gap-1">
              <span class="flex items-center gap-1">
                <span
                  v-if="row.deltas[c.key]"
                  class="inline-flex items-center text-[10px] font-semibold"
                  :class="row.deltas[c.key]! > 0 ? 'text-win' : 'text-live'"
                  :aria-label="`${fmtDelta(row.deltas[c.key]!)} points`"
                >
                  <component :is="row.deltas[c.key]! > 0 ? ArrowUp : ArrowDown" class="size-2.5" aria-hidden="true" />{{
                    Math.abs(row.deltas[c.key]!)
                  }}
                </span>
                <span class="font-semibold" :class="row.odds[c.key] > 0 ? 'text-ink' : 'text-ink-dim'">{{ fmtChance(row.odds[c.key]) }}</span>
              </span>
              <span class="block h-1 w-full overflow-hidden rounded-full bg-line" aria-hidden="true">
                <span class="block h-full rounded-full bg-accent transition-[width] duration-500" :style="{ width: `${row.odds[c.key] * 100}%` }" />
              </span>
            </div>
          </td>
          <td class="hidden py-1.5 pr-4 pl-3 @3xl:table-cell sm:pr-0">
            <div
              class="flex items-center gap-px"
              role="img"
              :aria-label="`Most likely seed ${row.likeliest + 1} (${fmtChance(row.odds.seeds[row.likeliest])})`"
            >
              <template v-for="(p, seed) in row.odds.seeds" :key="seed">
                <span v-if="seed === 6 || seed === 10" class="w-1" aria-hidden="true" />
                <span
                  class="h-4 w-2.5 rounded-[2px] border border-line"
                  :style="cellStyle(p)"
                  :title="`Seed ${seed + 1}: ${fmtChance(p)}`"
                />
              </template>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
