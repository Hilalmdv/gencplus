import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Bike,
  BookOpen,
  Brain,
  Brush,
  Camera,
  Code,
  Coffee,
  Dices,
  Dumbbell,
  Film,
  Gamepad2,
  HeartHandshake,
  Leaf,
  Mic,
  Mountain,
  Music,
  Palette,
  Plane,
  Sparkles,
  Tent,
  Trophy,
  Users,
  Utensils,
  type LucideIcon,
} from 'lucide-react'
import { api, type Category } from './api'

/** Icons an admin can pick for a category. The name is what the server stores. */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  dices: Dices,
  dumbbell: Dumbbell,
  gamepad: Gamepad2,
  brain: Brain,
  mountain: Mountain,
  palette: Palette,
  music: Music,
  book: BookOpen,
  camera: Camera,
  code: Code,
  heart: HeartHandshake,
  food: Utensils,
  bike: Bike,
  film: Film,
  mic: Mic,
  trophy: Trophy,
  leaf: Leaf,
  plane: Plane,
  tent: Tent,
  coffee: Coffee,
  brush: Brush,
  users: Users,
  sparkles: Sparkles,
}

/** Colour pairs (light theme, dark theme) that sit well on the paper background. */
export const CATEGORY_COLORS: { name: string; color: string; colorDark: string }[] = [
  { name: 'Kərpic', color: '#c0562f', colorDark: '#e58a5f' },
  { name: 'Yaşıl', color: '#2f7d4f', colorDark: '#6cc58f' },
  { name: 'Mavi', color: '#2f5fa7', colorDark: '#79a3e8' },
  { name: 'Xardal', color: '#a07000', colorDark: '#e0b04a' },
  { name: 'Firuzə', color: '#17767a', colorDark: '#5cc3c4' },
  { name: 'Gavalı', color: '#9c3d68', colorDark: '#e07aa6' },
  { name: 'Bənövşəyi', color: '#6b4bb0', colorDark: '#a58ae6' },
  { name: 'Qırmızı', color: '#b83232', colorDark: '#ef7b7b' },
  { name: 'Zeytun', color: '#5f7a1f', colorDark: '#a8c65c' },
  { name: 'Qəhvəyi', color: '#7a5230', colorDark: '#c8976a' },
  { name: 'Lacivərd', color: '#23477a', colorDark: '#6f9be0' },
  { name: 'Qrafit', color: '#4f5b6b', colorDark: '#9aa7b8' },
]

// First paint before the list arrives (and if the server is unreachable).
const DEFAULTS: Category[] = [
  { key: 'board', label: 'Stolüstü oyunlar', short: 'Stolüstü', hint: 'Domino, Mafia, nərd', color: '#c0562f', colorDark: '#e58a5f', icon: 'dices' },
  { key: 'sport', label: 'İdman', short: 'İdman', hint: 'Futbol, voleybol, qaçış', color: '#2f7d4f', colorDark: '#6cc58f', icon: 'dumbbell' },
  { key: 'gaming', label: 'Rəqəmsal oyunlar', short: 'Oyunlar', hint: 'PC, PlayStation', color: '#2f5fa7', colorDark: '#79a3e8', icon: 'gamepad' },
  { key: 'intellect', label: 'İntellektual', short: 'İntellekt', hint: 'Brain Ring, şahmat, viktorina', color: '#a07000', colorDark: '#e0b04a', icon: 'brain' },
  { key: 'travel', label: 'Səyahət və kəşf', short: 'Səyahət', hint: 'Gəzinti, tur, yürüş', color: '#17767a', colorDark: '#5cc3c4', icon: 'mountain' },
  { key: 'other', label: 'Yeni təcrübələr', short: 'Yeni', hint: 'Master-klas, mədəniyyət', color: '#9c3d68', colorDark: '#e07aa6', icon: 'palette' },
]

const CACHE_KEY = 'gencplus.categories'
const UNKNOWN: Omit<Category, 'key'> = { label: 'Digər', short: 'Digər', hint: '', color: '#6b6457', colorDark: '#a39b8c', icon: 'sparkles' }

function cached(): Category[] {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null')
    return Array.isArray(v) && v.length ? v : DEFAULTS
  } catch {
    return DEFAULTS
  }
}

type Ctx = { list: Category[]; of: (key: string) => Category; reload: () => Promise<void> }
const CategoriesCtx = createContext<Ctx | null>(null)

/** Keys become CSS class names; the server only makes [a-z0-9-] keys, this is a second guard. */
const safe = (k: string) => k.replace(/[^a-z0-9-]/g, '')

export function CategoriesProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Category[]>(cached)

  const reload = useCallback(async () => {
    try {
      const next = await api.categories()
      setList(next)
      localStorage.setItem(CACHE_KEY, JSON.stringify(next))
    } catch {
      /* keep what we have */
    }
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  const value = useMemo<Ctx>(() => {
    const map = new Map(list.map((c) => [c.key, c]))
    return { list, of: (key) => map.get(key) ?? { key, ...UNKNOWN }, reload }
  }, [list, reload])

  // One colour rule per category, so every `cat-<key>` class keeps working.
  const css = list
    .map((c) => `.cat-${safe(c.key)}{--c:${c.color}}[data-theme='dark'] .cat-${safe(c.key)}{--c:${c.colorDark}}`)
    .join('\n')

  return (
    <CategoriesCtx.Provider value={value}>
      <style>{css}</style>
      {children}
    </CategoriesCtx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCategories() {
  const ctx = useContext(CategoriesCtx)
  if (!ctx) throw new Error('useCategories must be used inside CategoriesProvider')
  return ctx
}

export function CategoryIcon({ icon, size = 18 }: { icon: string; size?: number }) {
  const Icon = CATEGORY_ICONS[icon] ?? Sparkles
  return <Icon size={size} strokeWidth={1.75} aria-hidden />
}
