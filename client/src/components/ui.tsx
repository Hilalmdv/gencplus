import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BadgeCheck } from 'lucide-react'
import { useCategories } from '../categories'
import { useToasts } from '../fx'

/** Marks posts and profiles of the Gənc+ team. */
export function OfficialBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span className="official" title="Gənc+ komandasının rəsmi elanı">
      <BadgeCheck size={compact ? 13 : 15} strokeWidth={2.2} />
      {compact ? 'Rəsmi' : 'Gənc+ komandası'}
    </span>
  )
}

/** Small colour square + category name. */
export function CategoryLabel({ category, short }: { category: string; short?: boolean }) {
  const c = useCategories().of(category)
  return (
    <span className={`cat-label cat-${category}`}>
      <i aria-hidden />
      {short ? c.short : c.label}
    </span>
  )
}

const AVATAR_COLORS = ['#c0562f', '#2f7d4f', '#2f5fa7', '#9a6a00', '#17767a', '#9c3d68', '#5b5346', '#7a4bb0']

export function Avatar({ name, size = 'md' }: { name: string; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' }) {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
  return (
    <span className={`avatar avatar-${size}`} style={{ background: AVATAR_COLORS[h % AVATAR_COLORS.length] }} aria-hidden>
      {initials}
    </span>
  )
}

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="logo" aria-label="Gənc+ ana səhifə">
      Gənc<span>+</span>
    </Link>
  )
}

/**
 * Seats: one dot per place in the group, filled ones solid.
 * Big groups fall back to a bar.
 */
export function Seats({ filled, total, size = 'sm' }: { filled: number; total: number; size?: 'sm' | 'lg' }) {
  const state = filled >= total ? 'full' : total - filled === 1 ? 'last' : ''
  const label = `${filled}/${total} iştirakçı`
  if (total > 14) {
    const pct = Math.min(100, Math.round((filled / total) * 100))
    return (
      <div className={`capacity ${state}`} aria-label={label}>
        <div className="capacity-track">
          <span style={{ width: `${pct}%` }} />
        </div>
        <span className="capacity-num">
          {filled}/{total}
        </span>
      </div>
    )
  }
  return (
    <div className={`seats seats-${size} ${state}`} aria-label={label}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`seat ${i < filled ? 'on' : ''}`} style={{ '--i': i } as CSSProperties} />
      ))}
      <span className="capacity-num">
        {filled}/{total}
      </span>
    </div>
  )
}

export function EmptyState({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="empty pinned">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {text && <p className="muted">{text}</p>}
      {children && <div className="empty-actions">{children}</div>}
    </div>
  )
}

export function Toaster() {
  const toasts = useToasts()
  return (
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <i aria-hidden />
          {t.text}
        </div>
      ))}
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>
}

/** Number that counts up from 0 the first time it renders. */
export function CountUp({ value, duration = 1000 }: { value: number; duration?: number }) {
  const [shown, setShown] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value)
      return
    }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration)
      setShown(Math.round(a + (value - a) * (1 - Math.pow(1 - p, 4))))
      if (p < 1) raf = requestAnimationFrame(tick)
      else from.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])
  return <>{shown}</>
}

/** Fades its block in (and staggers the cards inside) when scrolled into view. */
export function Reveal({ className = '', children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true)
          io.disconnect()
        }
      },
      { rootMargin: '0px 0px -6% 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div ref={ref} className={`${className} reveal ${inView ? 'is-in' : ''}`}>
      {children}
    </div>
  )
}
