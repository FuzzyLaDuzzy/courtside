<script setup lang="ts">
import type { TeamLeaders, TeamRef } from '@/api/types'
import Headshot from '@/components/ui/Headshot.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'

defineProps<{ teams: { team: TeamRef; leaders: TeamLeaders | undefined; accent: string }[] }>()
</script>

<template>
  <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
    <div v-for="entry in teams" :key="entry.team.id">
      <div class="mb-2 flex items-center gap-2 text-sm font-semibold">
        <TeamLogo :team="entry.team" :size="20" />
        {{ entry.team.displayName }}
      </div>
      <ul v-if="entry.leaders?.leaders.length" class="space-y-2">
        <li v-for="leader in entry.leaders.leaders" :key="leader.stat">
          <RouterLink
            :to="{ name: 'player', params: { id: leader.athleteId } }"
            class="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 transition hover:bg-surface-2"
          >
            <Headshot :src="leader.headshot" :name="leader.name" :size="36" :color="entry.accent" />
            <span class="min-w-0 flex-1 truncate font-medium">{{ leader.shortName }}</span>
            <span class="text-right">
              <span class="font-display text-xl font-extrabold">{{ leader.value }}</span>
              <span class="ml-1 text-xs text-ink-muted">{{ leader.stat }}</span>
            </span>
          </RouterLink>
        </li>
      </ul>
      <p v-else class="text-sm text-ink-muted">No leaders listed.</p>
    </div>
  </div>
</template>
