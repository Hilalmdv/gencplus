import { Component, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Plus, RotateCw, Search, WifiOff } from 'lucide-react'
import { ApiError } from '../api'
import { setPalette } from '../fx'
import { Stamp } from './NoticeBoard'

/* ---------- Loading ---------- */

/** Seats filling up one by one, the same idea as on the cards. */
export function Loader({ label = 'Yüklənir', full }: { label?: string; full?: boolean }) {
  return (
    <div className={`loader ${full ? 'loader-full' : ''}`} role="status" aria-live="polite">
      <span className="loader-mark" aria-hidden>
        +
      </span>
      <span className="loader-seats" aria-hidden>
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="loader-text">{label}…</span>
    </div>
  )
}

/* ---------- Errors ---------- */

export type ErrorKind = 'notfound' | 'activity' | 'user' | 'forbidden' | 'offline' | 'server' | 'crash'

/** Picks the right error screen for something an API call threw. */
export function errorKind(e: unknown, missing: ErrorKind = 'notfound'): ErrorKind {
  if (!(e instanceof ApiError)) return 'crash'
  if (e.status === 0) return 'offline'
  if (e.status === 404 || e.status === 400) return missing
  return 'server'
}

const KINDS: Record<ErrorKind, { code: string; stamp: string; core: ReactNode; title: string; text: string }> = {
  notfound: {
    code: '404',
    stamp: 'SƏHİFƏ TAPILMADI · 404 · GƏNC+ ·',
    core: <strong>?</strong>,
    title: 'Bu səhifə tapılmadı',
    text: 'Link köhnə ola bilər və ya səhifə silinib. Ana səhifədən davam edin və ya axtarın.',
  },
  activity: {
    code: '404',
    stamp: 'ELAN TAPILMADI · 404 · GƏNC+ ·',
    core: <strong>?</strong>,
    title: 'Bu elan tapılmadı',
    text: 'Elan silinib, ləğv edilib və ya link səhv yazılıb. Bu arada başqa fəaliyyətlərə baxa bilərsiniz.',
  },
  user: {
    code: '404',
    stamp: 'İSTİFADƏÇİ TAPILMADI · 404 ·',
    core: <strong>?</strong>,
    title: 'Bu istifadəçi tapılmadı',
    text: 'Hesab silinib və ya link səhvdir.',
  },
  forbidden: {
    code: '403',
    stamp: 'GİRİŞ QADAĞANDIR · 403 · GƏNC+ ·',
    core: <strong>!</strong>,
    title: 'Bu bölməyə giriş icazəniz yoxdur',
    text: 'Bu səhifə yalnız Gənc+ moderatorları üçündür. Başqa hesabla daxil olmusunuzsa, çıxıb admin hesabı ilə daxil olun.',
  },
  offline: {
    code: 'Oflayn',
    stamp: 'BAĞLANTI YOXDUR · OFLAYN · GƏNC+ ·',
    core: <WifiOff size={30} strokeWidth={2.2} />,
    title: 'Serverə qoşulmaq alınmadı',
    text: 'İnternet bağlantınızı yoxlayın. Bağlantı bərpa olunanda yenidən cəhd edin.',
  },
  server: {
    code: '500',
    stamp: 'SERVER XƏTASI · 500 · GƏNC+ ·',
    core: <strong>!</strong>,
    title: 'Serverdə xəta baş verdi',
    text: 'Problem bizim tərəfdədir və artıq qeydə alınıb. Bir azdan yenidən cəhd edin.',
  },
  crash: {
    code: 'Xəta',
    stamp: 'NƏSƏ DÜZ GETMƏDİ · GƏNC+ ·',
    core: <strong>!</strong>,
    title: 'Nəsə düz getmədi',
    text: 'Səhifəni göstərərkən gözlənilməz xəta baş verdi. Səhifəni yeniləyin, problem davam edərsə bir az sonra yoxlayın.',
  },
}

/**
 * Full error screen: a big code with a turning stamp, and a note pinned
 * over it that says what happened and what to do next.
 */
export function ErrorView({ kind, onRetry, compact }: { kind: ErrorKind; onRetry?: () => void; compact?: boolean }) {
  const k = KINDS[kind]
  const digits = /^\d{3}$/.test(k.code)
  const stamp = (
    <Stamp text={k.stamp} className="oops-stamp">
      {k.core}
    </Stamp>
  )
  const retry = onRetry ?? (kind === 'crash' ? () => window.location.reload() : undefined)

  return (
    <section className={`oops oops-${kind} ${compact ? 'oops-compact' : ''}`}>
      {!compact && (
        <div className={`oops-code ${digits ? '' : 'oops-word'}`} aria-hidden>
          {digits ? (
            <>
              <span>{k.code[0]}</span>
              {stamp}
              <span>{k.code[2]}</span>
            </>
          ) : (
            <>
              <span>{k.code}</span>
              {stamp}
            </>
          )}
        </div>
      )}

      <div className="oops-note pinned">
        <span className="mono oops-kicker">{digits ? `Xəta ${k.code}` : kind === 'offline' ? 'Bağlantı' : 'Xəta'}</span>
        <h1>{k.title}</h1>
        <p>{k.text}</p>
        <div className="oops-actions">
          {retry && (
            <button className="btn btn-primary" onClick={retry}>
              <RotateCw size={16} /> {kind === 'crash' ? 'Səhifəni yenilə' : 'Yenidən cəhd et'}
            </button>
          )}
          <Link to="/" className={`btn ${retry ? '' : 'btn-primary'}`}>
            <ArrowLeft size={16} /> Ana səhifə
          </Link>
          {(kind === 'notfound' || kind === 'activity') && (
            <button className="btn btn-ghost" onClick={() => setPalette(true)}>
              <Search size={16} /> Axtar
            </button>
          )}
          {kind === 'activity' && (
            <Link to="/new" className="btn btn-ghost">
              <Plus size={16} /> Elan yarat
            </Link>
          )}
        </div>
      </div>
    </section>
  )
}

/** Catches render errors so one broken page does not blank the whole site. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.error(error)
  }
  render() {
    return this.state.failed ? <ErrorView kind="crash" /> : this.props.children
  }
}
