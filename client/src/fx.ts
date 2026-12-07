import { useSyncExternalStore } from 'react'

/** Tiny external store helper. */
function store<T>(initial: T) {
  let value = initial
  const subs = new Set<() => void>()
  return {
    get: () => value,
    set(next: T) {
      value = next
      subs.forEach((f) => f())
    },
    subscribe(f: () => void) {
      subs.add(f)
      return () => subs.delete(f)
    },
  }
}

/* ---------- Theme ---------- */
export type Theme = 'light' | 'dark'
const THEME_KEY = 'gencplus.theme'

function initialTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY)
  if (saved === 'light' || saved === 'dark') return saved
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const themeStore = store<Theme>(initialTheme())

function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#12110f' : '#f4f1ea')
}
applyTheme(themeStore.get())

export function useTheme() {
  const theme = useSyncExternalStore(themeStore.subscribe, themeStore.get)
  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    localStorage.setItem(THEME_KEY, next)
    applyTheme(next)
    themeStore.set(next)
  }
  return { theme, toggle }
}

/* ---------- Toasts ---------- */
export type Toast = { id: number; text: string; kind: 'ok' | 'error' | 'info' }
const toastStore = store<Toast[]>([])
let toastId = 0

export function toast(text: string, kind: Toast['kind'] = 'ok') {
  const id = ++toastId
  toastStore.set([...toastStore.get(), { id, text, kind }].slice(-3))
  setTimeout(() => toastStore.set(toastStore.get().filter((t) => t.id !== id)), 3200)
}

export const useToasts = () => useSyncExternalStore(toastStore.subscribe, toastStore.get)

/* ---------- Command palette ---------- */
const paletteStore = store(false)
export const usePalette = () => useSyncExternalStore(paletteStore.subscribe, paletteStore.get)
export const setPalette = (open: boolean) => paletteStore.set(open)

/* ---------- Confetti ---------- */
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Short burst of flat paper squares from the centre of an element. */
export function confetti(from: Element | null) {
  if (!from || reducedMotion()) return
  const css = getComputedStyle(document.documentElement)
  const colors = ['--accent', '--ink', '--c-sport', '--c-gaming', '--c-intellect', '--c-travel'].map((v) => css.getPropertyValue(v).trim())
  const r = from.getBoundingClientRect()
  const layer = document.createElement('div')
  layer.className = 'confetti'
  layer.style.left = `${r.left + r.width / 2}px`
  layer.style.top = `${r.top + r.height / 2}px`
  for (let i = 0; i < 32; i++) {
    const p = document.createElement('i')
    const angle = (Math.PI * 2 * i) / 32 + Math.random() * 0.4
    const dist = 60 + Math.random() * 100
    p.style.setProperty('--dx', `${Math.cos(angle) * dist}px`)
    p.style.setProperty('--dy', `${Math.sin(angle) * dist - 50}px`)
    p.style.setProperty('--rot', `${Math.random() * 540 - 270}deg`)
    p.style.background = colors[i % colors.length]
    p.style.animationDelay = `${Math.random() * 60}ms`
    layer.appendChild(p)
  }
  document.body.appendChild(layer)
  setTimeout(() => layer.remove(), 1400)
}

/* ---------- Network ---------- */
const subscribeOnline = (f: () => void) => {
  window.addEventListener('online', f)
  window.addEventListener('offline', f)
  return () => {
    window.removeEventListener('online', f)
    window.removeEventListener('offline', f)
  }
}

/** False while the browser reports no internet connection. */
export function useOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine)
}
