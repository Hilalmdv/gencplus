import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ExternalLink, EyeOff, Trash2 } from 'lucide-react'
import { adminApi, type AdminReport } from '../api'
import { ErrorView, Loader, errorKind } from '../components/Status'
import { useAdmin } from './AdminApp'
import { activityActions } from './ActivitiesPage'
import { reasonLabel } from './Overview'
import { PageHead, Pill, Tabs, done, stamp } from './shared'

type Status = 'open' | 'resolved' | 'all'

export default function ReportsPage() {
  const { ask, version, changed } = useAdmin()
  const [status, setStatus] = useState<Status>('open')
  const [rows, setRows] = useState<AdminReport[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const act = activityActions(ask, changed)

  useEffect(() => {
    setError(null)
    adminApi.reports(status).then(setRows).catch(setError)
  }, [status, version])

  const resolve = async (r: AdminReport) => {
    try {
      await adminApi.resolveReport(r.id)
      done('Şikayət bağlandı', null)
      changed()
    } catch (e) {
      done((e as Error).message, null)
    }
  }

  return (
    <>
      <PageHead title="Şikayətlər" sub="İstifadəçilərin elanlar barədə göndərdiyi şikayətlər" />
      <Tabs<Status>
        value={status}
        onChange={setStatus}
        items={[
          { key: 'open', label: 'Baxılmayıb' },
          { key: 'resolved', label: 'Baxılıb' },
          { key: 'all', label: 'Hamısı' },
        ]}
      />

      {error ? (
        <ErrorView compact kind={errorKind(error)} onRetry={changed} />
      ) : !rows ? (
        <Loader />
      ) : rows.length === 0 ? (
        <p className="ad-empty ad-card">{status === 'open' ? 'Baxılmamış şikayət yoxdur. Hər şey qaydasındadır.' : 'Şikayət yoxdur.'}</p>
      ) : (
        <div className="ad-reports">
          {rows.map((r) => {
            const ref = { id: r.activity.id, title: r.activity.title, ownerName: r.owner.name, ownerEmail: r.owner.email }
            return (
              <article key={r.id} className={`ad-report ${r.resolvedAt ? 'is-off' : ''}`}>
                <div className="ad-report-main">
                  <div className="ad-report-top">
                    <Pill tone={r.reason === 'unsafe' || r.reason === 'offensive' ? 'bad' : 'warn'}>{reasonLabel(r.reason)}</Pill>
                    {r.activity.hidden && <Pill tone="warn">Elan gizlidir</Pill>}
                    {r.resolvedAt && <Pill tone="mute">Baxılıb {stamp(r.resolvedAt, false)}</Pill>}
                    <time>{stamp(r.createdAt)}</time>
                  </div>
                  <h3>{r.activity.title}</h3>
                  {r.note ? <blockquote>{r.note}</blockquote> : <p className="ad-sub">Əlavə qeyd yazılmayıb.</p>}
                  <p className="ad-report-who">
                    Şikayət edən: <Link to={`/u/${r.reporter.id}`} target="_blank">{r.reporter.name}</Link> · Təşkilatçı:{' '}
                    <Link to={`/u/${r.owner.id}`} target="_blank">{r.owner.name}</Link>
                  </p>
                </div>
                <div className="ad-report-actions">
                  <Link to={`/activity/${r.activity.id}`} target="_blank" className="ad-btn ad-btn-sm">
                    <ExternalLink size={14} /> Elana bax
                  </Link>
                  {!r.resolvedAt && (
                    <>
                      {!r.activity.hidden && (
                        <button className="ad-btn ad-btn-sm" onClick={() => act.hide(ref)}>
                          <EyeOff size={14} /> Gizlət
                        </button>
                      )}
                      <button className="ad-btn ad-btn-sm ad-btn-danger-ghost" onClick={() => act.remove(ref)}>
                        <Trash2 size={14} /> Elanı sil
                      </button>
                      <button className="ad-btn ad-btn-sm ad-btn-primary" onClick={() => resolve(r)}>
                        <Check size={14} /> Qayda pozulmayıb
                      </button>
                    </>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
