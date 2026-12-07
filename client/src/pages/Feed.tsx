import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, ChevronDown, Plus, RotateCcw, Search, SearchX, X } from 'lucide-react'
import { api, type Activity } from '../api'
import { useAuth } from '../auth'
import { DISTRICTS, dayHeading, dayKey } from '../constants'
import { useCategories } from '../categories'
import ActivityCard from '../components/ActivityCard'
import { NoticeBoard, Ticker } from '../components/NoticeBoard'
import { CountUp, EmptyState, Reveal } from '../components/ui'
import { ErrorView, errorKind } from '../components/Status'

const EXAMPLES = ['Domino üçün 4-cü oyunçu', 'Futbol 5x5', 'Qəbələyə səfər', 'Brain Ring', 'Mafia gecəsi']

/** Search box whose placeholder types out example queries while it is empty. */
function TypeSearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)
  const idle = !value && !focused
  useEffect(() => {
    if (!idle || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let w = 0
    let i = 0
    let deleting = false
    let t: ReturnType<typeof setTimeout>
    const step = () => {
      const word = EXAMPLES[w]
      i += deleting ? -1 : 1
      setText(word.slice(0, i))
      let delay = deleting ? 30 : 65
      if (!deleting && i === word.length) {
        deleting = true
        delay = 1600
      } else if (deleting && i === 0) {
        deleting = false
        w = (w + 1) % EXAMPLES.length
        delay = 350
      }
      t = setTimeout(step, delay)
    }
    t = setTimeout(step, 600)
    return () => clearTimeout(t)
  }, [idle])
  return (
    <div className="input-icon listing-search">
      <Search size={17} />
      <input
        type="search"
        className="input"
        placeholder={idle && text ? text : 'Domino, futbol, Qəbələ…'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-label="Axtarış"
      />
      {value && (
        <button type="button" className="listing-search-clear" onClick={() => onChange('')} aria-label="Axtarışı təmizlə" title="Təmizlə">
          <X size={16} />
        </button>
      )}
    </div>
  )
}

const WHEN = [
  { key: '', label: 'Hamısı' },
  { key: 'today', label: 'Bu gün' },
  { key: 'tomorrow', label: 'Sabah' },
  { key: 'week', label: 'Bu həftə' },
]

// Last results per filter set, so coming back from an activity shows the list at once
// (and at the same height) while a fresh copy loads behind it.
const listCache = new Map<string, Activity[]>()

function listKey(params: URLSearchParams) {
  return JSON.stringify({
    category: params.get('category') ?? '',
    when: params.get('when') ?? '',
    district: params.get('district') ?? '',
    free: params.get('free') ?? '',
    q: params.get('q') ?? '',
  })
}

export default function Feed() {
  const { user } = useAuth()
  const { list: CATEGORIES } = useCategories()
  const [params, setParams] = useSearchParams()
  const who = user?.id ?? 'guest'
  const [items, setItems] = useState<Activity[] | null>(() => listCache.get(`${who}|${listKey(params)}`) ?? null)
  const [all, setAll] = useState<Activity[] | null>(() => listCache.get(`${who}|all`) ?? null)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  const listingRef = useRef<HTMLElement>(null)

  const filters = {
    category: params.get('category') ?? '',
    when: params.get('when') ?? '',
    district: params.get('district') ?? '',
    free: params.get('free') ?? '',
    q: params.get('q') ?? '',
  }
  const key = listKey(params)
  const prevKey = useRef(key)
  const activeCount = [filters.category, filters.when, filters.district, filters.free, filters.q].filter(Boolean).length
  const moreCount = [filters.district, filters.free].filter(Boolean).length

  const setFilter = (name: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace: true })
  }
  const reset = () => {
    setSearch('')
    setParams({}, { replace: true })
  }

  useEffect(() => {
    const t = setTimeout(() => {
      if (search.trim() !== filters.q) setFilter('q', search.trim())
    }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  useEffect(() => {
    if (!moreOpen) return
    const close = (e: MouseEvent) => !moreRef.current?.contains(e.target as Node) && setMoreOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [moreOpen])

  // The browser's scroll anchoring would pin the footer while the list grows or shrinks
  // and push the page around; on this page we place the list ourselves instead.
  useEffect(() => {
    const root = document.documentElement
    root.style.overflowAnchor = 'none'
    return () => {
      root.style.overflowAnchor = ''
    }
  }, [])

  // A filter that leaves fewer cards shortens the page; without this the browser
  // would drop the reader into the footer. Bring the list's start back into view.
  useEffect(() => {
    if (prevKey.current === key) return
    prevKey.current = key
    const el = listingRef.current
    if (!el) return
    const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 64
    const offset = el.getBoundingClientRect().top - header - 12
    if (offset < 0) window.scrollBy({ top: offset, behavior: 'smooth' })
  }, [key])

  useEffect(() => {
    api
      .activities({})
      .then((r) => {
        listCache.set(`${who}|all`, r)
        setAll(r)
      })
      .catch(() => {})
  }, [who, attempt])

  useEffect(() => {
    let alive = true
    setError(null)
    const cached = listCache.get(`${who}|${key}`)
    if (cached) setItems(cached)
    api
      .activities(filters)
      .then((r) => {
        listCache.set(`${who}|${key}`, r)
        if (alive) setItems(r)
      })
      .catch((e) => alive && setError(e))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, who, attempt])

  const stats = useMemo(() => {
    if (!all) return null
    const counts: Record<string, number> = {}
    for (const a of all) counts[a.category] = (counts[a.category] ?? 0) + 1
    const today = dayKey(new Date().toISOString())
    return {
      total: all.length,
      today: all.filter((a) => dayKey(a.startsAt) === today).length,
      open: all.reduce((s, a) => s + Math.max(0, a.spots - a.joined), 0),
      people: all.reduce((s, a) => s + a.filled, 0),
      counts,
      upcoming: all.filter((a) => !a.isFull && new Date(a.startsAt).getTime() > Date.now()),
    }
  }, [all])

  const groups = useMemo(() => {
    if (!items) return []
    const out: { key: string; head: ReturnType<typeof dayHeading>; list: Activity[] }[] = []
    for (const a of items) {
      const k = dayKey(a.startsAt)
      const g = out.find((x) => x.key === k)
      if (g) g.list.push(a)
      else out.push({ key: k, head: dayHeading(a.startsAt), list: [a] })
    }
    return out
  }, [items])

  const fig = (n: number | undefined) => (n === undefined ? '–' : <CountUp value={n} />)

  return (
    <>
      <section className="masthead">
        <div className="masthead-hero">
          <div className="masthead-copy">
            <h1>
              <span className="line">
                <span>Boş vaxtını yox,</span>
              </span>{' '}
              <span className="line">
                <em>həyatını doldur.</em>
              </span>
            </h1>

            <div className="masthead-foot">
              <p>
                Dominoya bir nəfər çatmır, futbola iki oyunçu lazımdır, ya da Qəbələyə yol yoldaşı axtarırsan? Elan yerləşdir,
                uyğun insanlar qoşulsun. Pulsuzdur.
              </p>
              <div className="masthead-cta">
                <Link to="/new" className="btn btn-primary btn-lg">
                  <Plus size={18} /> Elan yarat
                </Link>
                <a href="#activities" className="btn btn-lg">
                  Fəaliyyətlərə bax <ArrowRight size={17} />
                </a>
              </div>
            </div>
          </div>

          {stats && stats.upcoming.length > 0 && <NoticeBoard items={stats.upcoming} open={stats.open} />}
        </div>

        <dl className="figures">
          <div>
            <dt>Aktiv elan</dt>
            <dd>{fig(stats?.total)}</dd>
          </div>
          <div>
            <dt>Bu gün</dt>
            <dd>{fig(stats?.today)}</dd>
          </div>
          <div>
            <dt>Boş yer</dt>
            <dd>{fig(stats?.open)}</dd>
          </div>
          <div>
            <dt>İştirakçı</dt>
            <dd>{fig(stats?.people)}</dd>
          </div>
        </dl>
      </section>

      {stats && <Ticker items={stats.upcoming} />}

      <section className="listing" id="activities" ref={listingRef}>
        <div className="listing-head">
          <h2>
            {filters.category ? CATEGORIES.find((c) => c.key === filters.category)?.label : 'Fəaliyyətlər'}
            {items && <span className="listing-count">{items.length}</span>}
          </h2>
          <TypeSearch value={search} onChange={setSearch} />
        </div>

        <div className="filterbar">
          <div className="cat-tabs" role="tablist" aria-label="Kateqoriya">
            <button role="tab" aria-selected={!filters.category} className={!filters.category ? 'active' : ''} onClick={() => setFilter('category', '')}>
              Hamısı <span className="n">{stats?.total ?? ''}</span>
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                role="tab"
                aria-selected={filters.category === c.key}
                className={`cat-${c.key} ${filters.category === c.key ? 'active' : ''}`}
                onClick={() => setFilter('category', filters.category === c.key ? '' : c.key)}
              >
                <i aria-hidden />
                {c.short} <span className="n">{stats?.counts[c.key] ?? 0}</span>
              </button>
            ))}
          </div>
          <div className="filterbar-right">
            <div className="segmented" role="tablist" aria-label="Vaxt">
              {WHEN.map((w) => (
                <button key={w.key} role="tab" aria-selected={filters.when === w.key} className={filters.when === w.key ? 'active' : ''} onClick={() => setFilter('when', w.key)}>
                  {w.label}
                </button>
              ))}
            </div>
            <div className="popover-wrap" ref={moreRef}>
              <button className={`btn btn-sm ${moreCount ? 'btn-on' : ''}`} onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen}>
                Daha çox{moreCount ? ` (${moreCount})` : ''}
                <ChevronDown size={14} className={moreOpen ? 'flip' : ''} />
              </button>
              {moreOpen && (
                <div className="popover">
                  <label className="field">
                    <span className="field-label">Rayon</span>
                    <select className="input" value={filters.district} onChange={(e) => setFilter('district', e.target.value)}>
                      <option value="">Bütün rayonlar</option>
                      {DISTRICTS.map((d) => (
                        <option key={d}>{d}</option>
                      ))}
                    </select>
                  </label>
                  <label className="switch">
                    Yalnız pulsuz
                    <input type="checkbox" checked={filters.free === '1'} onChange={(e) => setFilter('free', e.target.checked ? '1' : '')} />
                  </label>
                </div>
              )}
            </div>
            {activeCount > 0 && (
              <button className="link-btn" onClick={reset}>
                <RotateCcw size={14} /> Sıfırla
              </button>
            )}
          </div>
        </div>

        {Boolean(error) && <ErrorView compact kind={errorKind(error)} onRetry={() => setAttempt((n) => n + 1)} />}

        {!items && !error && (
          <div className="day">
            <div className="day-aside">
              <div className="skeleton" style={{ height: 28, width: 110 }} />
            </div>
            <div className="grid">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="skeleton" style={{ height: 196 }} />
              ))}
            </div>
          </div>
        )}

        {items && items.length === 0 && (
          <EmptyState
            icon={<SearchX size={22} />}
            title={activeCount ? 'Uyğun fəaliyyət tapılmadı' : 'Hələ fəaliyyət yoxdur'}
            text="Birinci sən ol: elan yarat, uyğun insanlar qoşulsun."
          >
            {activeCount > 0 && (
              <button className="btn" onClick={reset}>
                <RotateCcw size={15} /> Filtrləri sıfırla
              </button>
            )}
            <Link to="/new" className="btn btn-primary">
              <Plus size={16} /> Elan yarat
            </Link>
          </EmptyState>
        )}

        {groups.map((g) => (
          <Reveal className="day" key={g.key}>
            <div className="day-aside">
              <h3>{g.head.title}</h3>
              <span className="mono">{g.head.sub}</span>
              <span className="day-count">{g.list.length} fəaliyyət</span>
            </div>
            <div className="grid">
              {g.list.map((a, i) => (
                <ActivityCard key={a.id} a={a} showDate={false} index={i} />
              ))}
            </div>
          </Reveal>
        ))}

        {items && items.length > 0 && (
          <div className="closing">
            <p>
              <strong>Axtardığını tapmadın?</strong> Öz elanını yerləşdir. Bir dəqiqə çəkir.
            </p>
            <Link to="/new" className="btn btn-primary">
              <Plus size={16} /> Elan yarat
            </Link>
          </div>
        )}
      </section>
    </>
  )
}
