<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useAiStore } from '@/stores/ai'
import BrandMark from './BrandMark.vue'
import { NAV_ITEMS } from './nav'
import InstallButton from './InstallButton.vue'
import ThemeToggle from './ThemeToggle.vue'
import Wordmark from './Wordmark.vue'

const route = useRoute()
const ai = useAiStore()
const items = computed(() => NAV_ITEMS.filter((item) => !item.ai || ai.enabled))
</script>

<template>
  <aside class="glass-bar fixed inset-y-0 left-0 z-30 w-64 flex-col overflow-y-auto border-r border-line px-4 py-6">
    <RouterLink to="/" class="flex items-center gap-2.5 px-2" aria-label="Courtside home">
      <BrandMark class="size-9" />
      <Wordmark class="text-[1.7rem]" />
    </RouterLink>

    <nav class="mt-6 flex flex-col gap-0.5" aria-label="Main">
      <RouterLink
        v-for="item in items"
        :key="item.tab"
        :to="item.to"
        class="group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition"
        :class="
          route.meta.tab === item.tab ? 'bg-surface-2 text-ink' : 'text-ink-muted hover:bg-surface hover:text-ink'
        "
        :aria-current="route.meta.tab === item.tab ? 'page' : undefined"
      >
        <component
          :is="item.icon"
          class="size-5 transition"
          :class="route.meta.tab === item.tab ? 'text-accent' : 'text-ink-dim group-hover:text-ink-muted'"
        />
        {{ item.label }}
        <span
          v-if="route.meta.tab === item.tab"
          class="ml-auto h-5 w-1 rounded-full bg-accent"
          style="view-transition-name: nav-marker"
        />
      </RouterLink>
    </nav>

    <div class="mt-auto space-y-2 pt-2">
      <InstallButton with-label />
      <ThemeToggle with-label />
    </div>
  </aside>
</template>
