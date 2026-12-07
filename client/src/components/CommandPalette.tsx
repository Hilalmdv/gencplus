import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Compass, CornerDownLeft, Moon, Plus, Search, Sun, UserRound, CircleHelp, Settings, ShieldCheck, Info, Mail, X } from 'lucide-react'
import { api, type Activity } from '../api'
import { formatWhen } from '../constants'
import { useCategories } from '../categories'
import { setPalette, usePalette, useTheme } from '../fx'
import { Kbd } from './ui'

type Item = { id: string; group: string; icon: ReactNode; title: string; sub?: string; run: () => void }

/** Lowercase and fold Azerbaijani letters so "qebele" finds "Qəbələ". */
const fold = (s: string) =>
  s
    .toLocaleLowerCase('az')
    .replace(/ə/g, 'e')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')

export default function CommandPalette() {
  const open = usePalette()
  const navigate = useNavigate()
  const { theme, toggle } = useTheme()
  const { list: CATEGORIES } = useCategories()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [acts, setActs] = useState<Activity[]>([])
  const listRef = useRef<HTMLDivElement>(null)

  // Ctrl/Cmd+K anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette(!open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    if (!open) return
    setQ('')
    setSel(0)
    api.activities({}).then(setActs).catch(() => {})
  }, [open])

  const items = useMemo<Item[]>(() => {
    const go = (to: string) => () => {
      setPalette(false)
      navigate(to)
    }
    const needle = fold(q.trim())
    const match = (...s: string[]) => !needle || s.some((x) => fold(x).includes(needle))

    const found = acts
      .filter((a) => match(a.title, a.district, a.place ?? '', a.owner.name))
      .slice(0, needle ? 7 : 4)
      .map<Item>((a) => ({
        id: `a${a.id}`,
        group: needle ? 'Fəaliyyətlər' : 'Yaxınlaşan',
        icon: <i className={`sq cat-${a.category}`} />,
        title: a.title,
        sub: `${formatWhen(a.startsAt)} · ${a.district}`,
        run: go(`/activity/${a.id}`),
      }))

    const cats = CATEGORIES.filter((c) => match(c.label, c.hint)).map<Item>((c) => ({
      id: `c${c.key}`,
      group: 'Kateqoriyalar',
      icon: <i className={`sq cat-${c.key}`} />,
      title: c.label,
      sub: c.hint,
      run: go(`/?category=${c.key}#activities`),
    }))

    const actions: Item[] = [
      { id: 'new', group: 'Əmrlər', icon: <Plus size={16} />, title: 'Yeni elan yarat', run: go('/new') },
      { id: 'feed', group: 'Əmrlər', icon: <Compass size={16} />, title: 'Bütün fəaliyyətlər', run: go('/') },
      { id: 'me', group: 'Əmrlər', icon: <UserRound size={16} />, title: 'Profilim', run: go('/me') },
      { id: 'settings', group: 'Əmrlər', icon: <Settings size={16} />, title: 'Hesab ayarları', run: go('/settings') },
      { id: 'about', group: 'Əmrlər', icon: <Info size={16} />, title: 'Haqqımızda', run: go('/haqqimizda') },
      { id: 'contact', group: 'Əmrlər', icon: <Mail size={16} />, title: 'Bizimlə əlaqə', run: go('/elaqe') },
      { id: 'help', group: 'Əmrlər', icon: <CircleHelp size={16} />, title: 'Kömək və suallar', run: go('/komek') },
      { id: 'safety', group: 'Əmrlər', icon: <ShieldCheck size={16} />, title: 'Təhlükəsizlik qaydaları', run: go('/tehlukesizlik') },
      {
        id: 'theme',
        group: 'Əmrlər',
        icon: theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />,
        title: theme === 'dark' ? 'İşıqlı rejim' : 'Qaranlıq rejim',
        run: () => {
          setPalette(false)
          toggle()
        },
      },
    ].filter((a) => match(a.title))

    return [...found, ...cats, ...actions]
  }, [acts, q, theme, navigate, toggle, CATEGORIES])

  useEffect(() => {
    setSel(0)
  }, [q])
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  if (!open) return null

  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSel((s) => Math.min(items.length - 1, s + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSel((s) => Math.max(0, s - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      items[sel]?.run()
    } else if (e.key === 'Escape') {
      setPalette(false)
    }
  }

  let lastGroup = ''
  return (
    <div className="palette-backdrop" onMouseDown={() => setPalette(false)}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Axtarış" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-input">
          <Search size={18} />
          <input autoFocus placeholder="Fəaliyyət, kateqoriya və ya əmr axtar…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} />
          <button type="button" className="palette-close" onClick={() => setPalette(false)} aria-label="Axtarışı bağla" title="Bağla">
            <X size={18} />
          </button>
        </div>
        <div className="palette-list" ref={listRef} role="listbox">
          {items.length === 0 && <div className="palette-empty">“{q}” üzrə heç nə tapılmadı</div>}
          {items.map((it, i) => {
            const head = it.group !== lastGroup ? it.group : null
            lastGroup = it.group
            return (
              <div key={it.id}>
                {head && <div className="palette-group">{head}</div>}
                <button
                  role="option"
                  aria-selected={i === sel}
                  className="palette-item"
                  onMouseMove={() => setSel(i)}
                  onClick={it.run}
                >
                  <span className="palette-icon">{it.icon}</span>
                  <span className="palette-text">
                    <span>{it.title}</span>
                    {it.sub && <small>{it.sub}</small>}
                  </span>
                  {i === sel && <CornerDownLeft size={15} className="palette-enter" />}
                </button>
              </div>
            )
          })}
        </div>
        <div className="palette-foot">
          <span>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> seç
          </span>
          <span>
            <Kbd>Enter</Kbd> aç
          </span>
          <span className="palette-brand">Gənc+</span>
        </div>
      </div>
    </div>
  )
}
