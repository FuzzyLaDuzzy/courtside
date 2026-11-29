<script setup lang="ts">
defineProps<{ variant?: 'primary' | 'ghost' }>()
</script>

<template>
  <button
    type="button"
    class="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition disabled:opacity-50"
    :class="
      variant === 'primary'
        ? 'bg-accent text-accent-ink hover:brightness-110'
        : 'border border-line bg-surface text-ink hover:bg-surface-2'
    "
  >
    <slot />
  </button>
</template>
