import type { RouteLocationNormalized } from 'vue-router'

/**
 * Shared-element page transitions: a tapped team logo or player photo flies into the header of
 * the page it opens, and back into the list when you go back.
 *
 * Elements opt in with `data-morph="team:18"`, `"player:3112335"` or `"game:401910054"` (TeamLogo,
 * Headshot and GameCard do it themselves); page headers add `data-morph-hero`. Only one pair is named per
 * navigation, and only for that transition, because a view-transition-name must be unique.
 */

const NAME = 'morph'

export const teamMorph = (id: string) => `team:${id}`

/** ESPN headshot URLs carry the player's id (…/players/full/3112335.png). */
export function playerMorph(headshot: string | null | undefined): string | undefined {
  const match = headshot ? /\/players\/full\/(\d+)\.png/.exec(headshot) : null
  return match ? `player:${match[1]}` : undefined
}

/** The element a page header shows for this route, if any. */
export function morphKeyFor(route: Pick<RouteLocationNormalized, 'name' | 'params'>): string | null {
  const id = route.params.id
  if (typeof id !== 'string') return null
  if (route.name === 'team') return teamMorph(id)
  if (route.name === 'player') return `player:${id}`
  if (route.name === 'game') return `game:${id}`
  return null
}

let lastClick: { link: Element; at: number } | null = null
/** The image that is flying to a page that may still be loading (its skeleton shows it). */
let flying: { key: string; src: string } | null = null

/** The tapped logo or photo on its way to this page's header, so a loading page can show it already. */
export function flyingImage(key: string): string | undefined {
  return flying?.key === key ? flying.src : undefined
}

/** Remember which link was tapped, to fly something out of it. */
export function trackMorphClicks(): void {
  document.addEventListener(
    'click',
    (event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      lastClick = link ? { link, at: Date.now() } : null
    },
    true,
  )
}

function inView(el: Element): boolean {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth
}

const withKey = (root: ParentNode, key: string) => [...root.querySelectorAll<HTMLElement>(`[data-morph="${CSS.escape(key)}"]`)]

export interface Morph {
  /** After the new page renders: find where the element lands. */
  attach(): Promise<void>
  /** After the transition: drop the names again. */
  done(): void
}

/** Before the old page is captured: name the element that will fly, if there is one. */
export function prepareMorph(to: RouteLocationNormalized, back: boolean): Morph | null {
  const click = lastClick && Date.now() - lastClick.at < 1500 ? lastClick : null
  lastClick = null

  let key: string | null
  let source: HTMLElement | undefined
  if (back) {
    source = document.querySelector<HTMLElement>('#main [data-morph-hero]') ?? undefined
    key = source?.dataset.morph ?? null
  } else {
    key = morphKeyFor(to)
    // The tapped link itself (a game card) or a logo or photo inside it.
    source = key && click ? (click.link.matches(`[data-morph="${CSS.escape(key)}"]`) ? (click.link as HTMLElement) : withKey(click.link, key)[0]) : undefined
  }
  flying = null
  if (!key || !source || !inView(source)) return null

  const image = source instanceof HTMLImageElement ? source : source.querySelector('img')
  if (!back && image?.currentSrc) flying = { key, src: image.currentSrc }
  const from = source
  const morphKey = key
  let target: HTMLElement | undefined
  from.style.viewTransitionName = NAME
  return {
    async attach() {
      // Going back, the list scrolls to where it was first (a timer, not a frame: the browser
      // draws no frames until this update is done).
      if (back) await new Promise((resolve) => setTimeout(resolve, 0))
      const candidates = withKey(document, morphKey).filter((el) => el !== from)
      target = back
        ? candidates.find((el) => !el.hasAttribute('data-morph-hero') && inView(el))
        : candidates.find((el) => el.hasAttribute('data-morph-hero'))
      if (target) target.style.viewTransitionName = NAME
    },
    done() {
      from.style.viewTransitionName = ''
      if (target) target.style.viewTransitionName = ''
    },
  }
}
