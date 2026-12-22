<script setup lang="ts">
import AppFooter from '@/components/layout/AppFooter.vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import BottomTabs from '@/components/layout/BottomTabs.vue'
import MobileTopBar from '@/components/layout/MobileTopBar.vue'
import { Hourglass, WifiOff } from '@lucide/vue'
import { computed } from 'vue'
import { oldestSavedCopy, slowRequests } from '@/api/activity'
import { oldPageGone } from '@/back'
import { supportsViewTransitions } from '@/lib/motion'
import { usePwa } from '@/pwa'
import { useAiStore } from '@/stores/ai'
import { useSettingsStore } from '@/stores/settings'

useSettingsStore() // applies the saved theme
// AI features appear once the server says they're on. Asking also wakes the server (it sleeps on the
// free plan, and the screens read ESPN), so the AI is usually ready by the time it's used.
void useAiStore().loadStatus()
const { online } = usePwa()

/** The tab pages, kept built between visits (each one pauses its live updates while hidden). */
const KEPT = ['HomeView', 'TeamsView', 'PlayersView', 'StandingsView', 'FavoritesView']

const savedAgo = computed(() => {
  const at = oldestSavedCopy.value
  if (at === null) return null
  const minutes = Math.max(1, Math.round((Date.now() - at) / 60_000))
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`
})
</script>

<template>
  <div class="app-backdrop" aria-hidden="true" />
  <a
    href="#main"
    class="sr-only z-50 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
  >
    Skip to content
  </a>

  <AppSidebar class="hidden lg:flex" />

  <div class="relative z-10 flex min-h-dvh flex-col lg:pl-64">
    <MobileTopBar class="lg:hidden" />
    <Transition name="fade">
      <div
        v-if="!online"
        class="sticky top-[calc(env(safe-area-inset-top)+3.5rem)] z-10 flex items-center justify-center gap-2 bg-canvas-raised/95 px-4 py-1.5 text-xs font-medium text-ink-muted lg:top-0"
        role="status"
        data-testid="offline-banner"
      >
        <WifiOff class="size-3.5" /> Offline · showing saved data
      </div>
      <div
        v-else-if="slowRequests > 0"
        class="sticky top-[calc(env(safe-area-inset-top)+3.5rem)] z-10 flex items-center justify-center gap-2 bg-canvas-raised/95 px-4 py-1.5 text-xs font-medium text-ink-muted lg:top-0"
        role="status"
        data-testid="slow-banner"
      >
        <Hourglass class="size-3.5 shrink-0 animate-pulse" />
        <span v-if="savedAgo">Waking up the server · showing what was saved {{ savedAgo }}</span>
        <span v-else>Waking up the server · the first load can take up to a minute</span>
      </div>
    </Transition>
    <!-- At least a screen tall, so the footer starts below the fold and doesn't jump away when a page arrives. -->
    <main id="main" class="mx-auto min-h-dvh w-full max-w-[1680px] px-4 pt-5 sm:px-6 lg:px-10 lg:pt-10">
      <!-- Tab pages stay built between visits, so switching tabs only reattaches them. -->
      <RouterView v-slot="{ Component, route }">
        <KeepAlive v-if="supportsViewTransitions" :include="KEPT" :max="KEPT.length">
          <component :is="Component" :key="route.path" />
        </KeepAlive>
        <!-- After a back swipe the old page fades out as the finger left it (src/back.ts). -->
        <Transition v-else name="page" mode="out-in" @after-leave="oldPageGone">
          <KeepAlive :include="KEPT" :max="KEPT.length">
            <component :is="Component" :key="route.path" />
          </KeepAlive>
        </Transition>
      </RouterView>
    </main>
    <AppFooter class="pb-[calc(5.75rem+env(safe-area-inset-bottom))] lg:pb-8" />
  </div>

  <BottomTabs class="lg:hidden" />
</template>
