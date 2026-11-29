<script setup lang="ts">
import AppFooter from '@/components/layout/AppFooter.vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import BottomTabs from '@/components/layout/BottomTabs.vue'
import MobileTopBar from '@/components/layout/MobileTopBar.vue'
import { useSettingsStore } from '@/stores/settings'

useSettingsStore() // applies the saved theme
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
    <main id="main" class="mx-auto w-full max-w-[1680px] flex-1 px-4 pt-5 sm:px-6 lg:px-10 lg:pt-10">
      <RouterView v-slot="{ Component, route }">
        <Transition name="page" mode="out-in">
          <component :is="Component" :key="route.path" />
        </Transition>
      </RouterView>
    </main>
    <AppFooter class="pb-[calc(5.75rem+env(safe-area-inset-bottom))] lg:pb-8" />
  </div>

  <BottomTabs class="lg:hidden" />
</template>
