import { House, ListOrdered, Search, Shield, Star, Users } from '@lucide/vue'
import type { Component } from 'vue'

export type Tab = 'home' | 'teams' | 'players' | 'standings' | 'search' | 'favorites'

export interface NavItem {
  tab: Tab
  to: string
  label: string
  icon: Component
}

/** Sidebar (desktop). */
export const NAV_ITEMS: NavItem[] = [
  { tab: 'home', to: '/', label: 'Home', icon: House },
  { tab: 'teams', to: '/teams', label: 'Teams', icon: Shield },
  { tab: 'players', to: '/players', label: 'Players', icon: Users },
  { tab: 'standings', to: '/standings', label: 'Standings', icon: ListOrdered },
  { tab: 'search', to: '/search', label: 'Search', icon: Search },
  { tab: 'favorites', to: '/favorites', label: 'Favorites', icon: Star },
]

/** Bottom tab bar (phones): five fit; Search lives in the top bar instead. */
export const MOBILE_TABS: NavItem[] = NAV_ITEMS.filter((item) => item.tab !== 'search')
