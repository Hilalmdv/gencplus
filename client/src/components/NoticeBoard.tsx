import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import type { Activity } from '../api'
import { dateParts, formatCost, formatWhen, spotsLeftText } from '../constants'
import { CategoryLabel, Seats } from './ui'

/** Tilt, depth (parallax strength) and float phase for each pinned notice. */
const PINS = [
  { tilt: -5, depth: 22, phase: 0 },
  { tilt: 4, depth: 34, phase: -2.6 },
  { tilt: -2, depth: 14, phase: -4.8 },
]

/**
 * Paper notices pinned to a board. They drop in one by one, sway gently,
 * and shift with the pointer for a little depth.
 */
export function NoticeBoard({ items, open }: { items: Activity[]; open: number }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const board = ref.current
    const zone = board?.closest('.masthead') as HTMLElement | null
    if (!board || !zone || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const r = zone.getBoundingClientRect()
        board.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3))
        board.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3))
      })
    }
    const onLeave = () => {
      board.style.setProperty('--px', '0')
      board.style.setProperty('--py', '0')
    }
    zone.addEventListener('pointermove', onMove)
    zone.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      zone.removeEventListener('pointermove', onMove)
      zone.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  return (
    <div className="board" ref={ref}>
      {items.slice(0, 3).map((a, i) => {
        const p = PINS[i]
        const when = dateParts(a.startsAt)
        const left = a.spots - a.joined
        return (
          <div
            key={a.id}
            className={`pin pin-${i}`}
            style={{ '--tilt': `${p.tilt}deg`, '--depth': p.depth, '--phase': `${p.phase}s`, '--n': i } as CSSProperties}
          >
            <Link to={`/activity/${a.id}`} className={`paper cat-${a.category}`}>
              <div className="paper-top">
                <span className="mono">
                  {when.rel ?? `${Number(when.day)} ${when.month}`} · {when.time}
                </span>
                <span className={`paper-price ${a.costAzn === 0 ? 'free' : ''}`}>{formatCost(a.costAzn)}</span>
              </div>
              <strong className="paper-title">{a.title}</strong>
              <CategoryLabel category={a.category} short />
              <div className="paper-foot">
                <Seats filled={a.filled} total={a.total} />
                <span className={left === 1 ? 'last' : ''}>
                  {spotsLeftText(a.spots, a.joined)} <ArrowUpRight size={14} />
                </span>
              </div>
            </Link>
          </div>
        )
      })}

      <Stamp text="BOŞ YER VAR · QOŞUL · GƏNC+ ·" label={`${open} boş yer`}>
        <strong>{open}</strong>
        <small>boş yer</small>
      </Stamp>
    </div>
  )
}

/**
 * Round stamp: `text` runs around the rim and slowly turns, `children`
 * sit in the middle. `plain` drops the filled centre (e.g. around an avatar).
 */
export function Stamp({
  text,
  label,
  children,
  size,
  plain,
  className = '',
}: {
  text: string
  label?: string
  children: ReactNode
  size?: number
  plain?: boolean
  className?: string
}) {
  const id = useId()
  return (
    <div
      className={`stamp ${plain ? 'stamp-plain' : ''} ${className}`}
      style={size ? ({ '--size': `${size}px` } as CSSProperties) : undefined}
      aria-label={label}
    >
      <svg viewBox="0 0 120 120" aria-hidden>
        <defs>
          <path id={id} d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" />
        </defs>
        <text>
          <textPath href={`#${id}`} textLength="286" lengthAdjust="spacing">
            {text}
          </textPath>
        </text>
      </svg>
      <span className="stamp-core">{children}</span>
    </div>
  )
}

/** Big display line that scrolls sideways forever. */
export function Marquee({ text, seconds = 40 }: { text: string; seconds?: number }) {
  const chunk = (copy: boolean) => (
    <span className="marquee-chunk" aria-hidden={copy || undefined}>
      {[0, 1, 2].map((k) => (
        <span key={k}>
          {text} <em>+</em>{' '}
        </span>
      ))}
    </span>
  )
  return (
    <div className="marquee" aria-label={text}>
      <div className="marquee-track" style={{ '--dur': `${seconds}s` } as CSSProperties}>
        {chunk(false)}
        {chunk(true)}
      </div>
    </div>
  )
}

/** Endless strip of upcoming activities, like a news ticker. */
export function Ticker({ items }: { items: Activity[] }) {
  if (items.length === 0) return null
  const loop = [...items, ...items]
  return (
    <div className="ticker" aria-label="Yaxınlaşan fəaliyyətlər">
      <div className="ticker-track" style={{ '--dur': `${items.length * 7}s` } as CSSProperties}>
        {loop.map((a, i) => {
          const copy = i >= items.length
          return (
            <Link
              key={i}
              to={`/activity/${a.id}`}
              className={`ticker-item cat-${a.category}`}
              aria-hidden={copy || undefined}
              tabIndex={copy ? -1 : undefined}
            >
              <span className="mono">{formatWhen(a.startsAt)}</span>
              <i aria-hidden />
              <span className="ticker-title">{a.title}</span>
              <span className="ticker-meta">
                {a.district} · {a.filled}/{a.total}
              </span>
              <span className="ticker-plus" aria-hidden>
                +
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
