<script setup lang="ts">
import { CalendarDays, ChevronLeft, ChevronRight } from '@lucide/vue'
import { computed, ref } from 'vue'
import { dayToInput, formatDay, inputToDay, relativeDay, shiftDay } from '@/lib/dates'

const props = defineProps<{ today: string; gameDays?: ReadonlySet<string> | null }>()
const selected = defineModel<string>({ required: true })

const picker = ref<HTMLInputElement | null>(null)

const days = computed(() =>
  [-3, -2, -1, 0, 1, 2, 3].map((offset) => {
    const day = shiftDay(selected.value, offset)
    return {
      day,
      offset,
      weekday: relativeDay(day, props.today) === 'Today' ? 'Today' : formatDay(day, { weekday: 'short' }),
      date: formatDay(day, { day: 'numeric' }),
      month: formatDay(day, { month: 'short' }),
      isToday: day === props.today,
      empty: props.gameDays ? !props.gameDays.has(day) : false,
      label: formatDay(day, { weekday: 'long', month: 'long', day: 'numeric' }),
    }
  }),
)

function openPicker() {
  const input = picker.value
  if (!input) return
  try {
    input.showPicker()
  } catch {
    input.focus()
    input.click()
  }
}

function onPick(event: Event) {
  const day = inputToDay((event.target as HTMLInputElement).value)
  if (day) selected.value = day
}
</script>

<template>
  <div class="flex items-center gap-1.5 sm:gap-2" role="group" aria-label="Choose a day">
    <button
      type="button"
      class="hidden size-10 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink-muted transition hover:bg-surface-2 hover:text-ink sm:grid"
      aria-label="Previous day"
      @click="selected = shiftDay(selected, -1)"
    >
      <ChevronLeft class="size-5" />
    </button>

    <ol class="flex min-w-0 flex-1 gap-1.5">
      <li
        v-for="item in days"
        :key="item.day"
        class="min-w-0 flex-1"
        :class="Math.abs(item.offset) === 3 ? 'hidden sm:block' : ''"
      >
        <button
          type="button"
          class="relative flex w-full flex-col items-center rounded-xl border py-1.5 transition"
          :class="
            item.day === selected
              ? 'border-transparent bg-accent text-accent-ink shadow-[0_8px_24px_-10px_var(--c-accent)]'
              : 'border-line bg-surface hover:bg-surface-2 ' + (item.empty ? 'text-ink-dim' : 'text-ink')
          "
          :aria-current="item.day === selected ? 'date' : undefined"
          :aria-label="`${item.label}${item.empty ? ', no games' : ''}`"
          data-testid="date-pill"
          @click="selected = item.day"
        >
          <span class="eyebrow text-[10px] leading-tight opacity-80">{{ item.weekday }}</span>
          <span class="font-display text-xl leading-tight font-bold tabular">{{ item.date }}</span>
          <span
            v-if="item.isToday && item.day !== selected"
            class="absolute bottom-1 size-1 rounded-full bg-accent"
            aria-hidden="true"
          />
        </button>
      </li>
    </ol>

    <button
      type="button"
      class="hidden size-10 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink-muted transition hover:bg-surface-2 hover:text-ink sm:grid"
      aria-label="Next day"
      @click="selected = shiftDay(selected, 1)"
    >
      <ChevronRight class="size-5" />
    </button>

    <div class="relative shrink-0">
      <button
        type="button"
        class="grid size-10 place-items-center rounded-full border border-line bg-surface text-ink-muted transition hover:bg-surface-2 hover:text-ink"
        aria-label="Pick a date"
        @click="openPicker"
      >
        <CalendarDays class="size-5" />
      </button>
      <input
        ref="picker"
        type="date"
        class="pointer-events-none absolute inset-0 size-full opacity-0"
        tabindex="-1"
        aria-hidden="true"
        :value="dayToInput(selected)"
        @change="onPick"
      />
    </div>
  </div>
</template>
