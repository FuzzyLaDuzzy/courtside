<script setup lang="ts">
import { computed } from 'vue'
import type { ConferenceStandings } from '@/api/types'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { fmtNum } from '@/lib/stats'
import { fmtGamesBehind, fmtWinPct, streakTone, zone } from '@/lib/standings'

const props = defineProps<{ conference: ConferenceStandings }>()

const rows = computed(() =>
  props.conference.entries.map((entry, i, all) => {
    const z = zone(entry.seed ?? i + 1)
    const previous = all[i - 1]
    return {
      entry,
      zone: z,
      newZone: i > 0 && zone(previous?.seed ?? i) !== z,
      streak: streakTone(entry.streak),
    }
  }),
)

const ZONE_BAR = { playoff: 'bg-accent', playin: 'bg-ink-dim', out: 'bg-transparent' } as const
</script>

<template>
  <div class="@container -mx-4 overflow-x-auto scroll-fade-x sm:mx-0">
    <table class="w-full text-sm tabular" :data-testid="`standings-${conference.shortName.toLowerCase()}`">
      <caption class="sr-only">{{ conference.name }} standings</caption>
      <thead>
        <tr class="text-[11px] text-ink-dim uppercase">
          <th scope="col" class="w-9 py-2 pl-4 text-left font-semibold sm:pl-0">#</th>
          <th scope="col" class="py-2 text-left font-semibold">Team</th>
          <th scope="col" class="px-1.5 py-2 text-right font-semibold"><abbr title="Wins" class="no-underline">W</abbr></th>
          <th scope="col" class="px-1.5 py-2 text-right font-semibold"><abbr title="Losses" class="no-underline">L</abbr></th>
          <th scope="col" class="px-1.5 py-2 text-right font-semibold"><abbr title="Win percentage" class="no-underline">PCT</abbr></th>
          <th scope="col" class="px-1.5 py-2 text-right font-semibold"><abbr title="Games behind" class="no-underline">GB</abbr></th>
          <th scope="col" class="px-1.5 py-2 text-right font-semibold"><abbr title="Streak" class="no-underline">STRK</abbr></th>
          <th scope="col" class="hidden px-1.5 py-2 text-right font-semibold @xl:table-cell">Home</th>
          <th scope="col" class="hidden px-1.5 py-2 text-right font-semibold @xl:table-cell">Away</th>
          <th scope="col" class="hidden px-1.5 py-2 text-right font-semibold @2xl:table-cell">
            <abbr title="Last 10 games" class="no-underline">L10</abbr>
          </th>
          <th scope="col" class="hidden py-2 pr-4 pl-1.5 text-right font-semibold @3xl:table-cell sm:pr-0">
            <abbr title="Point differential per game" class="no-underline">Diff</abbr>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="({ entry, zone: z, newZone, streak }, i) in rows"
          :key="entry.team.id"
          class="rise group"
          :style="{ '--i': i }"
          :class="newZone ? 'border-t-2 border-line-strong' : 'border-t border-line'"
          :data-zone="z"
        >
          <td class="py-2.5 pl-4 group-hover:bg-row-hover sm:pl-0">
            <span class="flex items-center gap-2">
              <span class="h-5 w-[3px] rounded-full" :class="ZONE_BAR[z]" aria-hidden="true" />
              <span class="font-display text-base font-bold" :class="z === 'out' ? 'text-ink-dim' : 'text-ink'">
                {{ entry.seed ?? '' }}
              </span>
            </span>
          </td>
          <th scope="row" class="py-2.5 pr-2 text-left font-normal group-hover:bg-row-hover">
            <RouterLink
              :to="{ name: 'team', params: { id: entry.team.id } }"
              class="flex min-w-0 items-center gap-2.5 hover:text-accent"
            >
              <TeamLogo :team="entry.team" :size="24" />
              <span class="font-display text-base font-bold">{{ entry.team.abbreviation }}</span>
              <span class="hidden truncate text-ink-muted @md:inline">{{ entry.team.name }}</span>
              <span v-if="entry.clincher" class="text-[11px] font-semibold text-ink-dim" :title="`Clinched: ${entry.clincher}`">
                {{ entry.clincher }}
              </span>
            </RouterLink>
          </th>
          <td class="px-1.5 text-right font-semibold group-hover:bg-row-hover">{{ entry.wins }}</td>
          <td class="px-1.5 text-right font-semibold group-hover:bg-row-hover">{{ entry.losses }}</td>
          <td class="px-1.5 text-right text-ink-muted group-hover:bg-row-hover">{{ fmtWinPct(entry.winPct) }}</td>
          <td class="px-1.5 text-right text-ink-muted group-hover:bg-row-hover">{{ fmtGamesBehind(entry.gamesBehind) }}</td>
          <td
            class="px-1.5 text-right font-semibold group-hover:bg-row-hover"
            :class="streak === 'win' ? 'text-win' : streak === 'loss' ? 'text-live' : 'text-ink-muted'"
          >
            {{ entry.streak ?? '–' }}
          </td>
          <td class="hidden px-1.5 text-right text-ink-muted group-hover:bg-row-hover @xl:table-cell">{{ entry.home ?? '–' }}</td>
          <td class="hidden px-1.5 text-right text-ink-muted group-hover:bg-row-hover @xl:table-cell">{{ entry.road ?? '–' }}</td>
          <td class="hidden px-1.5 text-right text-ink-muted group-hover:bg-row-hover @2xl:table-cell">{{ entry.lastTen ?? '–' }}</td>
          <td class="hidden py-2.5 pr-4 pl-1.5 text-right text-ink-muted group-hover:bg-row-hover @3xl:table-cell sm:pr-0">
            {{ entry.differential == null ? '–' : (entry.differential > 0 ? '+' : '') + fmtNum(entry.differential) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
