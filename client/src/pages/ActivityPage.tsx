import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Flag, Link2, Lock, Pencil, Phone } from 'lucide-react'
import { api, type Activity, type ActivityDetail } from '../api'
import { useAuth } from '../auth'
import { countdown, dateParts, formatCost } from '../constants'
import { confetti, toast } from '../fx'
import { Avatar, CategoryLabel, OfficialBadge, Seats } from '../components/ui'
import { ErrorView, Loader, errorKind } from '../components/Status'
import { Stamp, Ticker } from '../components/NoticeBoard'
import { cameFrom } from '../scroll'

const REASONS = [
  { key: 'spam', label: 'Reklam və ya spam' },
  { key: 'fake', label: 'Saxta elan' },
  { key: 'unsafe', label: 'Təhlükəli görünür' },
  { key: 'offensive', label: 'Təhqiramiz məzmun' },
  { key: 'other', label: 'Digər' },
]

/** Re-render every 30s so the countdown stays fresh. */
function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export default function ActivityPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const now = useNow()
  const [a, setA] = useState<ActivityDetail | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const joinRef = useRef<HTMLButtonElement>(null)
  const [others, setOthers] = useState<Activity[]>([])
  const [reporting, setReporting] = useState(false)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [reported, setReported] = useState(false)
  // Phones: the ticket with the join button sits below the description, so a slim bar
  // offers the same action while the ticket is off screen.
  const [ticket, setTicket] = useState<HTMLDivElement | null>(null)
  const [ticketSeen, setTicketSeen] = useState(true)

  useEffect(() => {
    if (!ticket) return
    const io = new IntersectionObserver(([e]) => setTicketSeen(e.isIntersecting), {
      // the top edge sits below the sticky header: a ticket tucked behind it is out of sight
      rootMargin: '-120px 0px -40px 0px',
    })
    io.observe(ticket)
    return () => io.disconnect()
  }, [ticket])

  // Other open activities for the strip at the bottom.
  useEffect(() => {
    api
      .activities({})
      .then((list) => setOthers(list.filter((x) => x.id !== Number(id) && !x.isFull && new Date(x.startsAt).getTime() > Date.now())))
      .catch(() => {})
  }, [id])

  useEffect(() => {
    setError(null)
    api.activity(Number(id)).then(setA).catch(setError)
  }, [id, user?.id, attempt])

  if (error) {
    const kind = errorKind(error, 'activity')
    return <ErrorView kind={kind} onRetry={kind === 'activity' ? undefined : () => setAttempt((n) => n + 1)} />
  }
  if (!a) return <Loader label="Elan yüklənir" />

  const when = dateParts(a.startsAt)
  const left = countdown(a.startsAt, now)
  const started = left === null
  const openSlots = Math.max(0, a.spots - a.joined)

  // What the stamp on the ticket says, by state.
  const stamp =
    a.status === 'cancelled'
      ? null
      : a.isJoined
        ? {
            text: 'SİZ QOŞULMUSUNUZ · GƏNC+ ·',
            core: <Check size={34} strokeWidth={2.5} />,
          }
        : started
          ? {
              text: 'FƏALİYYƏT BAŞLAYIB · GƏNC+ ·',
              core: <strong>{a.filled}</strong>,
              sub: 'nəfər',
            }
          : a.isFull
            ? {
                text: 'YERLƏR DOLUB · GƏNC+ · BAKI ·',
                core: <strong>0</strong>,
                sub: 'yer',
              }
            : {
                text: 'BOŞ YER VAR · QOŞUL · GƏNC+ ·',
                core: <strong>{openSlots}</strong>,
                sub: openSlots === 1 ? 'son yer' : 'yer qalıb',
              }

  const run = async (fn: () => Promise<ActivityDetail>, done: string, celebrate = false) => {
    setBusy(true)
    try {
      setA(await fn())
      if (celebrate) confetti(joinRef.current)
      toast(done)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const cancel = async () => {
    if (!confirm('Fəaliyyəti ləğv etmək istədiyinizə əminsiniz?')) return
    setBusy(true)
    try {
      await api.cancelActivity(a.id)
      toast('Fəaliyyət ləğv edildi', 'info')
      navigate('/me')
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  const sendReport = async (e: FormEvent) => {
    e.preventDefault()
    if (!reason) return
    setBusy(true)
    try {
      await api.report(a.id, { reason, note })
      setReported(true)
      setReporting(false)
      toast('Şikayətiniz qəbul edildi, elan yoxlanılacaq', 'info')
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const share = async () => {
    const url = window.location.href
    if (navigator.share) {
      navigator.share({ title: `${a.title} · Gənc+`, url }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      toast('Link kopyalandı')
      setTimeout(() => setCopied(false), 2000)
    }
  }

  // Someone who could still take a seat: not the organiser, not already in, not over.
  const canJoin = a.status !== 'cancelled' && !a.isOwner && !a.isJoined && !started && !a.isFull

  let action
  if (a.status === 'cancelled') {
    action = <div className="alert">Bu fəaliyyət təşkilatçı tərəfindən ləğv edilib.</div>
  } else if (!user) {
    action = (
      <Link to={`/login?next=/activity/${a.id}`} className="btn btn-primary btn-lg btn-block">
        Qoşulmaq üçün daxil ol
      </Link>
    )
  } else if (a.isOwner) {
    action = (
      <>
        <p className="side-note">Bu sizin elanınızdır.</p>
        {!started && (
          <Link to={`/activity/${a.id}/edit`} className="btn btn-block">
            <Pencil size={15} /> Redaktə et
          </Link>
        )}
        <button className="btn btn-danger btn-block" disabled={busy} onClick={cancel}>
          Fəaliyyəti ləğv et
        </button>
      </>
    )
  } else if (a.isJoined) {
    action = (
      <>
        <p className="side-note ok">
          <Check size={16} /> Siz qoşulmusunuz. Görüşənədək!
        </p>
        <button className="btn btn-block" disabled={busy || started} onClick={() => run(() => api.leave(a.id), 'İştirakdan imtina etdiniz')}>
          İştirakdan imtina et
        </button>
      </>
    )
  } else {
    action = (
      <button
        ref={joinRef}
        className="btn btn-primary btn-lg btn-block"
        disabled={busy || a.isFull || started}
        onClick={() => run(() => api.join(a.id), 'Qoşuldunuz. Görüşənədək!', true)}
      >
        {started ? 'Fəaliyyət başlayıb' : a.isFull ? 'Yerlər doludur' : busy ? 'Qoşulur…' : 'Qoşul'}
      </button>
    )
  }

  return (
    <div className={`cat-${a.category}`}>
      <Link
        to="/#activities"
        className="back"
        onClick={(e) => {
          // Came here from the list: step back to it, with its filters and scroll position.
          if (cameFrom(location.key)?.split('?')[0] === '/' && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
            e.preventDefault()
            navigate(-1)
          }
        }}
      >
        <ArrowLeft size={16} /> Bütün fəaliyyətlər
      </Link>

      {a.hidden && (
        <div className="hidden-note">
          <strong>Bu elan moderatorlar tərəfindən gizlədilib</strong> və hazırda digər istifadəçilərə görünmür.
          {a.hiddenReason && <> Səbəb: {a.hiddenReason}.</>}
        </div>
      )}

      <header className="d-head">
        <div className="d-kicker">
          <CategoryLabel category={a.category} />
          <span className="mono">{a.status === 'cancelled' ? 'Ləğv edilib' : (left ?? 'Başlayıb')}</span>
        </div>
        <h1>
          <span className="line">
            <span>{a.title}</span>
          </span>
        </h1>
        <div className="d-organizer">
          <Avatar name={a.owner.name} size="sm" />
          <span>
            <Link to={`/u/${a.owner.id}`} className="person-link">
              <strong>{a.owner.name}</strong>
            </Link>{' '}
            təşkil edir
            {a.owner.official && <OfficialBadge />}
          </span>
        </div>
      </header>

      <dl className="d-facts">
        <div>
          <dt>Tarix</dt>
          <dd>{when.long}</dd>
        </div>
        <div>
          <dt>Saat</dt>
          <dd>{when.time}</dd>
        </div>
        <div>
          <dt>Yer</dt>
          <dd>
            {a.district}
            {a.place && <small>{a.place}</small>}
          </dd>
        </div>
        <div>
          <dt>Xərc</dt>
          <dd>
            {formatCost(a.costAzn)}
            {a.costAzn > 0 && <small>adambaşı, təxmini</small>}
          </dd>
        </div>
      </dl>

      <div className="detail">
        <article className="detail-body">
          {a.description && (
            <section className="d-section">
              <h2>Haqqında</h2>
              <p className="description">{a.description}</p>
            </section>
          )}

          {(a.phone || a.hasPhone) && (
            <section className="d-section">
              <h2>Əlaqə</h2>
              {a.phone ? (
                <div className="contact">
                  <a href={`tel:${a.phone.replace(/\s/g, '')}`} className="btn contact-phone">
                    <Phone size={16} /> {a.phone}
                  </a>
                  <span className="muted">Təşkilatçı {a.owner.name}</span>
                </div>
              ) : (
                <div className="contact contact-locked">
                  <span className="contact-phone btn" aria-hidden>
                    <Lock size={16} /> +994 •• ••• •• ••
                  </span>
                  <span className="muted">
                    Nömrəni görmək üçün{' '}
                    <Link to={`/login?next=/activity/${a.id}`} className="person-link">
                      daxil olun
                    </Link>{' '}
                    və ya{' '}
                    <Link to={`/login?mode=register&next=/activity/${a.id}`} className="person-link">
                      hesab yaradın
                    </Link>
                    .
                  </span>
                </div>
              )}
            </section>
          )}

          <section className="d-section">
            <h2>
              İştirakçılar{' '}
              <span className="mono muted">
                {a.filled}/{a.total}
              </span>
            </h2>
            <p className="muted">
              Təşkilatçının qrupunda {a.groupSize} nəfər var
              {a.joined > 0 && `, ${a.joined} nəfər qoşulub`}.{' '}
              {a.isFull ? 'Bütün yerlər tutulub.' : `Daha ${openSlots} nəfər axtarılır.`}
            </p>
            <ul className="people">
              <li>
                <Avatar name={a.owner.name} size="sm" />
                <Link to={`/u/${a.owner.id}`} className="person-link">
                  {a.owner.name}
                </Link>
                <span className="person-role">
                  Təşkilatçı
                  {a.groupSize > 1 ? `, +${a.groupSize - 1} dost` : ''}
                </span>
              </li>
              {a.participants.map((p) => (
                <li key={p.id}>
                  <Avatar name={p.name} size="sm" />
                  <span>
                    <Link to={`/u/${p.id}`} className="person-link">
                      {p.name}
                    </Link>
                    {p.id === user?.id && <span className="muted"> (siz)</span>}
                  </span>
                  <span className="person-role">İştirakçı</span>
                </li>
              ))}
              {openSlots > 0 && (
                <li className="slot">
                  <span className="slot-circle" />
                  <span>{openSlots} boş yer</span>
                </li>
              )}
            </ul>
          </section>

          <section className="d-section">
            <h2>Təhlükəsizlik</h2>
            <p className="muted">
              İlk görüşləri ictimai yerlərdə keçirin və yaxınlarınıza harada olduğunuzu bildirin. Qabaqcadan heç kimə pul köçürməyin.{' '}
              <Link to="/tehlukesizlik" className="inline-link">
                Ətraflı
              </Link>
            </p>
            {user && !a.isOwner && !reported && !reporting && (
              <button className="link-btn report-btn" onClick={() => setReporting(true)}>
                <Flag size={14} /> Elandan şikayət et
              </button>
            )}
            {reported && <p className="side-note">Şikayətiniz göndərildi. Təşəkkür edirik.</p>}
            {reporting && (
              <form className="report" onSubmit={sendReport}>
                <span className="field-label">Səbəb</span>
                <div className="report-reasons">
                  {REASONS.map((r) => (
                    <label key={r.key} className={`report-reason ${reason === r.key ? 'active' : ''}`}>
                      <input type="radio" name="reason" value={r.key} checked={reason === r.key} onChange={() => setReason(r.key)} />
                      {r.label}
                    </label>
                  ))}
                </div>
                <textarea
                  className="input"
                  rows={2}
                  maxLength={500}
                  placeholder="Əlavə qeyd (istəyə görə)"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <div className="row end" style={{ gap: 8 }}>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReporting(false)}>
                    İmtina
                  </button>
                  <button className="btn btn-danger btn-sm" disabled={!reason || busy}>
                    Göndər
                  </button>
                </div>
              </form>
            )}
          </section>
        </article>

        <aside className="side">
          <div
            ref={setTicket}
            className="side-card pinned"
            style={
              {
                '--tilt': '1deg',
                '--float': '-5px',
                '--drop': '0.35s',
              } as CSSProperties
            }
          >
            {stamp && (
              <Stamp key={stamp.text} text={stamp.text} className="ticket-stamp">
                {stamp.core}
                {stamp.sub && <small>{stamp.sub}</small>}
              </Stamp>
            )}
            <div className="side-left">
              <strong>{a.isFull ? 'Dolub' : openSlots}</strong>
              <span>{a.isFull ? 'Bütün yerlər tutulub' : openSlots === 1 ? 'son yer qalıb' : 'yer qalıb'}</span>
            </div>
            <Seats filled={a.filled} total={a.total} size="lg" />
            {action}
            <button className="link-btn center" onClick={share}>
              {copied ? <Check size={15} /> : <Link2 size={15} />}
              {copied ? 'Link kopyalandı' : 'Linki paylaş'}
            </button>
          </div>
        </aside>
      </div>

      {canJoin &&
        createPortal(
          // In <body>: the page wrapper animates with a transform, which would pin a fixed bar to it.
          <div className={`join-bar ${ticketSeen ? '' : 'is-on'}`} aria-hidden={ticketSeen}>
            <div className="join-bar-info">
              <strong>{openSlots === 1 ? 'Son yer qalıb' : `${openSlots} yer qalıb`}</strong>
              <span>
                {when.rel ?? `${when.day} ${when.month}`}, {when.time} · {formatCost(a.costAzn)}
              </span>
            </div>
            {user ? (
              <button
                className="btn btn-primary"
                tabIndex={ticketSeen ? -1 : 0}
                disabled={busy}
                onClick={() => run(() => api.join(a.id), 'Qoşuldunuz. Görüşənədək!', true)}
              >
                {busy ? 'Qoşulur…' : 'Qoşul'}
              </button>
            ) : (
              <Link to={`/login?next=/activity/${a.id}`} className="btn btn-primary" tabIndex={ticketSeen ? -1 : 0}>
                Daxil ol və qoşul
              </Link>
            )}
          </div>,
          document.body,
        )}

      {others.length > 0 && (
        <section className="more">
          <h2 className="more-title">Digər fəaliyyətlər</h2>
          <Ticker items={others} />
        </section>
      )}
    </div>
  )
}
