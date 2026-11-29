<script setup lang="ts">
defineProps<{ compact?: boolean }>()
</script>

<template>
  <div class="glass rounded-2xl" :class="compact ? 'p-3.5' : 'p-4'" aria-hidden="true" data-testid="game-skeleton">
    <div class="skeleton h-5 w-20 rounded-full" />
    <div class="space-y-3" :class="compact ? 'mt-3' : 'mt-4'">
      <div v-for="n in 2" :key="n" class="flex items-center gap-3">
        <div class="skeleton rounded-full" :class="compact ? 'size-[30px]' : 'size-[38px]'" />
        <div class="flex-1 space-y-1.5">
          <div class="skeleton h-4 w-24" />
          <div class="skeleton h-3 w-12" />
        </div>
        <div class="skeleton h-8 w-12" />
      </div>
    </div>
    <div class="mt-4 flex justify-between border-t border-line pt-3">
      <div class="skeleton h-7 w-28" />
      <div class="skeleton h-7 w-28" />
    </div>
  </div>
</template>
