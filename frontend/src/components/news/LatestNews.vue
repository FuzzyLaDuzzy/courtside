<script setup lang="ts">
import type { NewsStory } from '@/api/types'
import NewsRow from './NewsRow.vue'

/** The way into News from Home. `stories` is null while they load. */
defineProps<{ stories: NewsStory[] | null }>()
const SHOWN = 3
</script>

<template>
  <section aria-labelledby="news-heading">
    <div class="mb-3 flex items-baseline justify-between">
      <h2 id="news-heading" class="font-display text-2xl font-bold tracking-tight uppercase">News</h2>
      <RouterLink to="/news" class="text-sm text-ink-muted hover:text-ink">All news</RouterLink>
    </div>
    <div class="glass rounded-2xl p-2" :aria-busy="!stories">
      <!-- As tall as a story, so nothing below moves when they arrive. -->
      <template v-if="!stories">
        <div v-for="n in SHOWN" :key="n" class="flex min-h-24 gap-3 p-2 sm:min-h-20">
          <div class="skeleton aspect-video w-20 shrink-0 self-start sm:w-28" />
          <div class="skeleton h-10 flex-1" />
        </div>
      </template>
      <NewsRow v-for="story in stories?.slice(0, SHOWN)" v-else :key="story.id" :story="story" class="min-h-24 sm:min-h-20" />
    </div>
  </section>
</template>
