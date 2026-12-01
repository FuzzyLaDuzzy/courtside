<script setup lang="ts">
import { ChevronLeft } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { goBack } from '@/back'

defineProps<{ iconOnly?: boolean }>()
const router = useRouter()
// Back a page; when the app was opened right here, to the first screen of this page's tab.
const onClick = () => void goBack(router)
</script>

<template>
  <button
    type="button"
    class="inline-flex items-center gap-1 rounded-full text-sm font-semibold text-ink-muted transition hover:text-ink"
    :class="iconOnly ? 'size-9 justify-center border border-line bg-surface' : 'py-1 pr-3 pl-1.5 hover:bg-surface'"
    aria-label="Back"
    @click="onClick"
  >
    <ChevronLeft class="size-5" />
    <span v-if="!iconOnly">Back</span>
  </button>
</template>
