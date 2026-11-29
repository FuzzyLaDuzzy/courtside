<script setup lang="ts">
// Keep in sync with scripts/brand.mjs (favicon and app icons).
import { useId } from 'vue'

const gradientId = `cs-mark-${useId()}`
</script>

<template>
  <svg viewBox="0 0 32 32" aria-hidden="true">
    <defs>
      <linearGradient :id="gradientId" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#9466ff" />
        <stop offset="1" stop-color="#5b2ee6" />
      </linearGradient>
    </defs>
    <rect width="32" height="32" rx="9" :fill="`url(#${gradientId})`" />
    <g fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="16" cy="16" r="9" />
      <path d="M7 16h18M16 7v18M10.2 9.6c2.6 2.4 2.6 10.4 0 12.8M21.8 9.6c-2.6 2.4-2.6 10.4 0 12.8" />
    </g>
  </svg>
</template>
