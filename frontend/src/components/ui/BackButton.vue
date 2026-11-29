<script setup lang="ts">
import { ChevronLeft } from '@lucide/vue'
import { useRouter } from 'vue-router'

const props = withDefaults(defineProps<{ iconOnly?: boolean; fallback?: string }>(), { fallback: '/' })
const router = useRouter()

function goBack() {
  // Only go "back" inside the app; a deep link opened fresh goes to the fallback.
  if (window.history.state?.back) router.back()
  else void router.push(props.fallback)
}
</script>

<template>
  <button
    type="button"
    class="inline-flex items-center gap-1 rounded-full text-sm font-semibold text-ink-muted transition hover:text-ink"
    :class="iconOnly ? 'size-9 justify-center border border-line bg-surface' : 'py-1 pr-3 pl-1.5 hover:bg-surface'"
    aria-label="Back"
    @click="goBack"
  >
    <ChevronLeft class="size-5" />
    <span v-if="!iconOnly">Back</span>
  </button>
</template>
