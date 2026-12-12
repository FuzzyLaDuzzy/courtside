import { mount, RouterLinkStub } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { SeasonSeries, SeriesGame, TeamRef } from '@/api/types'
import SeriesList from './SeriesList.vue'

const team = (id: string, abbreviation: string): TeamRef => ({
  id,
  abbreviation,
  name: abbreviation,
  displayName: abbreviation,
  location: null,
  color: null,
  altColor: null,
  logo: null,
  logoDark: null,
})
const game = (id: string, over: Partial<SeriesGame> = {}): SeriesGame => ({
  id,
  date: '2026-11-28T00:00Z',
  state: 'pre',
  status: '7:30 PM',
  awayId: '14',
  homeId: '18',
  awayScore: null,
  homeScore: null,
  winnerId: null,
  ...over,
})
const regular: SeasonSeries = {
  title: 'Regular Season Series',
  summary: 'MIA leads series 1-0',
  games: [
    game('this', { state: 'post', status: 'Final', awayScore: 108, homeScore: 105, winnerId: '14' }),
    game('next', { date: '2026-12-13T01:30Z', awayId: '18', homeId: '14' }),
    game('off', { state: 'post', status: 'Postponed', awayScore: 0, homeScore: 0 }),
  ],
}
const mountList = (series: SeasonSeries[]) =>
  mount(SeriesList, {
    props: { series, gameId: 'this', away: team('14', 'MIA'), home: team('18', 'NY') },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })

describe('SeriesList', () => {
  it('lists every meeting: this game marked, the others linked', () => {
    const wrapper = mountList([regular])
    expect(wrapper.text()).toContain('MIA leads series 1-0')
    expect(wrapper.text()).not.toContain('Regular Season Series') // one series: no title needed
    const [current, next, postponed] = wrapper.findAll('[data-testid="series-game"]')

    expect(current!.text()).toContain('This game')
    expect(current!.findComponent(RouterLinkStub).exists()).toBe(false)
    expect(current!.find('.font-bold').text()).toBe('108') // the winner
    expect(current!.text()).toContain('105')

    expect(next!.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'game', params: { id: 'next' } })
    expect(next!.text()).toContain('NY @ MIA')
    expect(next!.text()).not.toMatch(/\b0\b/) // not played: no 0-0

    expect(postponed!.text()).toContain('Postponed')
    expect(postponed!.text()).not.toMatch(/\b0\b/)
    expect(postponed!.find('.font-bold').exists()).toBe(false)
  })

  it('names each series when the playoffs bring two', () => {
    const playoff: SeasonSeries = { title: 'East First Round', summary: 'Series tied 1-1', games: [game('p1')] }
    const wrapper = mountList([playoff, regular])
    expect(wrapper.text()).toContain('East First Round')
    expect(wrapper.text()).toContain('Regular Season Series')
  })
})
