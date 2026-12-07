import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation, type NavigateFunction, useNavigate } from 'react-router-dom'
import { cameFrom, useScrollMemory } from '../src/scroll'

// A page 5000px tall in a 800px window; scrollTo moves scrollY like a browser would.
let y = 0
beforeEach(() => {
  y = 0
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, get: () => 5000 })
  window.scrollTo = vi.fn((o: ScrollToOptions) => {
    y = o.top ?? y
  }) as unknown as typeof window.scrollTo
})

const scrollBy = (to: number) => {
  y = to
  window.dispatchEvent(new Event('scroll'))
}

let go: NavigateFunction
let here: ReturnType<typeof useLocation>
function Shell() {
  useScrollMemory()
  go = useNavigate()
  here = useLocation()
  return <div id="activities">list</div>
}

function mount(path = '/') {
  const router = createMemoryRouter([{ path: '*', element: <Shell /> }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}
const nav = async (to: string | number, opts?: { replace?: boolean }) => {
  await act(async () => {
    if (typeof to === 'number') await go(to)
    else await go(to, opts)
  })
  // Let the follow loop run a few frames.
  await act(() => new Promise((r) => setTimeout(r, 120)))
}

describe('scroll memory', () => {
  it('opens a new page at the top', async () => {
    mount('/')
    scrollBy(1200)
    await nav('/activity/1')
    expect(y).toBe(0)
  })

  it('returns to where the reader was on Back', async () => {
    mount('/')
    scrollBy(1840)
    await nav('/activity/7')
    expect(y).toBe(0)
    scrollBy(300)
    await nav(-1)
    expect(here.pathname).toBe('/')
    expect(y).toBe(1840)
    await nav(1)
    expect(here.pathname).toBe('/activity/7')
    expect(y).toBe(300)
  })

  it('does not jump when only the filters (query string) change', async () => {
    mount('/')
    scrollBy(900)
    await nav('/?category=sport')
    expect(y).toBe(900)
  })

  it('remembers which page an entry was opened from', async () => {
    mount('/?district=Yasamal')
    await nav('/activity/3')
    const opened = here.key
    expect(cameFrom(opened)).toBe('/?district=Yasamal')
    // Replacing the entry (e.g. editing then landing back) keeps the origin.
    await nav('/activity/3?tab=people', { replace: true })
    expect(cameFrom(here.key)).toBe('/?district=Yasamal')
    expect(cameFrom('nope')).toBeNull()
  })

  it('the very first page has no origin', () => {
    mount('/activity/9')
    expect(cameFrom(here.key)).toBeNull()
  })

  it('stops following as soon as the reader scrolls', async () => {
    mount('/')
    scrollBy(2000)
    await nav('/x')
    await act(async () => {
      go(-1)
    })
    window.dispatchEvent(new Event('wheel'))
    const calls = (window.scrollTo as ReturnType<typeof vi.fn>).mock.calls.length
    await act(() => new Promise((r) => setTimeout(r, 100)))
    expect((window.scrollTo as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls)
  })
})
