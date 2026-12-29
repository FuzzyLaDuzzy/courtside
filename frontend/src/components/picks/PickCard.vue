<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed } from 'vue'
import type { GameSummary } from '@/api/types'
import StatusPill from '@/components/ui/StatusPill.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { gameStatusView } from '@/lib/gameStatus'
import { modelSide, type Pick } from '@/lib/picks'
import { fmtChance } from '@/lib/sim'
import type { Winner } from '@/sim/season'

const props = defineProps<{ game: GameSummary; leagueDay: string; pick?: Pick; open: boolean }>()
const emit = defineEmits<{ pick: [side: Winner] }>()

const status = computed(() => gameStatusView(props.game, props.leagueDay))
const started = computed(() => props.game.status.state === 'in' || props.game.status.state === 'post')
const right = (side: Winner) => props.pick?.winner === side

/** The model's word: only next to a pick, so it doesn't lead you. */
const model = computed(() => {
  const chance = props.pick?.model
  if (chance == null) return null
  const side = modelSide(chance)
  return { side, text: `${props.game[side].team.abbreviation} ${fmtChance(side === 'home' ? chance : 1 - chance)}` }
})

const line = computed(() => {
  const { pick, open, game } = props
  if (!pick) {
    if (open) return 'Who wins?'
    return started.value ? 'No pick' : status.value.tone === 'alert' ? "Doesn't count" : 'Picks are closed'
  }
  const agree = model.value?.side === pick.side
  if (pick.winner) {
    const you = pick.winner === pick.side
    if (!model.value) return you ? 'You were right' : 'You missed this one'
    if (you) return agree ? 'You were right, and so was the model' : "You were right, the model wasn't"
    return agree ? 'You and the model both missed' : 'The model was right this time'
  }
  if (!model.value) return open ? 'You can change it until tip-off' : `You: ${game[pick.side].team.abbreviation}`
  return agree ? `The model agrees: ${model.value.text}` : `The model says ${model.value.text}`
})

const sides = computed(() =>
  (['away', 'home'] as const).map((side) => {
    const picked = props.pick?.side === side
    return {
      side,
      ...props.game[side],
      picked,
      look: !picked
        ? 'border-line bg-surface enabled:hover:bg-surface-2'
        : !props.pick!.winner
          ? 'border-accent bg-accent/15'
          : right(side)
            ? 'border-win/50 bg-win/15'
            : 'border-live/50 bg-live/15',
    }
  }),
)
</script>

<template>
  <article class="glass rounded-2xl p-3.5" data-testid="pick-card">
    <div class="flex items-center justify-between gap-3">
      <StatusPill :status="status" />
      <RouterLink
        :to="{ name: 'game', params: { id: game.id } }"
        class="inline-flex items-center text-xs text-ink-muted transition hover:text-ink"
        :aria-label="`Game page: ${game.away.team.displayName} at ${game.home.team.displayName}`"
      >
        Game <ChevronRight class="size-3.5" aria-hidden="true" />
      </RouterLink>
    </div>
    <div class="mt-3 grid grid-cols-2 gap-2" role="group" :aria-label="`${game.away.team.displayName} at ${game.home.team.displayName}`">
      <button
        v-for="s in sides"
        :key="s.side"
        type="button"
        class="flex min-w-0 items-center gap-2.5 rounded-xl border p-2.5 text-left transition"
        :class="s.look"
        :disabled="!open"
        :aria-pressed="s.picked"
        :aria-label="s.team.displayName"
        @click="emit('pick', s.side)"
      >
        <TeamLogo :team="s.team" :size="36" :morph="false" />
        <span class="min-w-0">
          <span class="block font-display text-xl leading-none font-bold tracking-tight">{{ s.team.abbreviation }}</span>
          <span v-if="!started" class="mt-1 block text-xs whitespace-nowrap text-ink-muted tabular">{{ s.record ?? s.team.name }}</span>
        </span>
        <span v-if="started" class="ml-auto font-display text-2xl leading-none font-extrabold tabular">{{ s.score }}</span>
      </button>
    </div>
    <p class="mt-3 text-sm text-ink-muted" aria-live="polite" data-testid="pick-line">{{ line }}</p>
  </article>
</template>
