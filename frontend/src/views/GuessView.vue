<script setup lang="ts">
import { ArrowDown, ArrowUp, Check, RefreshCw, Share2, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { buildUrl } from '@/api/client'
import type { GuessPlayer } from '@/api/types'
import Headshot from '@/components/ui/Headshot.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { usePolling } from '@/composables/usePolling'
import { leagueToday } from '@/lib/dates'
import { findPlayers, GUESSES, guessRecord, hints, isOver, shareText } from '@/lib/guess'
import { touchScreen } from '@/lib/motion'
import { highlight } from '@/lib/search'
import { useGuessStore } from '@/stores/guess'

const store = useGuessStore()

// ------------------------------------------------------------------ the game

const day = ref(leagueToday())
usePolling(() => (day.value = leagueToday()), ref(60_000)) // left open overnight: on to the next player
watch(day, (value) => void store.load(value), { immediate: true })

const entry = computed(() => store.get(day.value))
const error = computed(() => (!entry.value.data && entry.value.status === 'error' ? entry.value.error : null))
const byId = computed(() => new Map(entry.value.data?.map((p) => [p.id, p])))
const game = computed(() => store.gameOn(day.value))
const answer = computed(() => (game.value ? byId.value.get(game.value.answer)! : null))
const rows = computed(() =>
  (game.value?.guesses ?? []).map((id) => {
    const player = byId.value.get(id)!
    return { player, hints: hints(player, answer.value!) }
  }),
)
const over = computed(() => isOver(game.value ?? undefined))
const won = computed(() => over.value && rows.value.at(-1)?.player.id === answer.value?.id)
const left = computed(() => GUESSES - rows.value.length)
const record = computed(() => guessRecord(store.games, day.value))

// ------------------------------------------------------------ typing a name

const input = ref<HTMLInputElement | null>(null)
const card = ref<HTMLElement | null>(null)
const query = ref('')
const options = computed(() => findPlayers((entry.value.data ?? []).filter((p) => !game.value?.guesses.includes(p.id)), query.value))
const active = ref(0)
watch(options, () => (active.value = 0))

async function choose(player: GuessPlayer | undefined) {
  if (!player) return
  store.guess(day.value, player.id)
  query.value = ''
  if (over.value) {
    await nextTick()
    card.value?.focus()
  } else if (touchScreen) input.value?.blur() // the keyboard would cover the hints
}

function onKeydown(event: KeyboardEvent) {
  const count = options.value.length
  if (event.key === 'Enter') void choose(options.value[active.value])
  else if (event.key === 'Escape') query.value = ''
  else if (count && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault()
    active.value = (active.value + (event.key === 'ArrowDown' ? 1 : count - 1)) % count
  }
}

// ------------------------------------------------------------------ sharing

const shareLabel = ref('Share')

async function share() {
  // The site's address: inside the Android app the page's own is the phone's.
  const url = new URL('/guess', buildUrl('/')).href
  const text = shareText(day.value, rows.value.map((row) => row.hints), won.value, url)
  try {
    if (touchScreen && navigator.share) return await navigator.share({ text })
    await navigator.clipboard.writeText(text)
    shareLabel.value = 'Copied'
  } catch (reason) {
    if ((reason as Error).name === 'AbortError') return // closed without sharing
    shareLabel.value = "Couldn't share"
  }
  setTimeout(() => (shareLabel.value = 'Share'), 2500)
}

const TILE = { right: 'bg-[#3ddc97] text-[#07080f]', close: 'bg-[#ffc94d] text-[#07080f]', wrong: 'bg-surface-2 text-ink' }
const GRID = 'grid grid-cols-4 gap-1.5 sm:grid-cols-[minmax(0,1fr)_repeat(4,5rem)] sm:items-center'
</script>

<template>
  <div>
    <header>
      <p class="eyebrow text-accent">A new one every day</p>
      <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">Guess the player</h1>
    </header>

    <StateMessage
      v-if="error"
      class="mt-6"
      :icon="error.kind === 'offline' ? WifiOff : TriangleAlert"
      :title="error.kind === 'offline' ? 'You\'re offline' : 'Couldn\'t load the players'"
      :body="error.kind === 'offline' ? 'Today\'s player will load when you reconnect.' : 'The data provider may be having trouble. Try again in a moment.'"
      tone="error"
    >
      <UiButton variant="primary" @click="store.load(day, { fresh: true })"><RefreshCw class="size-4" /> Try again</UiButton>
    </StateMessage>

    <!-- On phones the box comes first, so the names fit above the keyboard. -->
    <div v-else class="mt-5 grid max-w-5xl grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem] lg:grid-rows-[auto_1fr] lg:gap-x-8">
      <div v-if="!over" class="relative">
        <input
          ref="input"
          v-model="query"
          type="search"
          role="combobox"
          aria-label="Guess a player"
          aria-autocomplete="list"
          aria-controls="guess-options"
          :aria-expanded="options.length > 0"
          :aria-activedescendant="options.length ? `guess-${options[active]?.id}` : undefined"
          :disabled="!game"
          placeholder="Type a player's name"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          enterkeyhint="done"
          class="glass w-full rounded-2xl px-5 py-4 text-lg font-medium outline-none placeholder:text-ink-dim focus:border-accent [&::-webkit-search-cancel-button]:hidden"
          @keydown="onKeydown"
        />
        <div v-if="query.trim()" class="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-line-strong bg-canvas-raised p-1.5 shadow-2xl">
          <ul v-if="options.length" id="guess-options" role="listbox" aria-label="Players">
            <!-- mousedown would take the focus (and a phone's keyboard) away from the box -->
            <li
              v-for="(player, i) in options"
              :id="`guess-${player.id}`"
              :key="player.id"
              role="option"
              :aria-selected="i === active"
              class="flex min-h-11 cursor-pointer items-center rounded-xl px-3.5 font-semibold"
              :class="i === active ? 'bg-surface-2' : ''"
              @mousedown.prevent
              @mousemove="active = i"
              @click="choose(player)"
            >
              <span>
                <template v-for="(part, n) in highlight(player.name, query)" :key="n">
                  <mark v-if="part.match" class="bg-transparent text-accent">{{ part.text }}</mark>
                  <template v-else>{{ part.text }}</template>
                </template>
              </span>
            </li>
          </ul>
          <p v-else class="px-3.5 py-2.5 text-sm text-ink-muted">No player by that name left to guess this season.</p>
        </div>
      </div>

      <section
        ref="card"
        :aria-label="over ? answer?.name : 'Today\'s player'"
        tabindex="-1"
        class="overflow-hidden rounded-2xl bg-accent text-accent-ink outline-none lg:col-start-2 lg:row-span-2 lg:row-start-1"
      >
        <div class="flex items-end justify-between gap-2 px-5 pt-5 lg:flex-col-reverse lg:items-center lg:gap-4">
          <div class="self-center pb-5 lg:w-full">
            <template v-if="over && answer">
              <RouterLink :to="{ name: 'player', params: { id: answer.id } }" class="font-display text-3xl leading-none font-extrabold hover:underline">{{ answer.name }}</RouterLink>
              <p class="mt-2 font-semibold">{{ won ? `You got it in ${rows.length}` : 'Out of guesses' }}</p>
            </template>
            <template v-else>
              <p class="font-display text-3xl leading-none font-extrabold">Who is it?</p>
              <p class="mt-2 font-semibold">{{ left }} {{ left === 1 ? 'guess' : 'guesses' }} left</p>
            </template>
          </div>
          <div class="relative h-[120px] w-[150px] shrink-0 sm:h-[168px] sm:w-[232px]">
            <!-- Until it's over, neither the picture nor its initials give the name away. -->
            <div v-if="answer" class="absolute right-0 bottom-0 origin-bottom-right transition-[filter] duration-700 max-sm:scale-70" :class="over ? '' : 'brightness-0'">
              <Headshot :src="answer.headshot" :name="over ? answer.name : ''" :size="168" />
            </div>
          </div>
        </div>

        <div v-if="over" class="border-t border-current/20 px-5 py-4">
          <dl class="grid grid-cols-3" data-testid="guess-record">
            <div v-for="[label, value] in [['Played', record.played], ['Won', record.won], ['In a row', record.streak]]" :key="label">
              <dt class="text-xs font-semibold">{{ label }}</dt>
              <dd class="font-display text-3xl leading-tight font-extrabold tabular">{{ value }}</dd>
            </div>
          </dl>
          <button
            type="button"
            class="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-current/40 px-4 font-semibold transition hover:bg-current/10"
            @click="share"
          >
            <Share2 class="size-4" aria-hidden="true" /> {{ shareLabel }}
          </button>
        </div>
      </section>

      <div class="lg:col-start-1">
        <div v-if="rows.length" :class="GRID" class="mb-1.5 text-center text-xs font-semibold text-ink-muted" aria-hidden="true">
          <span class="text-left max-sm:hidden" />
          <span v-for="hint in rows[0]!.hints" :key="hint.key" class="capitalize">{{ hint.key }}</span>
        </div>
        <ol class="space-y-3 sm:space-y-1.5">
          <li v-for="row in [...rows].reverse()" :key="row.player.id" :class="GRID" data-testid="guess">
            <p class="col-span-4 leading-tight font-semibold sm:col-span-1 sm:pr-2">{{ row.player.name }}</p>
            <ul class="contents">
              <li
                v-for="(hint, i) in row.hints"
                :key="hint.key"
                class="rise flex h-12 items-center justify-center gap-1 rounded-xl font-display text-xl font-bold tabular"
                :class="TILE[hint.match]"
                :style="{ '--i': i }"
              >
                <span class="sr-only">{{ hint.label }}</span>
                <span aria-hidden="true">{{ hint.value }}</span>
                <Check v-if="hint.match === 'right'" class="size-4" aria-hidden="true" />
                <ArrowUp v-else-if="hint.way === 'up'" class="size-4" aria-hidden="true" />
                <ArrowDown v-else-if="hint.way === 'down'" class="size-4" aria-hidden="true" />
              </li>
            </ul>
          </li>
        </ol>
        <p class="mt-4 text-sm text-ink-muted">
          Green is right. Yellow is close: the same conference, or within 2 inches or 2 years. Arrows point towards the player, who is one of the 150 with the most minutes
          this season.
        </p>
      </div>
    </div>

    <p class="sr-only" role="status">{{ rows.length ? [rows.at(-1)!.player.name, ...rows.at(-1)!.hints.map((h) => h.label)].join('. ') : '' }}</p>
  </div>
</template>
