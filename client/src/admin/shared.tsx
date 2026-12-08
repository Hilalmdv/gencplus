import { useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { MailStatus } from '../api'
import { toast } from '../fx'

const MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek']
const BAKU = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Baku',
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** "12 dek 2026, 14:30" in Baku time (browsers lack Azerbaijani month names). */
export function stamp(iso: string | null, withTime = true) {
  if (!iso) return '–'
  const p = Object.fromEntries(BAKU.formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  const date = `${Number(p.day)} ${MONTHS[Number(p.month) - 1]} ${p.year}`
  return withTime ? `${date}, ${p.hour}:${p.minute}` : date
}

export function Pill({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'ink' | 'mute' | 'info'; children: ReactNode }) {
  return <span className={`ad-pill ad-pill-${tone}`}>{children}</span>
}

/** Toast that also says what happened to the letter. */
export function done(text: string, mail: MailStatus) {
  if (mail === 'sent') toast(`${text}. Məktub göndərildi.`)
  else if (mail === 'failed') toast(`${text}, amma məktub göndərilmədi (SMTP xətası).`, 'error')
  else if (mail === 'not_configured') toast(`${text}. SMTP qurulmayıb, məktub yalnız jurnala yazıldı.`, 'info')
  else toast(text)
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <header className="ad-head">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children && <div className="ad-head-tools">{children}</div>}
    </header>
  )
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { key: T; label: string; n?: number }[] }) {
  return (
    <div className="ad-tabs" role="tablist">
      {items.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} className={value === t.key ? 'on' : ''} onClick={() => onChange(t.key)}>
          {t.label}
          {t.n !== undefined && <span>{t.n}</span>}
        </button>
      ))}
    </div>
  )
}

/** Search box that reports its value 300 ms after typing stops. */
export function SearchBox({ placeholder, onChange, initial = '' }: { placeholder: string; onChange: (v: string) => void; initial?: string }) {
  const [v, setV] = useState(initial)
  useEffect(() => {
    const t = setTimeout(() => onChange(v.trim()), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v])
  return <input className="ad-search" type="search" placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)} />
}

export type DialogSpec = {
  title: string
  target: string
  /** Who gets the letter; omit when no letter goes out. */
  mailTo?: string
  confirm: string
  danger?: boolean
  /** required: reason must be written; optional: may be empty; none: no reason field */
  reason: 'required' | 'optional' | 'none'
  presets?: string[]
  note?: string
  run: (reason: string) => Promise<void>
}

/** Confirmation dialog with the reason that goes into the letter. */
export function ReasonDialog({ spec, mailConfigured, onClose }: { spec: DialogSpec; mailConfigured: boolean; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const short = spec.reason === 'required' && reason.trim().length < 5
  const submit = async () => {
    if (short) return setError('Səbəbi ən azı 5 simvolla yazın')
    setBusy(true)
    setError('')
    try {
      await spec.run(reason.trim())
      onClose()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  const sendsMail = Boolean(spec.mailTo) && (spec.reason !== 'optional' || reason.trim().length > 0)

  return (
    <div className="ad-dialog-back" onMouseDown={() => !busy && onClose()}>
      <div className="ad-dialog" role="dialog" aria-modal="true" aria-label={spec.title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="ad-dialog-head">
          <div>
            <span className="ad-dialog-kicker">{spec.title}</span>
            <strong>{spec.target}</strong>
          </div>
          <button className="ad-icon" onClick={onClose} aria-label="Bağla" disabled={busy}>
            <X size={18} />
          </button>
        </div>

        {spec.note && <p className="ad-dialog-note">{spec.note}</p>}

        {spec.reason !== 'none' && (
          <label className="ad-field">
            <span>
              Səbəb {spec.reason === 'required' ? <em>məcburi</em> : <em>istəyə görə</em>}
            </span>
            {spec.presets && (
              <div className="ad-presets">
                {spec.presets.map((p) => (
                  <button type="button" key={p} onClick={() => setReason(p)} className={reason === p ? 'on' : ''}>
                    {p}
                  </button>
                ))}
              </div>
            )}
            <textarea rows={4} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="İstifadəçi bu mətni məktubda görəcək" autoFocus />
            <small>{reason.length}/500</small>
          </label>
        )}

        {spec.mailTo && (
          <div className={`ad-mailnote ${sendsMail ? '' : 'off'}`}>
            {sendsMail ? (
              <>
                Səbəb məktubla <b>{spec.mailTo}</b> ünvanına göndəriləcək.
                {!mailConfigured && ' SMTP hələ qurulmayıb: məktub göndərilməyəcək, yalnız jurnala yazılacaq.'}
              </>
            ) : (
              'Səbəb yazılmasa, məktub göndərilmir.'
            )}
          </div>
        )}

        {error && <div className="ad-error">{error}</div>}

        <div className="ad-dialog-foot">
          <button className="ad-btn" onClick={onClose} disabled={busy}>
            İmtina
          </button>
          <button className={`ad-btn ${spec.danger ? 'ad-btn-danger' : 'ad-btn-primary'}`} onClick={submit} disabled={busy || short}>
            {busy ? 'Gözləyin…' : spec.confirm}
          </button>
        </div>
      </div>
    </div>
  )
}

export const BLOCK_REASONS = ['Spam və reklam elanları', 'Saxta profil', 'Təhqiramiz davranış', 'Təkrarlanan qayda pozuntusu']
export const DELETE_ACTIVITY_REASONS = ['Reklam və ya satış elanı', 'Saxta və ya yanıltıcı məlumat', 'Təhlükəli fəaliyyət', 'Təhqiramiz məzmun']
export const HIDE_REASONS = ['Məlumat natamamdır, yoxlanılır', 'Şikayət daxil olub, yoxlanılır', 'Vaxt və ya məkan dəqiq deyil']
