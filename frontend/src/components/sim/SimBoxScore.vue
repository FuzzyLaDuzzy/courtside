<script setup lang="ts">
import { computed } from 'vue'
import type { TeamRef } from '@/api/types'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import type { BoxLine } from '@/sim/game'

const props = defineProps<{ lines: BoxLine[]; team: TeamRef }>()

const rows = computed(() => [...props.lines].filter((l) => l.min > 0 || l.pts > 0).sort((a, b) => b.min - a.min))
const totals = computed(() =>
  props.lines.reduce(
    (t, l) => ({
      pts: t.pts + l.pts,
      reb: t.reb + l.reb,
      ast: t.ast + l.ast,
      stl: t.stl + l.stl,
      blk: t.blk + l.blk,
      tov: t.tov + l.tov,
      fgm: t.fgm + l.fgm,
      fga: t.fga + l.fga,
      tpm: t.tpm + l.tpm,
      tpa: t.tpa + l.tpa,
      ftm: t.ftm + l.ftm,
      fta: t.fta + l.fta,
    }),
    { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0 },
  ),
)
const pct = (made: number, attempts: number) => (attempts ? `${((made / attempts) * 100).toFixed(1)}%` : '–')
const linkable = (id: string) => /^\d+$/.test(id)
</script>

<template>
  <div>
    <h3 class="mb-2 flex items-center gap-2 font-semibold"><TeamLogo :team="team" :size="22" /> {{ team.displayName }}</h3>
    <div class="-mx-4 overflow-x-auto scroll-fade-x sm:mx-0">
      <table class="w-full min-w-[520px] text-sm whitespace-nowrap tabular" data-testid="sim-box">
        <caption class="sr-only">{{ team.displayName }} simulated box score</caption>
        <thead>
          <tr class="text-[11px] text-ink-dim uppercase">
            <th scope="col" class="py-2 pl-4 text-left font-semibold sm:pl-0">Player</th>
            <th v-for="h in ['MIN', 'PTS', 'REB', 'AST', 'STL', 'BLK', 'TO', 'FG', '3PT', 'FT']" :key="h" scope="col" class="px-1.5 py-2 text-right font-semibold last:pr-4 sm:last:pr-0">
              {{ h }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in rows" :key="l.id" class="border-t border-line">
            <th scope="row" class="py-1.5 pl-4 text-left font-semibold sm:pl-0">
              <RouterLink v-if="linkable(l.id)" :to="`/player/${l.id}`" class="hover:text-accent">{{ l.shortName }}</RouterLink>
              <span v-else>{{ l.shortName }}</span>
              <span v-if="l.position" class="ml-1 text-xs font-normal text-ink-dim">{{ l.position }}</span>
            </th>
            <td class="px-1.5 text-right text-ink-muted">{{ l.min }}</td>
            <td class="px-1.5 text-right font-semibold">{{ l.pts }}</td>
            <td class="px-1.5 text-right">{{ l.reb }}</td>
            <td class="px-1.5 text-right">{{ l.ast }}</td>
            <td class="px-1.5 text-right">{{ l.stl }}</td>
            <td class="px-1.5 text-right">{{ l.blk }}</td>
            <td class="px-1.5 text-right">{{ l.tov }}</td>
            <td class="px-1.5 text-right text-ink-muted">{{ l.fgm }}-{{ l.fga }}</td>
            <td class="px-1.5 text-right text-ink-muted">{{ l.tpm }}-{{ l.tpa }}</td>
            <td class="px-1.5 pr-4 text-right text-ink-muted sm:pr-0">{{ l.ftm }}-{{ l.fta }}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr class="border-t border-line-strong font-semibold">
            <th scope="row" class="py-1.5 pl-4 text-left sm:pl-0">Team</th>
            <td class="px-1.5" />
            <td class="px-1.5 text-right">{{ totals.pts }}</td>
            <td class="px-1.5 text-right">{{ totals.reb }}</td>
            <td class="px-1.5 text-right">{{ totals.ast }}</td>
            <td class="px-1.5 text-right">{{ totals.stl }}</td>
            <td class="px-1.5 text-right">{{ totals.blk }}</td>
            <td class="px-1.5 text-right">{{ totals.tov }}</td>
            <td class="px-1.5 text-right">{{ totals.fgm }}-{{ totals.fga }}</td>
            <td class="px-1.5 text-right">{{ totals.tpm }}-{{ totals.tpa }}</td>
            <td class="px-1.5 pr-4 text-right sm:pr-0">{{ totals.ftm }}-{{ totals.fta }}</td>
          </tr>
        </tfoot>
      </table>
    </div>
    <p class="mt-2 text-xs text-ink-muted">
      FG {{ pct(totals.fgm, totals.fga) }} · 3PT {{ pct(totals.tpm, totals.tpa) }} · FT {{ pct(totals.ftm, totals.fta) }}
    </p>
  </div>
</template>
