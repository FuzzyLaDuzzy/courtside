<script setup lang="ts">
import { Sparkles } from '@lucide/vue'
import { useAiStore } from '@/stores/ai'

/** "Ask" pill that opens Ask Courtside about this page's subject. Hidden while AI is off. */
defineProps<{ query: Record<string, string>; label: string }>()
const ai = useAiStore()
</script>

<template>
  <RouterLink
    v-if="ai.enabled"
    :to="{ name: 'ask', query }"
    class="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-semibold text-ink-muted transition hover:bg-surface-2 hover:text-ink active:scale-95"
    :aria-label="`Ask about ${label}`"
    title="Ask Courtside"
    data-testid="ask-link"
  >
    <Sparkles class="size-[18px] text-accent" /> Ask
  </RouterLink>
</template>
