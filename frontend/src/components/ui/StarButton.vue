<script setup lang="ts">
import { Star } from '@lucide/vue'

defineProps<{ active: boolean; label: string; size?: 'sm' | 'md' }>()
defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    type="button"
    class="group inline-flex items-center justify-center gap-2 rounded-full border transition active:scale-90"
    :class="[
      active ? 'border-accent/40 bg-accent/15 text-accent' : 'border-line bg-surface text-ink-muted hover:bg-surface-2 hover:text-ink',
      size === 'sm' ? 'size-8' : 'h-10 px-3.5 text-sm font-semibold',
    ]"
    :aria-pressed="active"
    :aria-label="active ? `Remove ${label} from favorites` : `Add ${label} to favorites`"
    :title="active ? 'Remove from favorites' : 'Add to favorites'"
    data-testid="star-button"
    @click.prevent.stop="$emit('toggle')"
  >
    <Star class="size-[18px] transition-transform group-active:scale-125" :class="active ? 'fill-current' : ''" />
    <span v-if="size !== 'sm'">{{ active ? 'Following' : 'Follow' }}</span>
  </button>
</template>
