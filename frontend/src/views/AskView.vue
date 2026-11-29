<script setup lang="ts">
import { ArrowUp, Sparkles, Trash2, X } from '@lucide/vue'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import StateMessage from '@/components/ui/StateMessage.vue'
import { type AskContext, type Exchange, useAiStore } from '@/stores/ai'
import { useGameStore, usePlayerStore, useTeamStore } from '@/stores/details'

const route = useRoute()
const router = useRouter()
const ai = useAiStore()
const games = useGameStore()
const players = usePlayerStore()
const teams = useTeamStore()
onMounted(() => void ai.loadStatus())

// --------------------------------------------------------------- context

const id = (key: string) => {
  const value = route.query[key]
  return typeof value === 'string' && /^\d{1,12}$/.test(value) ? value : undefined
}
const context = computed<AskContext | null>(() => {
  const gameId = id('game')
  const playerId = id('player')
  const teamId = id('team')
  if (gameId) {
    const game = games.get(gameId).data?.game
    return { gameId, label: game ? `${game.away.team.abbreviation} @ ${game.home.team.abbreviation}` : 'this game' }
  }
  if (playerId) return { playerId, label: players.get(playerId).data?.profile.name ?? 'this player' }
  if (teamId) return { teamId, label: teams.get(teamId).data?.team.displayName ?? 'this team' }
  return null
})
// Load the subject so the chip can show its name.
watch(
  () => [id('game'), id('player'), id('team')] as const,
  ([gameId, playerId, teamId]) => {
    if (gameId && !games.get(gameId).data) void games.load(gameId)
    if (playerId && !players.get(playerId).data) void players.load(playerId)
    if (teamId && !teams.get(teamId).data) void teams.load(teamId)
  },
  { immediate: true },
)
const clearContext = () => void router.replace({ query: {} })

const GAME_SUGGESTIONS = {
  pre: ['How do these teams compare this season?', 'Which players should I watch?', 'How have both teams been playing lately?'],
  in: ['Who is playing best so far?', 'Which team is shooting better?', 'How has the score swung by quarter?'],
  post: ['Who was the best player in this game?', 'How was this game won?', 'Which team shot better?'],
} as const

const suggestions = computed(() => {
  if (context.value?.gameId) {
    const state = games.get(context.value.gameId).data?.game.status.state
    return GAME_SUGGESTIONS[state === 'in' || state === 'post' ? state : 'pre']
  }
  if (context.value?.playerId)
    return ['How has he played in his last five games?', 'Is he better than his career averages this season?']
  if (context.value?.teamId) return ['How is this team doing this season?', 'Who do they play next?', 'Who is on their roster?']
  return [
    'Who leads the league in scoring?',
    'Which teams are on a winning streak?',
    'Who are the best rebounders this season?',
    'What happened in last night’s games?',
  ]
})

// ---------------------------------------------------------------- asking

const draft = ref('')
const input = ref<HTMLTextAreaElement | null>(null)
const list = ref<HTMLElement | null>(null)
const thinking = computed(() => ai.conversation.some((e) => e.status === 'thinking'))
const canSend = computed(() => draft.value.trim().length >= 3 && !thinking.value)

async function send(text = draft.value) {
  const question = text.trim()
  if (question.length < 3 || thinking.value) return
  draft.value = ''
  const pending = ai.ask(question, context.value)
  await scrollToEnd()
  await pending
  await scrollToEnd()
}

async function scrollToEnd() {
  await nextTick()
  list.value?.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'end' })
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    void send()
  }
}

function failure(exchange: Exchange): string {
  const error = exchange.error
  if (!error) return ''
  if (error.kind === 'rate_limited')
    return `You're asking quickly. Try again in ${error.retryAfter ?? 60} seconds.`
  if (error.kind === 'unavailable') return 'AI is not set up on this server.'
  if (error.kind === 'offline') return 'You are offline.'
  return error.message || 'Something went wrong.'
}
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="eyebrow flex items-center gap-1.5 text-accent"><Sparkles class="size-3.5" /> AI</p>
        <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">
          Ask Courtside
        </h1>
        <p class="mt-2 text-sm text-ink-muted">
          Answers come from this season's standings, league leaders and recent games{{
            context ? ', plus the page you came from' : ''
          }}.
        </p>
      </div>
      <button
        v-if="ai.conversation.length"
        type="button"
        class="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-ink-muted transition hover:bg-surface hover:text-ink"
        @click="ai.clear()"
      >
        <Trash2 class="size-4" /> Clear
      </button>
    </header>

    <StateMessage
      v-if="ai.status && !ai.enabled"
      class="mt-6"
      :icon="Sparkles"
      title="AI isn't set up"
      body="Add a free Gemini or Groq API key to the server to turn on recaps and questions (see the README)."
    />

    <template v-else>
      <ol ref="list" class="mt-6 space-y-5" aria-live="polite">
        <li v-for="exchange in ai.conversation" :key="exchange.id" class="space-y-2" data-testid="exchange">
          <div class="flex justify-end">
            <div class="max-w-[85%] rounded-2xl rounded-br-md bg-accent/15 px-4 py-2.5">
              <p v-if="exchange.context" class="mb-1 text-[11px] font-semibold text-accent">About {{ exchange.context.label }}</p>
              <p class="whitespace-pre-line">{{ exchange.question }}</p>
            </div>
          </div>
          <div class="flex gap-3">
            <span class="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-accent" aria-hidden="true">
              <Sparkles class="size-4" />
            </span>
            <div class="glass min-w-0 flex-1 rounded-2xl rounded-tl-md px-4 py-3">
              <p v-if="exchange.status === 'thinking'" class="flex items-center gap-1 py-1 text-ink-muted" aria-label="Thinking">
                <span v-for="n in 3" :key="n" class="size-1.5 animate-bounce rounded-full bg-current" :style="{ animationDelay: `${n * 120}ms` }" />
              </p>
              <p v-else-if="exchange.status === 'answered'" class="leading-relaxed whitespace-pre-line" data-testid="answer">
                {{ exchange.answer }}
              </p>
              <p v-else class="text-sm text-live">{{ failure(exchange) }}</p>
              <p v-if="exchange.status === 'answered' && exchange.sources?.length" class="mt-2 text-[11px] text-ink-dim">
                From {{ exchange.sources.join(', ') }} · {{ exchange.model }} · AI can make mistakes
              </p>
            </div>
          </div>
        </li>
      </ol>

      <div class="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] mt-6 lg:bottom-6">
        <div v-if="!ai.conversation.length" class="mb-3 flex flex-wrap gap-2" data-testid="suggestions">
          <button
            v-for="text in suggestions"
            :key="text"
            type="button"
            class="rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-ink-muted transition hover:border-accent/40 hover:text-ink"
            @click="send(text)"
          >
            {{ text }}
          </button>
        </div>

        <form class="glass-bar flex items-end gap-2 rounded-2xl border border-line p-2 shadow-xl" @submit.prevent="send()">
          <div class="min-w-0 flex-1">
            <span
              v-if="context"
              class="ml-2 mt-1 inline-flex items-center gap-1 rounded-full bg-accent/15 py-0.5 pr-1 pl-2.5 text-xs font-semibold text-accent"
              data-testid="ask-context"
            >
              About {{ context.label }}
              <button type="button" class="grid size-4 place-items-center rounded-full hover:bg-accent/20" aria-label="Ask about everything instead" @click="clearContext">
                <X class="size-3" />
              </button>
            </span>
            <textarea
              ref="input"
              v-model="draft"
              rows="1"
              maxlength="300"
              placeholder="Ask about players, teams or games…"
              class="block max-h-32 w-full resize-none bg-transparent px-2 py-2 outline-none placeholder:text-ink-dim [field-sizing:content]"
              aria-label="Your question"
              data-testid="ask-input"
              @keydown="onKeydown"
            />
          </div>
          <button
            type="submit"
            class="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-ink transition disabled:opacity-40"
            :disabled="!canSend"
            aria-label="Ask"
          >
            <ArrowUp class="size-5" />
          </button>
        </form>
      </div>
    </template>
  </div>
</template>
