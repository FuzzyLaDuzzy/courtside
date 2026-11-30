import { nextTick } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import type { Tab } from '@/components/layout/nav'
import { viewTransitions } from '@/lib/motion'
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
    if (savedPosition) return savedPosition
    if (to.path !== from.path) return { top: 0 }
  },
})

/*
 * Page changes run inside a View Transition when the browser supports it: the old
 * page is captured, the navigation finishes, and the new page animates in (see
 * main.css). Query-only changes (date strip, search box) don't animate.
 */
router.beforeResolve((to, from) => {
  const start = viewTransitions()
  if (!start || !from.matched.length || to.path === from.path) return
  return new Promise<void>((resolve) => {
    start(async () => {
      const rendered = new Promise<void>((done) => {
        const stop = router.afterEach(() => {
          stop()
          void nextTick(() => done())
        })
        setTimeout(done, 1000) // never hold the screen if something goes wrong
      })
      resolve()
      await rendered
    })
  })
})

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · Courtside` : 'Courtside'
})
