import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type TransitionEvent } from 'react'
import { ArrowUp } from 'lucide-react'
import FillTitle from './FillTitle'

/**
 * The big closing piece above the footer. Every part of the site gets its own scene, with its own
 * words and its own kind of motion, so moving around never shows the same animation twice.
 */
export type SceneKind = 'fill' | 'slot' | 'chat' | 'poster' | 'stamp' | 'scroll' | 'marker' | 'spot'

export function sceneFor(pathname: string): SceneKind {
  if (pathname === '/') return 'fill'
  if (pathname === '/haqqimizda') return 'slot'
  if (pathname === '/elaqe') return 'chat'
  if (pathname === '/new' || pathname.endsWith('/edit')) return 'stamp'
  if (pathname.startsWith('/activity/')) return 'poster'
  if (pathname === '/me' || pathname === '/settings' || pathname.startsWith('/u/')) return 'scroll'
  if (['/tehlukesizlik', '/qaydalar', '/mexfilik', '/komek'].includes(pathname)) return 'marker'
  return 'spot'
}

export default function FooterScene({ pathname }: { pathname: string }) {
  const kind = sceneFor(pathname)
  return (
    <div className={`scene-wrap scene-wrap-${kind}`}>
      {kind === 'fill' && <FillTitle lines={['Boş vaxtını yox,', 'həyatını doldur']} />}
      {kind === 'slot' && <SlotScene />}
      {kind === 'chat' && <ChatScene />}
      {kind === 'poster' && <PosterScene />}
      {kind === 'stamp' && <StampScene />}
      {kind === 'scroll' && <ScrollScene />}
      {kind === 'marker' && <MarkerScene />}
      {kind === 'spot' && <SpotScene />}
    </div>
  )
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** True from the first time the element is on screen. */
function useInView<T extends Element>(threshold = 0.3) {
  const ref = useRef<T>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setOn(true)
          io.disconnect()
        }
      },
      { threshold },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])
  return [ref, on] as const
}

/* ---------- About: a slot machine of plans ---------- */

const PLANS = ['futbol oynayaq', 'domino vuraq', 'Qəbələyə gedək', 'kitab müzakirə edək', 'dağa çıxaq', 'oyun gecəsi quraq']

function SlotScene() {
  const [ref, on] = useInView<HTMLDivElement>()
  const N = PLANS.length
  const items = [...PLANS, ...PLANS, ...PLANS]
  const listRef = useRef<HTMLSpanElement>(null)
  const [i, setI] = useState(0)
  const [phase, setPhase] = useState<'idle' | 'spin' | 'roll'>('idle')
  const [instant, setInstant] = useState(false)
  const [settled, setSettled] = useState(false)
  const [widths, setWidths] = useState<number[]>([])

  useLayoutEffect(() => {
    const measure = () => {
      const el = listRef.current
      if (el) setWidths([...el.children].slice(0, N).map((c) => (c as HTMLElement).offsetWidth))
    }
    measure()
    document.fonts?.ready.then(measure)
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [N])

  // First sight: one long spin through two rounds, landing on the first plan.
  useEffect(() => {
    if (!on) return
    if (reducedMotion()) {
      setInstant(true)
      setI(N)
      return
    }
    setPhase('spin')
    setI(2 * N)
  }, [on, N])

  // Then a new plan rolls in every couple of seconds.
  useEffect(() => {
    if (!settled) return
    const t = setTimeout(() => {
      setSettled(false)
      setInstant(false)
      setI((x) => x + 1)
    }, 2300)
    return () => clearTimeout(t)
  }, [settled])

  const onEnd = (e: TransitionEvent) => {
    if (e.target !== e.currentTarget || e.propertyName !== 'transform') return
    setPhase('roll')
    // Jump back one round without animating, so the list never runs out.
    if (i >= 2 * N) {
      setInstant(true)
      setI(i - N)
    }
    setSettled(true)
  }

  const width = widths[i % N]
  return (
    <div
      ref={ref}
      className={`scene scene-slot is-${phase} ${instant ? 'is-instant' : ''}`}
      role="img"
      aria-label={`Bu həftə birlikdə ${PLANS[i % N]}`}
    >
      <p className="slot-line" aria-hidden>
        Bu həftə birlikdə
      </p>
      <p className="slot-line slot-line-2" aria-hidden>
        <span className="slot-window" style={width ? { width } : undefined}>
          <span
            ref={listRef}
            className="slot-list"
            style={{ transform: `translateY(calc(${-i} * var(--row)))` }}
            onTransitionEnd={onEnd}
          >
            {items.map((p, k) => (
              <span key={k} className="slot-item">
                {p}
              </span>
            ))}
          </span>
        </span>
        <span className="slot-plus" style={{ rotate: `${i * 90}deg` }}>
          +
        </span>
      </p>
    </div>
  )
}

/* ---------- Contact: a conversation typing itself ---------- */

const CHAT = [
  { q: 'Salam! Bir sualım var.', a: 'Salam! Buyurun, oxuyuruq.' },
  { q: 'Birlikdə tədbir edək?', a: 'Əla fikirdir, detalları yazın.' },
  { q: 'Saytda xəta gördüm.', a: 'Təşəkkürlər, dərhal baxırıq.' },
  { q: 'Yeni kateqoriya təklifim var.', a: 'Gözləyirik, yazın!' },
]
type Msg = { id: number; who: 'me' | 'us'; text: string; typing?: boolean }

function ChatScene() {
  const [ref, on] = useInView<HTMLDivElement>()
  const [draft, setDraft] = useState('')
  const [ready, setReady] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])

  useEffect(() => {
    if (!on) return
    if (reducedMotion()) {
      setMsgs([
        { id: 1, who: 'me', text: CHAT[0].q },
        { id: 2, who: 'us', text: CHAT[0].a },
      ])
      return
    }
    let alive = true
    let id = 0
    const sleep = (ms: number) =>
      new Promise<void>((res, rej) => setTimeout(() => (alive ? res() : rej(new Error('stopped'))), ms))

    ;(async () => {
      await sleep(400)
      for (let k = 0; ; k = (k + 1) % CHAT.length) {
        const { q, a } = CHAT[k]
        for (let c = 1; c <= q.length; c++) {
          setDraft(q.slice(0, c))
          await sleep(40 + Math.random() * 75 + (q[c - 1] === ' ' ? 50 : 0))
        }
        setReady(true)
        await sleep(600)
        setReady(false)
        setDraft('')
        setMsgs((m) => [...m, { id: ++id, who: 'me' as const, text: q }].slice(-3))
        await sleep(550)
        const rid = ++id
        setMsgs((m) => [...m, { id: rid, who: 'us' as const, text: '', typing: true }].slice(-3))
        await sleep(1200)
        setMsgs((m) => m.map((x) => (x.id === rid ? { ...x, text: a, typing: false } : x)))
        await sleep(2400)
      }
    })().catch(() => {})
    return () => {
      alive = false
    }
  }, [on])

  return (
    <div ref={ref} className="scene scene-chat" role="img" aria-label="Bizə yaz, cavab verək.">
      <p className="chat-title" aria-hidden>
        <span>Bizə yaz,</span>
        <em>cavab verək.</em>
      </p>
      <div className="chat" aria-hidden>
        <div className="chat-log">
          {msgs.map((m) => (
            <div key={m.id} className={`chat-msg chat-${m.who}`}>
              {m.typing ? (
                <span className="chat-dots">
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                m.text
              )}
            </div>
          ))}
        </div>
        <div className="chat-input">
          {draft ? <span className="chat-draft">{draft}</span> : <span className="chat-placeholder">Mesajınız…</span>}
          <span className="chat-caret" />
          <span className={`chat-send ${ready ? 'is-ready' : ''}`}>
            <ArrowUp size={22} strokeWidth={2.4} />
          </span>
        </div>
      </div>
    </div>
  )
}

/* ---------- Activity: a notice pinned to the board, with tear-off tabs ---------- */

function PosterScene() {
  const [ref, on] = useInView<HTMLDivElement>(0.25)
  return (
    <div ref={ref} className={`scene scene-poster ${on ? 'is-on' : ''}`} role="img" aria-label="Bir yer də sənin üçün.">
      <div className="poster-copy" aria-hidden>
        <span className="scene-kicker">Elan lövhəsi</span>
        <p>
          Bir yer də
          <br />
          <em>sənin üçün.</em>
        </p>
      </div>
      <div className="poster-hang" aria-hidden>
        <div className="poster">
          <span className="poster-pin" />
          <span className="poster-head">Diqqət · Elan</span>
          <strong>Boş vaxtını yox, həyatını doldur.</strong>
          <span className="poster-sub">Qoşulmaq üçün kuponu qopar</span>
          <ul className="poster-tabs">
            {Array.from({ length: 7 }, (_, k) => (
              <li key={k} style={{ '--i': k } as CSSProperties}>
                <span>Gənc+ · qoşul</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

/* ---------- New / edit post: a rubber stamp slams down ---------- */

const SPLATTER = [
  { a: -20, d: 150, s: 9 },
  { a: 35, d: 170, s: 6 },
  { a: 95, d: 120, s: 5 },
  { a: 150, d: 175, s: 8 },
  { a: 200, d: 140, s: 4 },
  { a: 250, d: 120, s: 7 },
  { a: 300, d: 165, s: 5 },
]

function StampScene() {
  const [ref, on] = useInView<HTMLDivElement>()
  const [hits, setHits] = useState(0)
  const filter = 'ink' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <div ref={ref} className={`scene scene-stamp ${on ? 'is-on' : ''}`} role="img" aria-label="Planını yaz, qalanı özü gələcək.">
      <svg className="scene-defs" aria-hidden>
        <filter id={filter} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="grain" />
          <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 9 -3.1" result="holes" />
          <feComposite in="SourceGraphic" in2="holes" operator="in" result="inked" />
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="9" result="wobble" />
          <feDisplacementMap in="inked" in2="wobble" scale="5" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <div key={hits} className={`stamp-stage ${hits ? 'is-again' : ''}`}>
        <p className="stamp-copy" aria-hidden>
          <span>Planını yaz,</span>
          <span>qalanı özü gələcək.</span>
        </p>
        <button type="button" className="big-stamp" onClick={() => setHits((h) => h + 1)} title="Bir də vur" aria-label="Möhürü bir də vur">
          <span className="big-stamp-face" style={{ filter: `url(#${filter})` }}>
            <small>Gənc+ · Bakı</small>
            <strong>
              Elan
              <br />
              edildi
            </strong>
            <small>№ {String(new Date().getFullYear()).slice(2)}·{String(hits + 1).padStart(3, '0')}</small>
          </span>
          {SPLATTER.map((p, k) => (
            <i
              key={k}
              className="ink-dot"
              style={{ '--a': `${p.a}deg`, '--dist': `${p.d}px`, '--s': `${p.s}px` } as CSSProperties}
            />
          ))}
        </button>
      </div>
    </div>
  )
}

/* ---------- Profile pages: giant lines driven by the scroll ---------- */

const ROWS = ['Sən · dostların · yeni tanışlar · ', 'Bu axşam · həftə sonu · elə indi · ']

function ScrollScene() {
  const ref = useRef<HTMLDivElement>(null)
  const rows = useRef<(HTMLDivElement | null)[]>([])
  const plus = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el || reducedMotion()) return
    let raf = 0
    let visible = false
    let lastY = window.scrollY
    let skew = 0

    const tick = () => {
      const r = el.getBoundingClientRect()
      const vh = window.innerHeight
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)))
      const v = window.scrollY - lastY
      lastY = window.scrollY
      // lean the lines in the direction of travel, easing back when the page stops
      skew += (Math.max(-12, Math.min(12, -v * 0.5)) - skew) * 0.12
      rows.current.forEach((row, k) => {
        if (!row) return
        const x = k % 2 ? -36 + p * 30 : -4 - p * 30
        row.style.transform = `translate3d(${x}%, 0, 0) skewX(${skew.toFixed(2)}deg)`
      })
      if (plus.current) plus.current.style.rotate = `${p * 540}deg`
      raf = visible ? requestAnimationFrame(tick) : 0
    }
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible && !raf) raf = requestAnimationFrame(tick)
    })
    io.observe(el)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <div ref={ref} className="scene scene-scroll" role="img" aria-label="Sən, dostların, yeni tanışlar. Bu axşam, həftə sonu, elə indi.">
      {ROWS.map((text, k) => (
        <div key={k} ref={(n) => void (rows.current[k] = n)} className={`scroll-row scroll-row-${k}`} aria-hidden>
          {[0, 1, 2, 3].map((c) => (
            <span key={c}>{text}</span>
          ))}
        </div>
      ))}
      <span ref={plus} className="scroll-plus" aria-hidden>
        +
      </span>
    </div>
  )
}

/* ---------- Rules, safety, privacy, help: marked up with a pen ---------- */

function MarkerScene() {
  const [ref, on] = useInView<HTMLDivElement>()
  return (
    <div
      ref={ref}
      className={`scene scene-marker ${on ? 'is-on' : ''}`}
      role="img"
      aria-label="Qaydalar sadədir: hörmətli ol, sözündə dur, vaxtında gəl və həyatını doldur."
    >
      <span className="scene-kicker" aria-hidden>
        Qısa versiya
      </span>
      <p className="marker-text" aria-hidden>
        Qaydalar sadədir:{' '}
        <span className="nw">
          <span className="mk mk-hl">hörmətli ol</span>,
        </span>{' '}
        <span className="nw">
          <span className="mk mk-ul">
            sözündə dur
            <svg viewBox="0 0 200 20" preserveAspectRatio="none">
              <path pathLength={1} d="M3 13 C 40 5, 72 17, 106 10 S 168 6, 197 12" />
            </svg>
          </span>
          ,
        </span>{' '}
        <span className="mk mk-strike">gec</span> vaxtında gəl və{' '}
        <span className="nw">
          <span className="mk mk-circle">
            həyatını doldur
            <svg viewBox="0 0 300 100" preserveAspectRatio="none">
              <path pathLength={1} d="M168 7 C 70 2, 8 20, 7 50 C 6 84, 110 97, 196 92 C 276 87, 297 62, 291 37 C 285 13, 226 2, 128 10" />
            </svg>
          </span>
          <span className="mk-plus">+</span>
        </span>
      </p>
    </div>
  )
}

/* ---------- Everything else (sign-in, 404 …): a spotlight over the name ---------- */

function SpotScene() {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const set = (x: number, y: number) => {
      el.style.setProperty('--x', `${(x * 100).toFixed(2)}%`)
      el.style.setProperty('--y', `${(y * 100).toFixed(2)}%`)
    }
    if (reducedMotion()) {
      set(0.42, 0.5)
      el.classList.add('is-on')
      return
    }
    let raf = 0
    let visible = false
    let hover = false
    const cur = { x: 0.2, y: 0.5 }
    const target = { x: 0.2, y: 0.5 }
    const start = performance.now()

    const tick = (now: number) => {
      if (!hover) {
        // drift on its own along a slow figure of eight
        const t = (now - start) / 1000
        target.x = 0.5 + 0.4 * Math.sin(t * 0.55)
        target.y = 0.5 + 0.3 * Math.sin(t * 1.1 + 0.6)
      }
      cur.x += (target.x - cur.x) * 0.09
      cur.y += (target.y - cur.y) * 0.09
      set(cur.x, cur.y)
      raf = visible ? requestAnimationFrame(tick) : 0
    }
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      target.x = (e.clientX - r.left) / r.width
      target.y = (e.clientY - r.top) / r.height
      hover = true
      el.classList.add('is-hover')
    }
    const leave = () => {
      hover = false
      el.classList.remove('is-hover')
    }
    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting
        if (visible) {
          el.classList.add('is-on')
          if (!raf) raf = requestAnimationFrame(tick)
        }
      },
      { threshold: 0.3 },
    )
    io.observe(el)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
    }
  }, [])

  return (
    <div className="scene scene-spot" role="img" aria-label="Gənc+. Boş vaxtını yox, həyatını doldur.">
      <div ref={ref} className="spot-word" aria-hidden>
        <span className="spot-base">
          GƏNC<b>+</b>
        </span>
        <span className="spot-lit">
          GƏNC<b>+</b>
        </span>
        <span className="spot-ring" />
      </div>
      <div className="spot-cap" aria-hidden>
        <span>Boş vaxtını yox, həyatını doldur</span>
        <span>Bakı · real görüşlər</span>
      </div>
    </div>
  )
}
