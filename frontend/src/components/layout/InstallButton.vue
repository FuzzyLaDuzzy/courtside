<script setup lang="ts">
import { Download, Share, X } from '@lucide/vue'
import { useBackLayer } from '@/back'
import { usePwa } from '@/pwa'

defineProps<{ withLabel?: boolean }>()
const { canInstall, install, iosHelp } = usePwa()
useBackLayer(iosHelp)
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

    <Teleport to="body">
      <Transition name="fade">
        <div
          v-if="iosHelp"
          class="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-sm rounded-2xl border border-line-strong bg-canvas-raised p-4 text-sm shadow-xl"
          role="dialog"
          aria-label="Install on iPhone or iPad"
        >
          <div class="flex items-start gap-3">
            <Share class="mt-0.5 size-5 shrink-0 text-accent" />
            <p class="flex-1">
              Tap <span class="font-semibold">Share</span> in Safari, then
              <span class="font-semibold">Add to Home Screen</span>.
            </p>
            <button type="button" class="text-ink-muted hover:text-ink" aria-label="Close" @click="iosHelp = false">
              <X class="size-4" />
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>
  </template>
</template>
