<script setup lang="ts">
import { Search, SearchX, X } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, type RouteLocationRaw, useRoute, useRouter } from 'vue-router'
import Headshot from '@/components/ui/Headshot.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { searchKey, usePlayerSearch } from '@/composables/usePlayerSearch'
import { teamAccent } from '@/lib/colors'
import { highlight, matchTeams } from '@/lib/search'
import { useLeagueStore } from '@/stores/league'
import { useSettingsStore } from '@/stores/settings'

const route = useRoute()
const router = useRouter()
const league = useLeagueStore()
const settings = useSettingsStore()

const input = ref<HTMLInputElement | null>(null)
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const key = computed(() => searchKey(query.value))

// Keep ?q= in the URL so results survive back/forward and can be shared.
let urlTimer: ReturnType<typeof setTimeout> | undefined
watch(query, (value) => {
  clearTimeout(urlTimer)
  urlTimer = setTimeout(() => {
    // The user may already have opened a result; never rewrite another page's URL.
    if (router.currentRoute.value.name !== 'search') return
    void router.replace({ query: value.trim() ? { q: value.trim() } : {} })
  }, 300)
})
onBeforeUnmount(() => clearTimeout(urlTimer))
// A pending URL update must never fire mid-navigation: router.replace() would cancel it.
onBeforeRouteLeave(() => clearTimeout(urlTimer))

onMounted(() => {
  void league.loadTeams()
  input.value?.focus()
})

const allTeams = computed(() => league.teams.data?.teams ?? [])
const teamHits = computed(() => matchTeams(allTeams.value, query.value, 6))
const { players, status, resultsFor } = usePlayerSearch(query)
const refreshing = computed(() => status.value === 'loading' && players.value.length > 0 && resultsFor.value !== key.value)
const nothingFound = computed(
  () => key.value.length >= 2 && status.value === 'ready' && !players.value.length && !teamHits.value.length,
)

// ----------------------------------------------------------- keyboard (combobox)

interface Option {
  id: string
  to: RouteLocationRaw
}
const options = computed<Option[]>(() => [
  ...teamHits.value.map((t) => ({ id: `opt-team-${t.id}`, to: { name: 'team', params: { id: t.id } } })),
  ...players.value.map((p) => ({ id: `opt-player-${p.id}`, to: { name: 'player', params: { id: p.id } } })),
])
const activeIndex = ref(-1)
watch(options, (list) => (activeIndex.value = list.length ? 0 : -1))
const activeId = computed(() => options.value[activeIndex.value]?.id)

function move(step: number) {
  const count = options.value.length
  if (!count) return
  activeIndex.value = (activeIndex.value + step + count) % count
  void nextTick(() => document.getElementById(activeId.value ?? '')?.scrollIntoView({ block: 'nearest' }))
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)
  } else if (event.key === 'Enter') {
    const option = options.value[activeIndex.value]
    if (option) {
      clearTimeout(urlTimer)
      void router.push(option.to)
    }
  } else if (event.key === 'Escape') {
    query.value = ''
  }
}

function clear() {
  query.value = ''
  input.value?.focus()
}

const isActive = (id: string) => activeId.value === id
</script>

<template>
  <div>
    <h1 class="sr-only">Search</h1>

    <div class="relative">
      <Search class="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-dim" aria-hidden="true" />
      <input
        ref="input"
        v-model="query"
        type="search"
        role="combobox"
        aria-label="Search players and teams"
        aria-autocomplete="list"
        aria-controls="search-results"
        :aria-expanded="options.length > 0"
        :aria-activedescendant="activeId"
        placeholder="Search players and teams"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="search"
        class="glass w-full rounded-2xl py-4 pr-12 pl-12 text-lg font-medium outline-none placeholder:text-ink-dim focus:border-accent [&::-webkit-search-cancel-button]:hidden"
        data-testid="search-input"
        @keydown="onKeydown"
      />
      <button
        v-if="query"
        type="button"
        class="absolute top-1/2 right-3 grid size-8 -translate-y-1/2 place-items-center rounded-full text-ink-muted hover:bg-surface-2 hover:text-ink"
        aria-label="Clear search"
        @click="clear"
      >
        <X class="size-4" />
      </button>
    </div>

    <!-- nothing typed: browse every team -->
    <section v-if="!key" class="mt-8" aria-labelledby="browse-heading">
      <h2 id="browse-heading" class="font-display text-xl font-bold tracking-tight uppercase">Browse teams</h2>
      <ul class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        <template v-if="allTeams.length">
          <li v-for="(team, i) in allTeams" :key="team.id" class="rise" :style="{ '--i': i }">
            <RouterLink
              :to="{ name: 'team', params: { id: team.id } }"
              class="flex items-center gap-2.5 rounded-xl border border-line bg-surface p-2.5 transition hover:bg-surface-2"
            >
              <TeamLogo :team="team" :size="32" />
              <!-- Long names take two lines, as tall as the logo, rather than losing their end. -->
              <span class="min-w-0 text-sm leading-4 font-semibold">{{ team.displayName }}</span>
            </RouterLink>
          </li>
        </template>
        <li v-for="n in allTeams.length ? 0 : 12" v-else :key="n" class="skeleton h-[54px] rounded-xl" />
      </ul>
    </section>

    <div v-else id="search-results" role="listbox" aria-label="Search results" class="mt-6 space-y-8">
      <section v-if="teamHits.length" role="group" aria-labelledby="teams-heading">
        <h2 id="teams-heading" class="eyebrow text-ink-muted">Teams</h2>
        <ul class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3" role="presentation">
          <li v-for="(team, i) in teamHits" :key="team.id" role="presentation" class="rise" :style="{ '--i': i }">
            <RouterLink
              :id="`opt-team-${team.id}`"
              :to="{ name: 'team', params: { id: team.id } }"
              role="option"
              :aria-selected="isActive(`opt-team-${team.id}`)"
              tabindex="-1"
              class="flex items-center gap-3 rounded-xl border p-3 transition"
              :class="isActive(`opt-team-${team.id}`) ? 'border-accent bg-surface-2' : 'border-line bg-surface hover:bg-surface-2'"
              data-testid="team-hit"
            >
              <TeamLogo :team="team" :size="36" />
              <span class="min-w-0 flex-1 truncate font-semibold">
                <template v-for="(part, i) in highlight(team.displayName, query)" :key="i">
                  <mark v-if="part.match" class="bg-transparent text-accent">{{ part.text }}</mark>
                  <template v-else>{{ part.text }}</template>
                </template>
              </span>
              <span class="font-display text-sm font-bold text-ink-dim">{{ team.abbreviation }}</span>
            </RouterLink>
          </li>
        </ul>
      </section>

      <section role="group" aria-labelledby="players-heading">
        <h2 id="players-heading" class="eyebrow text-ink-muted">Players</h2>
        <p v-if="key.length < 2" class="mt-2 text-sm text-ink-muted">Keep typing to search players…</p>
        <ul v-else-if="status === 'loading' && !players.length" class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          <li v-for="n in 4" :key="n" class="skeleton h-[70px] rounded-xl" />
        </ul>
        <p v-else-if="status === 'error'" class="mt-2 text-sm text-ink-muted">Player search isn't available right now.</p>
        <p v-else-if="status === 'ready' && !players.length && teamHits.length" class="mt-2 text-sm text-ink-muted">
          No players match “{{ query.trim() }}”.
        </p>
        <ul
          v-else-if="players.length"
          class="mt-2 grid grid-cols-1 gap-2 transition-opacity sm:grid-cols-2 xl:grid-cols-3"
          :class="refreshing ? 'opacity-50' : ''"
          role="presentation"
        >
          <li v-for="(player, i) in players" :key="player.id" role="presentation" class="rise" :style="{ '--i': i }">
            <RouterLink
              :id="`opt-player-${player.id}`"
              :to="{ name: 'player', params: { id: player.id } }"
              role="option"
              :aria-selected="isActive(`opt-player-${player.id}`)"
              tabindex="-1"
              class="flex items-center gap-3 rounded-xl border p-3 transition"
              :class="isActive(`opt-player-${player.id}`) ? 'border-accent bg-surface-2' : 'border-line bg-surface hover:bg-surface-2'"
              data-testid="player-hit"
            >
              <Headshot
                :src="player.headshot"
                :name="player.name"
                :size="44"
                :color="player.team ? teamAccent(player.team, settings.theme) : null"
              />
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold">
                  <template v-for="(part, i) in highlight(player.name, query)" :key="i">
                    <mark v-if="part.match" class="bg-transparent text-accent">{{ part.text }}</mark>
                    <template v-else>{{ part.text }}</template>
                  </template>
                </span>
                <span class="mt-0.5 flex items-center gap-1.5 truncate text-xs text-ink-muted">
                  <TeamLogo v-if="player.team" :team="player.team" :size="16" />
                  {{ [player.team?.displayName, player.position, player.jersey ? `#${player.jersey}` : null].filter(Boolean).join(' · ') }}
                </span>
              </span>
              <span v-if="!player.active" class="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-ink-muted">Retired</span>
            </RouterLink>
          </li>
        </ul>
      </section>

      <StateMessage v-if="nothingFound" :icon="SearchX" title="No matches" :body="`Nothing found for “${query.trim()}”. Try a last name or a city.`" />
    </div>
  </div>
</template>
