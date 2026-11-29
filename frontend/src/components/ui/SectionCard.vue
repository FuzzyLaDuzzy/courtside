<script setup lang="ts">
import { useId } from 'vue'

defineProps<{ title: string; solid?: boolean }>()

const headingId = `section-${useId()}`
</script>

<template>
  <section
    class="rounded-2xl p-4 sm:p-5"
    :class="solid ? 'border border-line bg-canvas-raised' : 'glass'"
    :aria-labelledby="headingId"
  >
    <header class="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 :id="headingId" class="font-display text-xl font-bold tracking-tight uppercase">{{ title }}</h2>
      <slot name="aside" />
    </header>
    <slot />
  </section>
</template>
