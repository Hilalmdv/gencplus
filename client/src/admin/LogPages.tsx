import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AlignLeft, Eye, Send, TriangleAlert } from 'lucide-react'
import { adminApi, type AdminEmail, type ModerationEntry } from '../api'
import { ErrorView, Loader, errorKind } from '../components/Status'
import { useAdmin } from './AdminApp'
import { PageHead, Pill, stamp } from './shared'
import { toast } from '../fx'

// eslint-disable-next-line react-refresh/only-export-components
export const ACTIONS: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'mute' | 'info' }> = {
  block: { label: 'Bloklandı', tone: 'bad' },
  unblock: { label: 'Blok götürüldü', tone: 'ok' },
  delete_user: { label: 'Hesab silindi', tone: 'bad' },
  hide: { label: 'Elan gizlədildi', tone: 'warn' },
  unhide: { label: 'Elan açıldı', tone: 'ok' },
  delete_activity: { label: 'Elan silindi', tone: 'bad' },
  resolve_report: { label: 'Şikayət bağlandı', tone: 'info' },
  create_category: { label: 'Kateqoriya əlavə edildi', tone: 'ok' },
  update_category: { label: 'Kateqoriya dəyişdi', tone: 'info' },
  delete_category: { label: 'Kateqoriya silindi', tone: 'bad' },
  reply_message: { label: 'Müraciətə cavab', tone: 'ok' },
}

const MAIL: Record<AdminEmail['status'], { label: string; tone: 'ok' | 'bad' | 'warn' }> = {
  sent: { label: 'Göndərildi', tone: 'ok' },
  failed: { label: 'Xəta', tone: 'bad' },
  not_configured: { label: 'Göndərilmədi', tone: 'warn' },
}

export function EmailsPage() {
  const { version, changed } = useAdmin()
  const [data, setData] = useState<{ configured: boolean; items: AdminEmail[] } | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [open, setOpen] = useState<number | null>(null)

  useEffect(() => {
    adminApi.emails().then(setData).catch(setError)
  }, [version])

  if (error) return <ErrorView compact kind={errorKind(error)} onRetry={changed} />
  if (!data) return <Loader />

  const sent = data.items.filter((m) => m.status === 'sent').length
  const failed = data.items.filter((m) => m.status === 'failed').length

  return (
    <>
      <PageHead title="Məktublar" sub="Saytın göndərdiyi bütün məktublar: xoş gəldiniz, moderasiya, şikayət və müraciət bildirişləri" />
      {!data.configured && (
        <div className="ad-banner">
          <TriangleAlert size={18} />
          <div>
            <strong>SMTP qurulmayıb.</strong> Aşağıdakı məktublar istifadəçilərə getməyib, yalnız burada saxlanılıb. Qurulandan sonra yeni
            məktublar avtomatik göndəriləcək.
          </div>
        </div>
      )}

      <section className="ad-card ad-smtp">
        <div className="ad-smtp-state">
          <span className={`ad-smtp-dot ${data.configured ? 'on' : ''}`} />
          <div>
            <strong>{data.configured ? 'SMTP qoşulub' : 'SMTP qoşulmayıb'}</strong>
            <span>
              {sent} göndərildi{failed ? ` · ${failed} xəta` : ''} · son {data.items.length} məktub
            </span>
          </div>
        </div>
        {data.configured && <TestMail onSent={changed} />}
      </section>

      {data.items.length === 0 ? (
        <p className="ad-empty ad-card">Hələ heç bir məktub göndərilməyib.</p>
      ) : (
        <div className="ad-mails">
          {data.items.map((m) => (
            <article key={m.id} className={`ad-mail ${open === m.id ? 'open' : ''}`}>
              <button className="ad-mail-row" onClick={() => setOpen(open === m.id ? null : m.id)} aria-expanded={open === m.id}>
                <Pill tone={MAIL[m.status].tone}>{MAIL[m.status].label}</Pill>
                <strong>{m.subject}</strong>
                <span>{m.to}</span>
                <time>{stamp(m.createdAt)}</time>
              </button>
              {open === m.id && <MailBody m={m} />}
            </article>
          ))}
        </div>
      )}
    </>
  )
}

/** One letter opened: as the recipient sees it, or as plain text. */
function MailBody({ m }: { m: AdminEmail }) {
  const [view, setView] = useState<'html' | 'text'>(m.html ? 'html' : 'text')
  const frame = useRef<HTMLIFrameElement>(null)
  const fit = () => {
    const doc = frame.current?.contentDocument
    if (doc && frame.current) frame.current.style.height = `${doc.documentElement.scrollHeight}px`
  }
  return (
    <div className="ad-mail-body">
      {m.html && (
        <div className="ad-seg" role="tablist" aria-label="Məktubun görünüşü">
          <button role="tab" aria-selected={view === 'html'} className={view === 'html' ? 'on' : ''} onClick={() => setView('html')}>
            <Eye size={14} /> Görünüş
          </button>
          <button role="tab" aria-selected={view === 'text'} className={view === 'text' ? 'on' : ''} onClick={() => setView('text')}>
            <AlignLeft size={14} /> Mətn
          </button>
        </div>
      )}
      {view === 'html' && m.html ? (
        <iframe
          ref={frame}
          className="ad-mail-frame"
          title={m.subject}
          srcDoc={m.html}
          sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          onLoad={() => {
            fit()
            setTimeout(fit, 400) // again once the web font has arrived
          }}
        />
      ) : (
        <pre>{m.body}</pre>
      )}
      {m.error && <div className="ad-error">SMTP xətası: {m.error}</div>}
    </div>
  )
}

/** Sends a sample letter to check the SMTP settings. */
function TestMail({ onSent }: { onSent: () => void }) {
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const r = await adminApi.testEmail(to.trim() || undefined)
      if (r.mail === 'sent') toast(`Test məktubu ${r.to} ünvanına göndərildi`)
      else toast('Test məktubu göndərilmədi, xətaya aşağıda baxın', 'error')
      onSent()
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="ad-smtp-test" onSubmit={send}>
      <input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="Komanda ünvanı (boş saxlasanız)" aria-label="Test ünvanı" />
      <button className="ad-btn ad-btn-sm" disabled={busy}>
        <Send size={14} /> {busy ? 'Göndərilir…' : 'Test göndər'}
      </button>
    </form>
  )
}

export function LogPage() {
  const { version, changed } = useAdmin()
  const [rows, setRows] = useState<ModerationEntry[] | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    adminApi.log().then(setRows).catch(setError)
  }, [version])

  if (error) return <ErrorView compact kind={errorKind(error)} onRetry={changed} />
  if (!rows) return <Loader />

  return (
    <>
      <PageHead title="Jurnal" sub="Adminlərin etdiyi hər əməliyyat, səbəbi ilə" />
      {rows.length === 0 ? (
        <p className="ad-empty ad-card">Hələ heç bir əməliyyat olmayıb.</p>
      ) : (
        <div className="ad-table-wrap">
          <table className="ad-table ad-table-cards">
            <thead>
              <tr>
                <th>Vaxt</th>
                <th>Əməliyyat</th>
                <th>Hədəf</th>
                <th>Səbəb</th>
                <th>Admin</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id}>
                  <td className="mono nowrap" data-label="Vaxt">{stamp(l.created_at)}</td>
                  <td>
                    <Pill tone={ACTIONS[l.action]?.tone ?? 'mute'}>{ACTIONS[l.action]?.label ?? l.action}</Pill>
                  </td>
                  <td data-label="Hədəf">{l.target_label}</td>
                  <td className="ad-reason" data-label="Səbəb">{l.reason || '–'}</td>
                  <td data-label="Admin">{l.admin_name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
