import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RouteLocationNormalized } from 'vue-router'
import { morphKeyFor, playerMorph, prepareMorph, trackMorphClicks } from './morph'

const route = (name: string, id: string) => ({ name, params: { id } }) as unknown as RouteLocationNormalized

beforeAll(() => {
  trackMorphClicks()
  // The test DOM has no layout: give every element a visible box.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 10,
    y: 10,
    top: 10,
    left: 10,
    right: 60,
    bottom: 60,
    width: 50,
    height: 50,
    toJSON: () => ({}),
  })
})
afterEach(() => (document.body.innerHTML = ''))

describe('morph keys', () => {
  it('reads the player from an ESPN headshot URL', () => {
    expect(playerMorph('https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/3112335.png&w=160&h=116')).toBe(
      'player:3112335',
    )
    expect(playerMorph(null)).toBeUndefined()
    expect(playerMorph('https://example.com/photo.png')).toBeUndefined()
  })

  it('knows which pages have a header to fly into', () => {
    expect(morphKeyFor(route('team', '18'))).toBe('team:18')
    expect(morphKeyFor(route('player', '42'))).toBe('player:42')
    expect(morphKeyFor(route('game', '401'))).toBe('game:401')
    expect(morphKeyFor(route('standings', ''))).toBeNull()
  })
})

describe('prepareMorph', () => {
  it('flies the tapped logo into the header of the page it opens', async () => {
    document.body.innerHTML = `
      <main id="main">
        <a href="/team/18"><img data-morph="team:2"><img id="tapped" data-morph="team:18"></a>
      </main>`
    document.getElementById('tapped')!.click()
    const morph = prepareMorph(route('team', '18'), false)!
    expect(document.getElementById('tapped')!.style.viewTransitionName).toBe('morph')

    document.body.innerHTML += '<div id="header" data-morph="team:18" data-morph-hero></div>'
    await morph.attach()
    expect(document.getElementById('header')!.style.viewTransitionName).toBe('morph')
    morph.done()
    expect(document.getElementById('header')!.style.viewTransitionName).toBe('')
  })

  it('grows a tapped game card itself into the game page, not a logo inside it', () => {
    document.body.innerHTML = '<a id="card" href="/game/401" data-morph="game:401"><img id="logo" data-morph="team:18"></a>'
    document.getElementById('logo')!.click()
    expect(prepareMorph(route('game', '401'), false)).not.toBeNull()
    expect(document.getElementById('card')!.style.viewTransitionName).toBe('morph')
    expect(document.getElementById('logo')!.style.viewTransitionName).toBe('')
  })

  it('does nothing for links to pages without a header', () => {
    document.body.innerHTML = '<a href="/standings"><img id="logo" data-morph="team:18"></a>'
    document.getElementById('logo')!.click()
    expect(prepareMorph(route('standings', ''), false)).toBeNull()
    expect(document.getElementById('logo')!.style.viewTransitionName).toBe('')
  })

  it('flies the header back into the list when going back', async () => {
    document.body.innerHTML = '<main id="main"><div id="header" data-morph="player:42" data-morph-hero></div></main>'
    const morph = prepareMorph(route('team', '18'), true)!
    expect(document.getElementById('header')!.style.viewTransitionName).toBe('morph')

    document.body.innerHTML = '<main id="main"><span id="row" data-morph="player:42"></span></main>'
    await morph.attach()
    expect(document.getElementById('row')!.style.viewTransitionName).toBe('morph')
  })
})
