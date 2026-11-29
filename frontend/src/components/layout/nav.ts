import { House, ListOrdered, Search, Star } from '@lucide/vue'
import type { Component } from 'vue'

export type Tab = 'home' | 'standings' | 'search' | 'favorites'

export interface NavItem {
  tab: Tab
  to: string
  label: string
  icon: Component
}

export const NAV_ITEMS: NavItem[] = [
  { tab: 'home', to: '/', label: 'Home', icon: House },
  { tab: 'standings', to: '/standings', label: 'Standings', icon: ListOrdered },
  { tab: 'search', to: '/search', label: 'Search', icon: Search },
  { tab: 'favorites', to: '/favorites', label: 'Favorites', icon: Star },
]
