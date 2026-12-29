<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { PlayerProfile } from '@/api/types'
import AskLink from '@/components/ui/AskLink.vue'
import StarButton from '@/components/ui/StarButton.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { initials, readableOn } from '@/lib/colors'

const props = defineProps<{ profile: PlayerProfile; accent: string; following: boolean }>()
defineEmits<{ follow: [] }>()

const failed = ref(false)
watch(
  () => props.profile.headshot,
  () => (failed.value = false),
)

const first = computed(() => props.profile.firstName ?? props.profile.name.split(' ')[0] ?? '')
const last = computed(
  () => props.profile.lastName ?? props.profile.name.split(' ').slice(1).join(' ') ?? props.profile.name,
)
/** Long surnames (Antetokounmpo) get a smaller size on phones so they fit beside the photo. */
const lastSize = computed(() =>
  last.value.length > 11 ? 'text-3xl' : last.value.length > 8 ? 'text-4xl' : 'text-5xl',
)
const subtitle = computed(() =>
  [props.profile.jersey ? `#${props.profile.jersey}` : null, props.profile.position].filter(Boolean).join(' · '),
)
const facts = computed(() =>
  (
    [
      ['Height', props.profile.height],
      ['Weight', props.profile.weight],
      ['Age', props.profile.age != null ? String(props.profile.age) : null],
      ['Experience', props.profile.experience],
      ['Draft', props.profile.draft],
      ['College', props.profile.college],
    ] as const
  ).filter(([, value]) => value),
)
</script>

<template>
  <section class="glass relative overflow-hidden rounded-3xl" aria-label="Player">
    <div
      class="pointer-events-none absolute inset-0"
      :style="{ background: `radial-gradient(90% 120% at 100% 0%, ${accent}47, transparent 65%)` }"
      aria-hidden="true"
    />
    <span
      v-if="profile.jersey"
      class="pointer-events-none absolute -bottom-12 -left-2 font-display text-[11rem] leading-none font-extrabold text-ink/[0.04] select-none sm:text-[16rem]"
      aria-hidden="true"
    >
      {{ profile.jersey }}
    </span>

    <!-- Top band: name and follow beside the photo. On phones the photo fills the
         band's bottom-right corner; on larger screens it sits on the right. PlayerView's
         loading version is laid out the same way. -->
    <div class="relative flex min-h-[14.5rem] items-end sm:min-h-0 sm:flex-row-reverse sm:justify-end sm:gap-8 sm:px-8 sm:pt-8">
      <div
        :data-morph="`player:${profile.id}`"
        data-morph-hero
        class="pointer-events-none absolute right-0 bottom-0 aspect-[520/378] w-[62%] max-w-[19rem] sm:static sm:w-64 sm:max-w-none sm:shrink-0 lg:w-80"
      >
        <img
          v-if="profile.headshot && !failed"
          :src="profile.headshot"
          :alt="profile.name"
          width="520"
          height="378"
          fetchpriority="high"
          class="size-full object-contain object-bottom drop-shadow-[0_12px_24px_rgb(0_0_0/0.35)]"
          decoding="async"
          referrerpolicy="no-referrer"
          crossorigin="anonymous"
          @error="failed = true"
        />
        <div
          v-else
          class="grid size-full place-items-center rounded-t-3xl font-display text-6xl font-extrabold"
          :style="{ background: accent, color: readableOn(accent) }"
          role="img"
          :aria-label="profile.name"
        >
          {{ initials(profile.name) }}
        </div>
      </div>

      <div class="relative z-10 min-w-0 max-w-[68%] px-5 pt-5 pb-5 sm:max-w-none sm:flex-1 sm:px-0 sm:pb-8">
        <RouterLink
          v-if="profile.team"
          :to="{ name: 'team', params: { id: profile.team.id } }"
          class="pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-surface py-1 pr-3 pl-1.5 text-sm font-semibold transition hover:bg-surface-2"
        >
          <TeamLogo :team="profile.team" :size="22" />
          <span class="truncate">{{ profile.team.displayName }}</span>
        </RouterLink>
        <h1 class="mt-3 font-display leading-[0.88] font-extrabold tracking-tight uppercase">
          <span class="block text-2xl text-ink-muted sm:text-3xl">{{ first }}</span>
          <span class="block sm:text-6xl lg:text-7xl" :class="lastSize">{{ last }}</span>
        </h1>
        <p v-if="subtitle" class="mt-2 text-sm font-medium text-ink-muted">{{ subtitle }}</p>
        <p
          v-if="profile.injury"
          class="mt-3 inline-flex items-center gap-1.5 rounded-full bg-live/14 px-2.5 py-0.5 text-xs font-semibold text-live"
        >
          <span class="size-1.5 rounded-full bg-live" aria-hidden="true" /> {{ profile.injury }}
        </p>
        <div class="mt-4 flex flex-wrap gap-2">
          <StarButton :active="following" :label="profile.name" @toggle="$emit('follow')" />
          <AskLink :query="{ player: profile.id }" :label="profile.name" />
        </div>
      </div>
    </div>

    <dl
      v-if="facts.length"
      class="relative grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line px-5 py-4 text-sm sm:grid-cols-3 sm:px-8 lg:grid-cols-6"
    >
      <div v-for="[label, value] in facts" :key="label" class="min-w-0">
        <dt class="eyebrow text-[10px] text-ink-dim">{{ label }}</dt>
        <dd class="font-medium">{{ value }}</dd>
      </div>
    </dl>
  </section>
</template>
