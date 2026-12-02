<script setup lang="ts">
import { useRoute } from 'vue-router'
import { MOBILE_TABS } from './nav'

const route = useRoute()
</script>

<template>
  <nav class="glass-bar pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line" style="view-transition-name: tab-bar" aria-label="Main">
    <ul class="mx-auto grid max-w-lg grid-cols-5">
      <li v-for="item in MOBILE_TABS" :key="item.tab">
        <RouterLink
          :to="item.to"
          class="flex flex-col items-center gap-0.5 pt-2 pb-2.5 text-[11px] font-semibold transition"
          :class="route.meta.tab === item.tab ? 'text-ink' : 'text-ink-dim'"
          :aria-current="route.meta.tab === item.tab ? 'page' : undefined"
        >
          <span
            class="grid h-7 w-12 place-items-center rounded-full transition"
            :class="route.meta.tab === item.tab ? 'bg-accent/15' : ''"
            :style="route.meta.tab === item.tab ? { viewTransitionName: 'tab-pill' } : undefined"
          >
            <component
              :is="item.icon"
              class="size-5"
              :class="route.meta.tab === item.tab ? 'text-accent' : ''"
              :stroke-width="route.meta.tab === item.tab ? 2.4 : 2"
            />
          </span>
          {{ item.label }}
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>
