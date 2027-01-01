import { House, ListOrdered, Medal, Newspaper, Search, Shield, Sparkles, Star, Swords, Target, UserRoundSearch, Users } from '@lucide/vue'
import type { Component } from 'vue'

export type Tab = 'home' | 'last-night' | 'teams' | 'players' | 'standings' | 'news' | 'picks' | 'guess' | 'matchup' | 'search' | 'favorites' | 'ask'

export interface NavItem {
  tab: Tab
  to: string
  label: string
  icon: Component
  /** Only shown when the server has AI set up. */
  ai?: boolean
}

/** Sidebar (desktop). */
export const NAV_ITEMS: NavItem[] = [
  { tab: 'home', to: '/', label: 'Home', icon: House },
  { tab: 'last-night', to: '/last-night', label: 'Last night', icon: Medal },
  { tab: 'teams', to: '/teams', label: 'Teams', icon: Shield },
  { tab: 'players', to: '/players', label: 'Players', icon: Users },
  { tab: 'standings', to: '/standings', label: 'Standings', icon: ListOrdered },
  { tab: 'news', to: '/news', label: 'News', icon: Newspaper },
  { tab: 'picks', to: '/picks', label: 'Picks', icon: Target },
  { tab: 'guess', to: '/guess', label: 'Guess the player', icon: UserRoundSearch },
  { tab: 'matchup', to: '/matchup', label: 'Matchup sim', icon: Swords },
  { tab: 'search', to: '/search', label: 'Search', icon: Search },
  { tab: 'favorites', to: '/favorites', label: 'Favorites', icon: Star },
  { tab: 'ask', to: '/ask', label: 'Ask Courtside', icon: Sparkles, ai: true },
]

/** Bottom tab bar (phones): five fit. Search and Ask live in the top bar; Last night, Guess the player, News and Picks are linked from Home, the matchup sim from Teams and games. */
export const MOBILE_TABS: NavItem[] = NAV_ITEMS.filter((item) => !['search', 'ask', 'last-night', 'news', 'picks', 'guess', 'matchup'].includes(item.tab))
