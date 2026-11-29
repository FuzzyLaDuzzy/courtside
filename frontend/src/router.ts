import { createRouter, createWebHistory } from 'vue-router'
import type { Tab } from '@/components/layout/nav'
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
      meta: { title: 'Player', tab: 'search', detail: true },
    },
    {
      path: '/team/:id(\\d+)',
      name: 'team',
      component: () => import('@/views/TeamView.vue'),
      meta: { title: 'Team', tab: 'standings', detail: true },
    },
    {
      path: '/standings',
      name: 'standings',
      component: () => import('@/views/StandingsView.vue'),
      meta: { title: 'Standings', tab: 'standings' },
    },
    { path: '/search', name: 'search', component: () => import('@/views/SearchView.vue'), meta: { title: 'Search', tab: 'search' } },
    {
      path: '/favorites',
      name: 'favorites',
      component: () => import('@/views/FavoritesView.vue'),
      meta: { title: 'Favorites', tab: 'favorites' },
    },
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

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · Courtside` : 'Courtside'
})
