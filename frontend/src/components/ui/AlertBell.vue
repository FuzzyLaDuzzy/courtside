<script setup lang="ts">
import { Bell } from '@lucide/vue'
import { computed, ref } from 'vue'
import type { TeamRef } from '@/api/types'
import { isNativeShell } from '@/pwa'
import { type Topic, useAlertsStore } from '@/stores/alerts'
import NoticeCard from './NoticeCard.vue'

/** Turns alerts for a team or a game on and off. Hidden while the server sends none. */
const props = defineProps<{
  topic: Topic
  label: string
  /** A game's teams: the bell of either one covers the game. */
  teams?: TeamRef[]
}>()
const alerts = useAlertsStore()

const team = computed(() => props.teams?.find(({ id }) => alerts.isOn(`team-${id}`)))
const on = computed(() => team.value !== undefined || alerts.isOn(props.topic))

const notice = ref<'install' | 'team' | 'refused' | 'failed'>('failed')
const open = ref(false)
const settings = isNativeShell() ? 'phone’s' : 'browser’s'

async function tap() {
  open.value = false
  const result = alerts.support === 'install' ? 'install' : team.value ? 'team' : await alerts.toggle(props.topic)
  if (result === 'on' || result === 'off') return
  notice.value = result
  open.value = true
}
</script>

<template>
  <template v-if="alerts.available">
    <button
      type="button"
      class="inline-flex size-10 shrink-0 items-center justify-center rounded-full border transition active:scale-90"
      :class="on ? 'border-accent/40 bg-accent/15 text-accent' : 'border-line bg-surface text-ink-muted hover:bg-surface-2 hover:text-ink'"
      :aria-pressed="on"
      :aria-busy="alerts.isBusy(topic)"
      :aria-label="`Alerts for ${label}`"
      title="Alerts: tip-off, halftime, a close finish and the final"
      data-testid="alert-bell"
      @click="tap"
    >
      <Bell class="size-[18px]" :class="[on ? 'fill-current' : '', alerts.isBusy(topic) ? 'animate-pulse' : '']" />
    </button>

    <NoticeCard v-model:open="open" label="Game alerts">
      <template #icon><Bell class="mt-0.5 size-5 shrink-0 text-accent" /></template>
      <template v-if="notice === 'install'">
        On an iPhone or iPad, alerts need Courtside on the home screen. Tap <span class="font-semibold">Share</span> in
        Safari, then <span class="font-semibold">Add to Home Screen</span>, and open it from there.
      </template>
      <template v-else-if="notice === 'team'">
        On for every {{ team?.name }} game.
        <RouterLink
          v-if="team"
          :to="{ name: 'team', params: { id: team.id } }"
          class="font-semibold text-accent underline-offset-2 hover:underline"
        >
          Change it on the team’s page
        </RouterLink>
      </template>
      <template v-else-if="notice === 'refused'">
        Courtside isn’t allowed to send notifications. Tap the bell to try again, or allow them in your {{ settings }}
        settings.
      </template>
      <template v-else>Couldn’t change the alerts. Check your connection and tap the bell again.</template>
    </NoticeCard>
  </template>
</template>
