<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { PlayerProfile } from '@/api/types'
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
      :style="{ background: `radial-gradient(80% 120% at 0% 100%, ${accent}47, transparent 65%)` }"
      aria-hidden="true"
    />
    <span
      v-if="profile.jersey"
      class="pointer-events-none absolute -right-2 -bottom-12 font-display text-[11rem] leading-none font-extrabold text-ink/[0.04] select-none sm:text-[16rem]"
      aria-hidden="true"
    >
      {{ profile.jersey }}
    </span>

    <div class="relative flex flex-col gap-5 px-5 pt-5 sm:flex-row sm:items-end sm:gap-8 sm:px-8 sm:pt-8">
      <div class="aspect-[520/378] w-44 shrink-0 self-center sm:w-60 sm:self-end lg:w-72">
        <img
          v-if="profile.headshot && !failed"
          :src="profile.headshot"
          :alt="profile.name"
          width="520"
          height="378"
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

      <div class="min-w-0 flex-1 pb-6 sm:pb-8">
        <RouterLink
          v-if="profile.team"
          :to="{ name: 'team', params: { id: profile.team.id } }"
          class="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1 pr-3 pl-1.5 text-sm font-semibold transition hover:bg-surface-2"
        >
          <TeamLogo :team="profile.team" :size="22" />
          {{ profile.team.displayName }}
        </RouterLink>
        <h1 class="mt-3 font-display leading-[0.88] font-extrabold tracking-tight uppercase">
          <span class="block text-2xl text-ink-muted sm:text-3xl">{{ first }}</span>
          <span class="block text-5xl break-words sm:text-6xl lg:text-7xl">{{ last }}</span>
        </h1>
        <p v-if="subtitle" class="mt-2 text-sm font-medium text-ink-muted">{{ subtitle }}</p>
        <StarButton class="mt-4" :active="following" :label="profile.name" @toggle="$emit('follow')" />
        <p
          v-if="profile.injury"
          class="mt-3 inline-flex items-center gap-1.5 rounded-full bg-live/14 px-2.5 py-0.5 text-xs font-semibold text-live"
        >
          <span class="size-1.5 rounded-full bg-live" aria-hidden="true" /> {{ profile.injury }}
        </p>

        <dl v-if="facts.length" class="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          <div v-for="[label, value] in facts" :key="label" class="min-w-0">
            <dt class="eyebrow text-[10px] text-ink-dim">{{ label }}</dt>
            <dd class="truncate font-medium" :title="value ?? undefined">{{ value }}</dd>
          </div>
        </dl>
      </div>
    </div>
  </section>
</template>
