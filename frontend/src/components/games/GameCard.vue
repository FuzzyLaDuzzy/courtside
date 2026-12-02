<script setup lang="ts">
import { Flame, Star, Zap } from '@lucide/vue'
import { computed } from 'vue'
import type { GameRating, GameSummary, GameTeam } from '@/api/types'
import Headshot from '@/components/ui/Headshot.vue'
import ScoreNumber from '@/components/ui/ScoreNumber.vue'
import StatusPill from '@/components/ui/StatusPill.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { matchupAccents } from '@/lib/colors'
import { cardFlair } from '@/lib/flow'
import { gameStatusView } from '@/lib/gameStatus'
import { useSettingsStore } from '@/stores/settings'

const props = defineProps<{
  game: GameSummary
  leagueDay: string
  compact?: boolean
  favorite?: boolean
  /** How exciting it is: a badge for a great finished game, a run or a close finish while live. */
  rating?: GameRating | null
}>()

const settings = useSettingsStore()

const status = computed(() => gameStatusView(props.game, props.leagueDay))
const sides = computed(() => [props.game.away, props.game.home] as const)
const started = computed(() => props.game.status.state === 'in' || props.game.status.state === 'post')
const accents = computed(() => matchupAccents(props.game.away.team, props.game.home.team, settings.theme))
const wash = computed(
  () =>
    `linear-gradient(100deg, ${accents.value.away}2e 0%, transparent 38%, transparent 62%, ${accents.value.home}2e 100%)`,
)
const leaders = computed(() => (started.value ? sides.value.filter((s) => s.leader) : []))
const flair = computed(() => cardFlair(props.game, props.rating))
const footerInfo = computed(() => [props.game.broadcast, props.game.venue].filter(Boolean).join(' · '))

const isLoser = (side: GameTeam) => side.winner === false
const ariaLabel = computed(() => {
  const { away, home } = props.game
  const scoreline = started.value
    ? `${away.team.displayName} ${away.score ?? 0}, ${home.team.displayName} ${home.score ?? 0}`
    : `${away.team.displayName} at ${home.team.displayName}`
  const extra = flair.value ? ` ${flair.value.label}${flair.value.kind === 'rating' ? `, rated ${flair.value.score.toFixed(1)} out of 10` : ''}.` : ''
  return `${scoreline}. ${status.value.label}.${extra}`
})
</script>

<template>
  <RouterLink
    :to="{ name: 'game', params: { id: game.id } }"
    class="glass lift group relative block overflow-hidden rounded-2xl"
    :data-morph="`game:${game.id}`"
    :aria-label="ariaLabel"
    data-testid="game-card"
  >
    <div class="pointer-events-none absolute inset-0" :style="{ background: wash }" aria-hidden="true" />

    <div class="relative" :class="compact ? 'p-3.5' : 'p-4'">
      <div class="flex items-center justify-between gap-3">
        <span class="flex items-center gap-2">
          <StatusPill :status="status" />
          <Star v-if="favorite" class="size-4 fill-accent text-accent" aria-label="Favorite" data-testid="favorite-marker" />
        </span>
        <span
          v-if="flair"
          class="inline-flex shrink-0 items-center gap-1 rounded-full bg-hot/12 px-2 py-0.5 text-[11px] font-semibold text-hot"
          data-testid="game-flair"
        >
          <Zap v-if="flair.kind === 'run'" class="size-3.5" aria-hidden="true" />
          <Flame v-else class="size-3.5" aria-hidden="true" />
          {{ flair.label }}
          <span v-if="flair.kind === 'rating'" class="tabular">{{ flair.score.toFixed(1) }}</span>
        </span>
        <span v-else-if="game.note" class="truncate text-[11px] font-medium text-ink-muted">{{ game.note }}</span>
      </div>

      <ul class="space-y-2" :class="compact ? 'mt-2.5' : 'mt-3.5'">
        <li v-for="side in sides" :key="side.homeAway" class="flex items-center gap-3">
          <span class="h-8 w-[3px] shrink-0 rounded-full" :style="{ background: accents[side.homeAway] }" />
          <TeamLogo :team="side.team" :size="compact ? 30 : 38" />
          <div class="min-w-0 flex-1">
            <div class="flex items-baseline gap-2">
              <span
                class="font-display text-xl leading-none font-bold tracking-tight"
                :class="isLoser(side) ? 'text-ink-muted' : 'text-ink'"
              >
                {{ side.team.abbreviation }}
              </span>
              <span class="truncate text-sm text-ink-muted">{{ side.team.name }}</span>
            </div>
            <div v-if="side.record" class="mt-0.5 text-xs text-ink-dim tabular">{{ side.record }}</div>
          </div>
          <span
            v-if="started"
            class="font-display leading-none font-extrabold tabular"
            :class="[compact ? 'text-3xl' : 'text-[2.5rem]', isLoser(side) ? 'text-ink-dim' : 'text-ink']"
          >
            <ScoreNumber :value="side.score" />
          </span>
          <span
            v-if="started"
            class="w-2 text-accent"
            :class="side.winner ? 'opacity-100' : 'opacity-0'"
            aria-hidden="true"
          >
            <svg viewBox="0 0 8 12" class="h-3 w-2 fill-current"><path d="M8 0v12L0 6z" /></svg>
          </span>
        </li>
      </ul>

      <div
        v-if="leaders.length || footerInfo"
        class="flex items-center justify-between gap-3 border-t border-line text-xs"
        :class="compact ? 'mt-2.5 pt-2.5' : 'mt-3.5 pt-3'"
      >
        <template v-if="leaders.length">
          <div
            v-for="side in leaders"
            :key="side.homeAway"
            class="flex min-w-0 items-center gap-2"
            :class="side.homeAway === 'home' ? 'flex-row-reverse text-right' : ''"
          >
            <Headshot
              :src="side.leader!.headshot"
              :name="side.leader!.name"
              :size="compact ? 24 : 28"
              :color="accents[side.homeAway]"
            />
            <div class="min-w-0 leading-tight">
              <div class="truncate font-medium text-ink">{{ side.leader!.shortName }}</div>
              <div class="text-ink-muted tabular">
                <span class="font-semibold text-ink">{{ side.leader!.value }}</span> {{ side.leader!.stat }}
              </div>
            </div>
          </div>
        </template>
        <span v-else class="truncate text-ink-muted">{{ footerInfo }}</span>
      </div>
    </div>
  </RouterLink>
</template>
