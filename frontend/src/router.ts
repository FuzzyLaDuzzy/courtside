import { nextTick } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import type { Tab } from '@/components/layout/nav'
import { takeGoingBack } from '@/back'
import { prepareMorph } from '@/lib/morph'
import { supportsViewTransitions, viewTransitions } from '@/lib/motion'
import HomeView from '@/views/HomeView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    /** Which main tab is highlighted while on this route. */
    tab?: Tab
    /** Detail page: shows a back button in the mobile top bar. */
    detail?: boolean
  }
}

/**
 * Whether the router put the page on screen back where it was left (back, forward, reload)
 * rather than at the top. Set after the page renders, before timers it starts then run.
 */
export let restoredScroll = false

/**
 * Without View Transitions (phones) the old page leaves before the new one is there (App.vue).
 * Its place waits for it: set sooner, it would be cut to the height of the page that's leaving.
 */
let place: ScrollToOptions | null = null
/** The new page is in the document. */
export function pageEntered() {
  if (place) window.scrollTo(place)
  place = null
}

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomeView, meta: { title: 'Scores', tab: 'home' } },
    {
      path: '/game/:id(\\d+)',
      name: 'game',
      component: () => import('@/views/GameView.vue'),
      meta: { title: 'Game', tab: 'home', detail: true },
    },
    {
      path: '/player/:id(\\d+)',
      name: 'player',
      component: () => import('@/views/PlayerView.vue'),
      meta: { title: 'Player', tab: 'players', detail: true },
    },
    {
      path: '/team/:id(\\d+)',
      name: 'team',
      component: () => import('@/views/TeamView.vue'),
      meta: { title: 'Team', tab: 'teams', detail: true },
    },
    {
      path: '/team/:id(\\d+)/schedule',
      name: 'team-schedule',
      component: () => import('@/views/TeamScheduleView.vue'),
      meta: { title: 'Schedule', tab: 'teams', detail: true },
    },
    {
      path: '/teams',
      name: 'teams',
      component: () => import('@/views/TeamsView.vue'),
      meta: { title: 'Teams', tab: 'teams' },
    },
    {
      path: '/players',
      name: 'players',
      component: () => import('@/views/PlayersView.vue'),
      meta: { title: 'Players', tab: 'players' },
    },
    {
      path: '/standings',
      name: 'standings',
      component: () => import('@/views/StandingsView.vue'),
      meta: { title: 'Standings', tab: 'standings' },
    },
    {
      path: '/standings/odds',
      name: 'odds',
      component: () => import('@/views/OddsView.vue'),
      meta: { title: 'Playoff odds', tab: 'standings' },
    },
    {
      path: '/standings/accuracy',
      name: 'accuracy',
      component: () => import('@/views/AccuracyView.vue'),
      meta: { title: 'Model check', tab: 'standings' },
    },
    {
      path: '/standings/lottery',
      name: 'lottery',
      component: () => import('@/views/LotteryView.vue'),
      meta: { title: 'Draft lottery', tab: 'standings' },
    },
    { path: '/last-night', name: 'last-night', component: () => import('@/views/LastNightView.vue'), meta: { title: 'Last night', tab: 'last-night' } },
    { path: '/picks', name: 'picks', component: () => import('@/views/PicksView.vue'), meta: { title: 'Picks', tab: 'picks' } },
    { path: '/guess', name: 'guess', component: () => import('@/views/GuessView.vue'), meta: { title: 'Guess the player', tab: 'guess' } },
    { path: '/news', name: 'news', component: () => import('@/views/NewsView.vue'), meta: { title: 'News', tab: 'news' } },
    { path: '/news/:id(\\d+)', name: 'story', component: () => import('@/views/StoryView.vue'), meta: { title: 'News', tab: 'news', detail: true } },
    {
      path: '/matchup',
      name: 'matchup',
      component: () => import('@/views/MatchupView.vue'),
      meta: { title: 'Matchup sim', tab: 'matchup' },
    },
    { path: '/search', name: 'search', component: () => import('@/views/SearchView.vue'), meta: { title: 'Search', tab: 'search' } },
    {
      path: '/favorites',
      name: 'favorites',
      component: () => import('@/views/FavoritesView.vue'),
      meta: { title: 'Favorites', tab: 'favorites' },
    },
    { path: '/ask', name: 'ask', component: () => import('@/views/AskView.vue'), meta: { title: 'Ask', tab: 'ask' } },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/views/NotFoundView.vue'),
      meta: { title: 'Not found' },
    },
  ],
  scrollBehavior(to, from, savedPosition) {
    restoredScroll = Boolean(savedPosition)
    if (to.path === from.path) return savedPosition ?? undefined
    const position = savedPosition ?? { top: 0 }
    if (supportsViewTransitions || !from.matched.length) return position
    place = position
  },
})

/** Position in the browser history of the page on screen (Vue Router keeps it in history.state). */
let position = 0
const historyPosition = (): number | undefined => {
  const value: unknown = window.history.state?.position
  return typeof value === 'number' ? value : undefined
}

/** The page transition still running, if any. */
let running: { skipTransition?: () => void } | null = null

/*
 * Page changes run inside a View Transition when the browser supports it: the old
 * page is captured, the navigation finishes, and the new page animates in (see
 * main.css), in reverse when going back. Query-only changes (date strip, search box)
 * don't animate.
 */
router.beforeResolve((to, from) => {
  const back = takeGoingBack() || (historyPosition() ?? position) < position
  document.documentElement.dataset.nav = back ? 'back' : 'forward'
  // Tapped again before the last page finished animating in: finish it now rather than wait.
  running?.skipTransition?.()
  // After the first page, the page transition is the entrance: items stop rising in one by one
  // (main.css), which would otherwise keep the browser restyling the page through each change.
  if (from.matched.length) document.documentElement.classList.add('settled')
  const start = viewTransitions()
  if (!start || !from.matched.length || to.path === from.path) return
  const morph = prepareMorph(to, back)
  const main = document.getElementById('main')
  main?.classList.add('is-changing')
  return new Promise<void>((resolve) => {
    // The browser starts the transition on its next frame; a page that isn't drawing frames
    // (in the background) would never get there, so never hold the navigation for long.
    setTimeout(resolve, 1000)
    const transition = start(async () => {
      const rendered = new Promise<void>((done) => {
        const stop = router.afterEach(() => {
          stop()
          void nextTick(() => done())
        })
        setTimeout(done, 1000) // never hold the screen if something goes wrong
      })
      resolve()
      await rendered
      await morph?.attach()
    })
    running = transition
    void transition.finished
      .catch(() => {})
      .finally(() => {
        if (running === transition) {
          running = null
          main?.classList.remove('is-changing')
        }
        morph?.done()
      })
  })
})

router.afterEach((to) => {
  position = historyPosition() ?? position
  document.title = to.meta.title ? `${to.meta.title} · Courtside` : 'Courtside'
})
