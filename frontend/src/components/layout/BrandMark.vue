<script setup lang="ts">
import { useId } from 'vue'

const gradientId = `cs-mark-${useId()}`
</script>

<template>
  <svg viewBox="0 0 32 32" aria-hidden="true">
    <defs>
      <linearGradient :id="gradientId" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#ffb23e" />
        <stop offset="1" stop-color="#ff5a1f" />
      </linearGradient>
    </defs>
    <rect width="32" height="32" rx="9" :fill="`url(#${gradientId})`" />
    <g fill="none" stroke="#1a0b02" stroke-width="2" stroke-linecap="round">
      <circle cx="16" cy="16" r="9" />
      <path d="M7 16h18M16 7v18M10.2 9.6c2.6 2.4 2.6 10.4 0 12.8M21.8 9.6c-2.6 2.4-2.6 10.4 0 12.8" />
    </g>
  </svg>
</template>
