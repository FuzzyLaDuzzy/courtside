<script setup lang="ts">
/** `morph` lets a tapped game card grow into this placeholder (lib/morph.ts). */
defineProps<{ morph?: string }>()
</script>

<template>
  <div aria-busy="true" aria-label="Loading game" data-testid="game-skeleton">
    <div class="glass rounded-3xl px-4 py-6 sm:px-8 sm:py-8" :data-morph="morph" :data-morph-hero="morph ? '' : undefined">
      <div class="skeleton mx-auto h-7 w-24 rounded-full" />
      <div class="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        <div class="flex flex-col items-center gap-2">
          <div class="skeleton size-14 rounded-full sm:size-24" />
          <div class="skeleton h-6 w-14" />
        </div>
        <div class="skeleton h-14 w-40 sm:h-20 sm:w-64" />
        <div class="flex flex-col items-center gap-2">
          <div class="skeleton size-14 rounded-full sm:size-24" />
          <div class="skeleton h-6 w-14" />
        </div>
      </div>
      <div class="skeleton mx-auto mt-6 h-3 w-64" />
    </div>
    <div class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,25rem)_minmax(0,1fr)]">
      <div class="space-y-6">
        <div class="glass h-40 rounded-2xl p-5"><div class="skeleton h-full" /></div>
        <div class="glass h-64 rounded-2xl p-5"><div class="skeleton h-full" /></div>
      </div>
      <div class="glass h-[28rem] rounded-2xl p-5"><div class="skeleton h-full" /></div>
    </div>
  </div>
</template>
