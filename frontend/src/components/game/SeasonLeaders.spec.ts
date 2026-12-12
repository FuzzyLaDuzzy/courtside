import { mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import type { Leader, TeamRef } from '@/api/types'
import SeasonLeaders from './SeasonLeaders.vue'

const team: TeamRef = {
  id: '15',
  abbreviation: 'MIL',
  name: 'Bucks',
  displayName: 'Milwaukee Bucks',
  location: 'Milwaukee',
  color: null,
  altColor: null,
  logo: null,
  logoDark: null,
}
const leader = (athleteId: string, shortName: string, value: string, stat: string): Leader => ({
  athleteId,
  name: shortName,
  shortName,
  headshot: null,
  value,
  stat,
})

describe('SeasonLeaders', () => {
  it('lists a player who leads two stats once, with both', () => {
    const wrapper = mount(SeasonLeaders, {
      props: {
        teams: [
          {
            team,
            accent: '#00471b',
            leaders: {
              teamId: '15',
              leaders: [leader('1', 'T. Herro', '21.9', 'PPG'), leader('1', 'T. Herro', '4.7', 'APG'), leader('2', 'K. Ware', '7.6', 'RPG')],
            },
          },
        ],
      },
      // The team logo reads the theme from the settings store.
      global: { plugins: [createPinia()], stubs: { RouterLink: RouterLinkStub } },
    })
    const rows = wrapper.findAllComponents(RouterLinkStub) // one link per row
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('T. Herro')
    expect(rows[1]!.text()).toContain('K. Ware')
    expect(rows[0]!.text()).toContain('21.9')
    expect(rows[0]!.text()).toContain('PPG')
    expect(rows[0]!.text()).toContain('4.7')
    expect(rows[0]!.text()).toContain('APG')
    expect(rows[0]!.props('to')).toEqual({ name: 'player', params: { id: '1' } })
  })
})
