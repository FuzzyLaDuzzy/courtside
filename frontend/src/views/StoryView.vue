<script setup lang="ts">
import { ExternalLink, Newspaper, RefreshCw, SearchX, TriangleAlert, WifiOff } from '@lucide/vue'
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import type { NewsStory } from '@/api/types'
import BackButton from '@/components/ui/BackButton.vue'
import Headshot from '@/components/ui/Headshot.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { timeAgo } from '@/lib/dates'
import { useLeagueStore } from '@/stores/league'

/** One story: what ESPN's list says of it, and who it's about. The full text is ESPN's, and stays there. */
const route = useRoute()
const league = useLeagueStore()

const id = computed(() => String(route.params.id))
const listed = computed(() => league.news.data?.find((s) => s.id === id.value))
const entry = computed(() => league.story(id.value))
// Kept once shown: it can leave the latest news while it's being read.
const story = computed<NewsStory | null>((shown) => listed.value ?? entry.value.data ?? (shown?.id === id.value ? shown : null))

watch(
  id,
  (value) => {
    if (listed.value) return
    // Opened by its address: it may be in the news saved on the last visit, which are there at once.
    void league.loadNews()
    if (!listed.value) void league.loadStory(value)
  },
  { immediate: true },
)

const photoFailed = ref(false)
watch(id, () => (photoFailed.value = false))

/** "By Robin Reporter, ESPN"; ESPN's own signature ("ESPN staff") as it is. */
const byline = computed(() => {
  const name = story.value?.byline
  return !name ? 'ESPN' : name.includes('ESPN') ? name : `By ${name}, ESPN`
})

watchEffect(() => {
  if (story.value) document.title = `${story.value.headline} · Courtside`
})

const errorCopy = computed(() => {
  const kind = entry.value.error?.kind
  if (kind === 'not_found') return { icon: SearchX, title: 'Story not found', body: 'ESPN may have taken it down.' }
  if (kind === 'offline') return { icon: WifiOff, title: "You're offline", body: 'This story will load when you reconnect.' }
  return { icon: TriangleAlert, title: "Couldn't load this story", body: 'ESPN may be having trouble. Try again in a moment.' }
})
</script>

<template>
  <div class="max-w-3xl">
    <div class="mb-4 hidden lg:block"><BackButton /></div>

    <article v-if="story" data-testid="story">
      <div v-if="story.photo" class="mb-5 grid aspect-video place-items-center overflow-hidden rounded-3xl bg-surface-2">
        <img
          v-if="!photoFailed"
          :src="story.photo"
          alt=""
          width="1296"
          height="729"
          class="size-full object-cover"
          decoding="async"
          referrerpolicy="no-referrer"
          crossorigin="anonymous"
          @error="photoFailed = true"
        />
        <!-- The space stays, so the text doesn't jump. -->
        <Newspaper v-else class="size-12 text-ink-dim" aria-hidden="true" />
      </div>
      <h1 class="font-display text-3xl leading-tight font-extrabold tracking-tight text-balance sm:text-4xl">{{ story.headline }}</h1>
      <p class="mt-2 text-sm text-ink-muted">{{ byline }} · {{ timeAgo(Date.parse(story.published)) }}</p>
      <p v-if="story.summary" class="mt-4 text-lg leading-relaxed">{{ story.summary }}</p>

      <a
        :href="story.url"
        target="_blank"
        rel="noopener"
        class="mt-5 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-ink transition hover:brightness-110"
      >
        Read the full story on ESPN <ExternalLink class="size-4" aria-hidden="true" />
      </a>

      <SectionCard v-if="story.teams.length || story.players.length" title="In this story" class="mt-6">
        <ul class="grid grid-cols-1 gap-1 sm:grid-cols-2">
          <li v-for="team in story.teams" :key="`team-${team.id}`">
            <RouterLink :to="{ name: 'team', params: { id: team.id } }" class="flex items-center gap-3 rounded-xl p-2 transition hover:bg-surface-2">
              <span class="grid w-14 shrink-0 place-items-center"><TeamLogo :team="team" :size="40" /></span>
              <span class="min-w-0 font-semibold">{{ team.displayName }}</span>
            </RouterLink>
          </li>
          <li v-for="player in story.players" :key="player.id">
            <RouterLink :to="{ name: 'player', params: { id: player.id } }" class="flex items-center gap-3 rounded-xl p-2 transition hover:bg-surface-2">
              <Headshot :src="player.headshot" :name="player.name" :size="40" />
              <span class="min-w-0 font-semibold">{{ player.name }}</span>
            </RouterLink>
          </li>
        </ul>
      </SectionCard>
    </article>

    <StateMessage v-else-if="entry.status === 'error'" :icon="errorCopy.icon" :title="errorCopy.title" :body="errorCopy.body" tone="error">
      <UiButton v-if="entry.error?.kind !== 'not_found'" variant="primary" @click="league.loadStory(id, { fresh: true })">
        <RefreshCw class="size-4" /> Try again
      </UiButton>
    </StateMessage>

    <div v-else aria-busy="true" aria-label="Loading story">
      <div class="skeleton aspect-video rounded-3xl" />
      <div class="skeleton mt-5 h-9 w-4/5" />
      <div class="skeleton mt-3 h-4 w-40" />
      <div class="skeleton mt-5 h-14" />
    </div>
  </div>
</template>
