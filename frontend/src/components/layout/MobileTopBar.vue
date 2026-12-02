<script setup lang="ts">
import { Search, Sparkles } from '@lucide/vue'
import { useRoute } from 'vue-router'
import BackButton from '@/components/ui/BackButton.vue'
import { useAiStore } from '@/stores/ai'
import BrandMark from './BrandMark.vue'
import InstallButton from './InstallButton.vue'
import ThemeToggle from './ThemeToggle.vue'
import Wordmark from './Wordmark.vue'

const route = useRoute()
const ai = useAiStore()
</script>

<template>
  <header class="glass-bar pt-safe sticky top-0 z-20 border-b border-line" style="view-transition-name: top-bar">
    <div class="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
      <div class="flex min-w-0 items-center gap-2.5">
        <BackButton v-if="route.meta.detail" icon-only />
        <RouterLink to="/" class="flex items-center gap-2" aria-label="Courtside home">
          <BrandMark class="size-8" />
          <Wordmark class="text-[1.45rem]" />
        </RouterLink>
      </div>
      <div class="flex items-center gap-2">
        <InstallButton />
        <RouterLink
          v-if="ai.enabled"
          to="/ask"
          class="grid size-10 place-items-center rounded-full border border-line transition"
          :class="route.meta.tab === 'ask' ? 'bg-accent/15 text-accent' : 'bg-surface text-ink-muted hover:bg-surface-2 hover:text-ink'"
          aria-label="Ask Courtside"
          :aria-current="route.meta.tab === 'ask' ? 'page' : undefined"
          data-testid="top-ask"
        >
          <Sparkles class="size-[18px]" />
        </RouterLink>
        <RouterLink
          to="/search"
          class="grid size-10 place-items-center rounded-full border border-line transition"
          :class="route.meta.tab === 'search' ? 'bg-accent/15 text-accent' : 'bg-surface text-ink-muted hover:bg-surface-2 hover:text-ink'"
          aria-label="Search"
          :aria-current="route.meta.tab === 'search' ? 'page' : undefined"
          data-testid="top-search"
        >
          <Search class="size-[18px]" />
        </RouterLink>
        <ThemeToggle />
      </div>
    </div>
  </header>
</template>
