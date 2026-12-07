import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

// Per history entry, for this page load only. (The first entry of every load is keyed
// "default", so keeping these across reloads would mix up different pages.)
const positions = new Map<string, number>()
// Where each entry was opened from (path + query), for "back to the list" links.
const openedFrom = new Map<string, string>()

/** The in-app address the given history entry was opened from, if it was opened inside the site. */
export const cameFrom = (key: string) => openedFrom.get(key) ?? null

/**
 * New page → start at the top. Back/forward → return to where the reader was on that
 * history entry, waiting for content that loads after the page mounts (lists, lazy chunks).
 */
export function useScrollMemory() {
  const location = useLocation()
  const navType = useNavigationType()
  const keyRef = useRef(location.key)

  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
  }, [])

  // Remember the position of the history entry being shown.
  useEffect(() => {
    const onScroll = () => {
      positions.set(keyRef.current, window.scrollY)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const prevPath = useRef<string | null>(null)
  const prevKey = useRef<string | null>(null)
  const prevHref = useRef('')

  useLayoutEffect(() => {
    // A pushed entry was opened from the one before it; a replaced one keeps its origin.
    if (prevKey.current && prevKey.current !== location.key) {
      if (navType === 'PUSH') openedFrom.set(location.key, prevHref.current!)
      else if (navType === 'REPLACE' && openedFrom.has(prevKey.current)) openedFrom.set(location.key, openedFrom.get(prevKey.current)!)
    }
    prevKey.current = location.key
    prevHref.current = location.pathname + location.search
    keyRef.current = location.key
    // Filters and search rewrite the query string of the same page: that is not a new page.
    const samePage = prevPath.current === location.pathname
    prevPath.current = location.pathname
    // Back/forward: where the reader left this entry wins over its #anchor.
    const target = navType === 'POP' ? positions.get(location.key) : undefined
    if (location.hash && target === undefined) {
      const el = document.querySelector<HTMLElement>(location.hash)
      // Same page: glide there. New page: jump, and keep up while content above it loads.
      if (samePage) {
        el?.scrollIntoView({ behavior: 'smooth' })
        return
      }
      return follow(() => {
        const node = document.querySelector<HTMLElement>(location.hash)
        if (!node) return null
        const margin = parseFloat(getComputedStyle(node).scrollMarginTop) || 0
        return node.getBoundingClientRect().top + window.scrollY - margin
      })
    }
    if (!target) {
      if (!samePage) window.scrollTo({ top: 0 })
      positions.set(location.key, window.scrollY)
      return
    }
    return follow(() => target)
  }, [location.key, location.hash, navType])
}

/**
 * Keep the page at a position that may move or be out of reach while the page is still
 * loading (lists, lazy chunks, images). Stops once it has held still for a moment, after
 * a few seconds, or as soon as the reader scrolls on their own.
 */
function follow(where: () => number | null) {
  let frame = 0
  let stopped = false
  let still = 0
  const until = performance.now() + 4000
  const events = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const
  const stop = () => {
    stopped = true
    cancelAnimationFrame(frame)
    for (const t of events) window.removeEventListener(t, stop)
  }
  for (const t of events) window.addEventListener(t, stop, { passive: true })
  const tick = () => {
    if (stopped) return
    const want = where()
    if (want !== null) {
      const max = document.documentElement.scrollHeight - window.innerHeight
      const top = Math.max(0, Math.min(want, max))
      if (Math.abs(window.scrollY - top) > 1) {
        window.scrollTo({ top })
        still = 0
      } else if (max >= want) still++
    }
    // ~0.4s without having to move again (and the spot within reach) counts as settled.
    if (still > 24 || performance.now() > until) return stop()
    frame = requestAnimationFrame(tick)
  }
  tick()
  return stop
}
