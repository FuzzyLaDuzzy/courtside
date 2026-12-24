<script setup lang="ts">
import { X } from '@lucide/vue'
import { useBackLayer } from '@/back'

/** A short message at the bottom of the screen, with an icon in its slot. Back closes it. */
defineProps<{ label: string }>()
const open = defineModel<boolean>('open', { required: true })
useBackLayer(open)
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="open"
        class="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-sm rounded-2xl border border-line-strong bg-canvas-raised p-4 text-sm shadow-xl"
        role="dialog"
        :aria-label="label"
      >
        <div class="flex items-start gap-3">
          <slot name="icon" />
          <p class="flex-1"><slot /></p>
          <button type="button" class="text-ink-muted hover:text-ink" aria-label="Close" @click="open = false">
            <X class="size-4" />
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
