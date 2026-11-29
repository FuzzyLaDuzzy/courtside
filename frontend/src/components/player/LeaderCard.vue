<script setup lang="ts">
import { computed, ref } from 'vue'
import type { LeaderCategory } from '@/api/types'
import Headshot from '@/components/ui/Headshot.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { teamAccent } from '@/lib/colors'
import { useSettingsStore } from '@/stores/settings'

const props = withDefaults(defineProps<{ category: LeaderCategory; preview?: number }>(), { preview: 5 })

const settings = useSettingsStore()
const expanded = ref(false)

const PERCENT = new Set(['fgPct', 'tpPct', 'ftPct'])
const suffix = computed(() => (PERCENT.has(props.category.key) ? '%' : ''))
const top = computed(() => props.category.leaders[0])
const rest = computed(() => props.category.leaders.slice(1, expanded.value ? undefined : props.preview))
const canExpand = computed(() => props.category.leaders.length > props.preview)
const accent = computed(() => (top.value?.team ? teamAccent(top.value.team, settings.theme) : 'var(--c-accent)'))
</script>

<template>
  <section class="glass overflow-hidden rounded-2xl" :aria-label="category.title" data-testid="leader-card">
    <!-- #1: spotlight; the cut-out fills the corner -->
    <RouterLink
      v-if="top"
      :to="{ name: 'player', params: { id: top.athleteId } }"
      class="group relative block min-h-[9.75rem] overflow-hidden px-4 pt-4 pb-4 transition hover:bg-surface"
      :style="{ backgroundImage: `radial-gradient(120% 140% at 100% 100%, ${accent}38, transparent 62%)` }"
    >
      <div class="relative z-10 max-w-[58%]">
        <p class="eyebrow text-[11px] text-ink-muted">{{ category.title }}</p>
        <p class="mt-2 font-display text-5xl leading-none font-extrabold tabular">
          {{ top.displayValue }}<span v-if="suffix" class="text-2xl text-ink-muted">{{ suffix }}</span>
        </p>
        <p class="mt-2 leading-tight font-semibold">{{ top.name }}</p>
        <p class="mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted">
          <TeamLogo v-if="top.team" :team="top.team" :size="16" />
          {{ [top.team?.abbreviation, top.position].filter(Boolean).join(' · ') }}
        </p>
      </div>
      <div
        class="pointer-events-none absolute right-0 bottom-0 origin-bottom-right drop-shadow-[0_10px_18px_rgb(0_0_0/0.35)] transition-transform duration-300 group-hover:scale-[1.03]"
      >
        <Headshot :src="top.headshot" :name="top.name" :size="136" :color="top.team?.color" />
      </div>
    </RouterLink>

    <!-- #2.. -->
    <ol class="border-t border-line px-2 py-1.5">
      <li v-for="leader in rest" :key="leader.athleteId">
        <RouterLink
          :to="{ name: 'player', params: { id: leader.athleteId } }"
          class="flex items-center gap-3 rounded-lg px-2 py-1.5 transition hover:bg-surface"
        >
          <span class="w-4 text-right font-display text-sm font-bold text-ink-dim tabular">{{ leader.rank }}</span>
          <Headshot :src="leader.headshot" :name="leader.name" :size="30" :color="leader.team?.color" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium">{{ leader.name }}</span>
            <span class="block text-[11px] text-ink-dim">{{ leader.team?.abbreviation }}</span>
          </span>
          <span class="font-display text-lg font-bold tabular">{{ leader.displayValue }}{{ suffix }}</span>
        </RouterLink>
      </li>
    </ol>
    <button
      v-if="canExpand"
      type="button"
      class="w-full border-t border-line py-2 text-xs font-semibold text-ink-muted transition hover:bg-surface hover:text-ink"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      {{ expanded ? 'Show top 5' : `Show top ${category.leaders.length}` }}
    </button>
  </section>
</template>
