import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Archive, ArchiveRestore, Reply, Send, TriangleAlert } from 'lucide-react'
import { adminApi, type ContactMessage } from '../api'
import { ErrorView, Loader, errorKind } from '../components/Status'
import { useAdmin } from './AdminApp'
import { PageHead, Pill, Tabs, done, stamp } from './shared'

type Status = 'new' | 'answered' | 'archived' | 'all'

const STATE: Record<ContactMessage['status'], { label: string; tone: 'bad' | 'ok' | 'mute' }> = {
  new: { label: 'Yeni', tone: 'bad' },
  answered: { label: 'Cavablanıb', tone: 'ok' },
  archived: { label: 'Arxivdə', tone: 'mute' },
}

/** Messages from the site's contact form, answered by email. */
export default function MessagesPage() {
  const { version, changed, mailConfigured } = useAdmin()
  const [params, setParams] = useSearchParams()
  const status = (params.get('status') as Status) || 'new'
  const [rows, setRows] = useState<ContactMessage[] | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    setError(null)
    adminApi.messages(status).then(setRows).catch(setError)
  }, [status, version])

  return (
    <>
      <PageHead title="Müraciətlər" sub="Saytdakı əlaqə formasından gələn mesajlar. Cavab istifadəçinin emailinə göndərilir." />
      {!mailConfigured && (
        <div className="ad-banner">
          <TriangleAlert size={18} />
          <div>
            <strong>SMTP qurulmayıb.</strong> Müraciətlər burada saxlanılır, amma cavablar və bildirişlər email ilə getməyəcək.
          </div>
        </div>
      )}
      <Tabs<Status>
        value={status}
        onChange={(s) => setParams(s === 'new' ? {} : { status: s }, { replace: true })}
        items={[
          { key: 'new', label: 'Yeni' },
          { key: 'answered', label: 'Cavablanmış' },
          { key: 'archived', label: 'Arxiv' },
          { key: 'all', label: 'Hamısı' },
        ]}
      />

      {error ? (
        <ErrorView compact kind={errorKind(error)} onRetry={changed} />
      ) : !rows ? (
        <Loader />
      ) : rows.length === 0 ? (
        <p className="ad-empty ad-card">{status === 'new' ? 'Yeni müraciət yoxdur.' : 'Bu bölmədə müraciət yoxdur.'}</p>
      ) : (
        <div className="ad-msgs">
          {rows.map((m) => (
            <MessageCard key={m.id} m={m} onChanged={changed} />
          ))}
        </div>
      )}
    </>
  )
}

function MessageCard({ m, onChanged }: { m: ContactMessage; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const send = async () => {
    if (text.trim().length < 5) return setError('Cavab ən azı 5 simvol olmalıdır')
    setBusy(true)
    setError('')
    try {
      const r = await adminApi.replyMessage(m.id, text.trim())
      done('Cavab yazıldı', r.mail)
      onChanged()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const toggleArchive = async () => {
    setBusy(true)
    try {
      if (m.status === 'archived') await adminApi.restoreMessage(m.id)
      else await adminApi.archiveMessage(m.id)
      done(m.status === 'archived' ? 'Müraciət geri qaytarıldı' : 'Müraciət arxivə köçürüldü', null)
      onChanged()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <article className={`ad-msg ad-card ${m.status === 'new' ? 'is-new' : ''}`}>
      <header className="ad-msg-head">
        <div>
          <strong>{m.name}</strong>
          <a href={`mailto:${m.email}`}>{m.email}</a>
        </div>
        <div className="ad-msg-meta">
          <Pill tone="info">{m.topic}</Pill>
          <Pill tone={STATE[m.status].tone}>{STATE[m.status].label}</Pill>
          <span className="mono">#{m.id} · {stamp(m.createdAt)}</span>
        </div>
      </header>

      <p className="ad-msg-body">{m.message}</p>

      {m.reply && (
        <div className="ad-msg-reply">
          <span className="ad-kicker">
            Cavab · {m.repliedBy} · {stamp(m.repliedAt)}
          </span>
          <p>{m.reply}</p>
        </div>
      )}

      {open && (
        <div className="ad-msg-compose">
          <label className="ad-input">
            <span>
              Cavab <em>{m.email} ünvanına gedəcək</em>
            </span>
            <textarea
              rows={5}
              maxLength={4000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Salam, ${m.name}. …`}
              autoFocus
            />
          </label>
        </div>
      )}
      {error && <div className="ad-error">{error}</div>}

      <footer className="ad-msg-actions">
        {open ? (
          <>
            <button className="ad-btn ad-btn-sm" onClick={() => setOpen(false)} disabled={busy}>
              İmtina
            </button>
            <button className="ad-btn ad-btn-sm ad-btn-primary" onClick={send} disabled={busy || text.trim().length < 5}>
              <Send size={14} /> {busy ? 'Göndərilir…' : 'Göndər'}
            </button>
          </>
        ) : (
          <>
            <button className="ad-btn ad-btn-sm" onClick={toggleArchive} disabled={busy}>
              {m.status === 'archived' ? <ArchiveRestore size={14} /> : <Archive size={14} />}
              {m.status === 'archived' ? 'Geri qaytar' : 'Arxivlə'}
            </button>
            <button className="ad-btn ad-btn-sm ad-btn-primary" onClick={() => setOpen(true)}>
              <Reply size={14} /> {m.reply ? 'Yenidən cavab yaz' : 'Cavab yaz'}
            </button>
          </>
        )}
      </footer>
    </article>
  )
}
