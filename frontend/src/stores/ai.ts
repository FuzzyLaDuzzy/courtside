import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { type AIStatus, api, type AskRequest, toApiError } from '@/api'
import type { ApiError } from '@/api'
import { readSaved, writeSaved } from '@/lib/savedData'
import { createEntryCache } from './entryCache'

export interface AskContext {
  gameId?: string
  playerId?: string
  teamId?: string
  /** Shown in the conversation, e.g. "MIA @ NY". */
  label?: string
}

export interface Exchange {
  id: number
  question: string
  context: AskContext | null
  status: 'thinking' | 'answered' | 'failed'
  answer?: string
  model?: string
  sources?: string[]
  error?: ApiError
}

export const useAiStore = defineStore('ai', () => {
  // What the server said last time, so AI features show at once; the server's answer replaces it.
  const status = ref<AIStatus | null>(readSaved<AIStatus>('ai', 'status')?.data ?? null)
  const enabled = computed(() => status.value?.enabled === true)
  let statusRequest: Promise<void> | null = null

  /** Ask the server once whether AI is configured (AI features stay hidden until it says yes). */
  function loadStatus(): Promise<void> {
    statusRequest ??= api
      .aiStatus()
      .then((value) => {
        status.value = value
        writeSaved('ai', 'status', value, 1)
      })
      .catch(() => {
        statusRequest = null // try again next time
      })
    return statusRequest
  }

  const stories = createEntryCache((gameId, { fresh }) => api.gameStory(gameId, { fresh }))

  const conversation = ref<Exchange[]>([])
  let nextId = 1

  async function ask(question: string, context: AskContext | null) {
    const exchange: Exchange = { id: nextId++, question, context, status: 'thinking' }
    conversation.value.push(exchange)
    const entry = conversation.value[conversation.value.length - 1]!
    const body: AskRequest = { question, gameId: context?.gameId, playerId: context?.playerId, teamId: context?.teamId }
    try {
      const result = await api.ask(body)
      Object.assign(entry, { status: 'answered', answer: result.answer, model: result.model, sources: result.sources })
    } catch (error) {
      Object.assign(entry, { status: 'failed', error: toApiError(error) })
    }
  }

  function clear() {
    conversation.value = []
  }

  return {
    status,
    enabled,
    loadStatus,
    storyEntries: stories.entries,
    story: stories.get,
    loadStory: stories.load,
    conversation,
    ask,
    clear,
  }
})
