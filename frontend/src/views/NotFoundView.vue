<script setup lang="ts">
import { MapPinOff } from '@lucide/vue'
import StateMessage from '@/components/ui/StateMessage.vue'
</script>

<template>
  <StateMessage :icon="MapPinOff" title="Out of bounds" body="That page doesn't exist.">
    <RouterLink to="/" class="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink">
      Back to scores
    </RouterLink>
  </StateMessage>
</template>
