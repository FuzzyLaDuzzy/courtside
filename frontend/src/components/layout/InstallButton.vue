<script setup lang="ts">
import { Download, Share } from '@lucide/vue'
import NoticeCard from '@/components/ui/NoticeCard.vue'
import { usePwa } from '@/pwa'

defineProps<{ withLabel?: boolean }>()
const { canInstall, install, iosHelp } = usePwa()
</script>

<template>
  <template v-if="canInstall">
    <button
      type="button"
      class="inline-flex items-center gap-3 rounded-full border border-accent/40 bg-accent/10 text-accent transition hover:bg-accent/20"
      :class="withLabel ? 'w-full px-3 py-2.5 text-sm font-semibold' : 'size-10 justify-center'"
      aria-label="Install Courtside"
      data-testid="install-button"
      @click="install"
    >
      <Download class="size-[18px] shrink-0" />
      <span v-if="withLabel">Install app</span>
    </button>

    <NoticeCard v-model:open="iosHelp" label="Install on iPhone or iPad">
      <template #icon><Share class="mt-0.5 size-5 shrink-0 text-accent" /></template>
      Tap <span class="font-semibold">Share</span> in Safari, then
      <span class="font-semibold">Add to Home Screen</span>.
    </NoticeCard>
  </template>
</template>
