<script setup lang="ts">
import { Newspaper } from '@lucide/vue'
import { ref } from 'vue'
import type { NewsStory } from '@/api/types'
import { timeAgo } from '@/lib/dates'

/** One story in a list, opening its page. `summary`: with ESPN's line about it. */
defineProps<{ story: NewsStory; summary?: boolean }>()
const failed = ref(false)
</script>

<template>
  <RouterLink
    :to="{ name: 'story', params: { id: story.id } }"
    class="group flex items-start gap-3 rounded-xl p-2 transition hover:bg-surface-2 sm:gap-4"
    data-testid="news-story"
  >
    <span
      class="grid aspect-video shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2"
      :class="summary ? 'w-28 sm:w-44' : 'w-20 sm:w-28'"
    >
      <img
        v-if="story.image && !failed"
        :src="story.image"
        alt=""
        width="352"
        height="198"
        class="size-full object-cover"
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        crossorigin="anonymous"
        @error="failed = true"
      />
      <Newspaper v-else class="size-6 text-ink-dim" aria-hidden="true" />
    </span>
    <span class="min-w-0 flex-1">
      <span class="block leading-snug font-semibold" :class="{ 'text-sm': !summary }">{{ story.headline }}</span>
      <span v-if="summary && story.summary" class="mt-1 hidden text-sm text-ink-muted sm:block">{{ story.summary }}</span>
      <span class="mt-1 block text-xs text-ink-muted">{{ timeAgo(Date.parse(story.published)) }}</span>
    </span>
  </RouterLink>
</template>
