import { mount, RouterLinkStub } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { TeamRef } from '@/api/types'
import InjuryReport from './InjuryReport.vue'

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
const sides = [
  { side: 'away' as const, team: team('14', 'MIA'), accent: '#98002e' },
  { side: 'home' as const, team: team('18', 'NY'), accent: '#006bb6' },
]
const mountReport = (injuries: InstanceType<typeof InjuryReport>['$props']['injuries']) =>
  mount(InjuryReport, { props: { injuries, sides }, global: { stubs: { RouterLink: RouterLinkStub } } })

describe('InjuryReport', () => {
  it("lists each team's injured players, linking to them", () => {
    const wrapper = mountReport([
      { teamId: '14', players: [] },
      { teamId: '18', players: [{ id: '4431823', name: 'M. McBride', injury: 'Out (Groin)' }] },
    ])
    const players = wrapper.findAll('[data-testid="injured-player"]')
    expect(players).toHaveLength(1)
    expect(players[0]!.text()).toContain('M. McBride')
    expect(players[0]!.text()).toContain('Out (Groin)')
    expect(players[0]!.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'player', params: { id: '4431823' } })
    expect(wrapper.text()).toContain('None reported') // MIA
  })

  it("says so for a team ESPN doesn't list", () => {
    const wrapper = mountReport([{ teamId: '18', players: [{ id: '1', name: 'A. Player', injury: 'Out' }] }])
    expect(wrapper.text()).toContain('MIA')
    expect(wrapper.text()).toContain('None reported')
  })
})
