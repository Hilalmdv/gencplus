import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BadgeCheck, Eye, EyeOff, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../auth'
import { adminApi, type AdminActivity } from '../api'
import { useCategories } from '../categories'
import { ErrorView, Loader, errorKind } from '../components/Status'
import { useAdmin } from './AdminApp'
import { DELETE_ACTIVITY_REASONS, HIDE_REASONS, PageHead, Pill, SearchBox, Tabs, done, stamp } from './shared'

type Status = 'all' | 'live' | 'official' | 'reported' | 'hidden' | 'cancelled' | 'past'

// eslint-disable-next-line react-refresh/only-export-components
export function activityState(a: Pick<AdminActivity, 'hiddenAt' | 'status' | 'startsAt'>) {
  if (a.hiddenAt) return <Pill tone="warn">Gizli</Pill>
  if (a.status === 'cancelled') return <Pill tone="mute">Ləğv edilib</Pill>
  if (new Date(a.startsAt).getTime() < Date.now()) return <Pill tone="mute">Keçmiş</Pill>
  return <Pill tone="ok">Aktiv</Pill>
}

/** Dialog specs shared with the reports page. */
// eslint-disable-next-line react-refresh/only-export-components
export function activityActions(ask: ReturnType<typeof useAdmin>['ask'], changed: () => void) {
  return {
    hide: (a: { id: number; title: string; ownerName: string; ownerEmail?: string; official?: boolean }) =>
      ask({
        title: 'Elanı gizlət',
        target: a.title,
        mailTo: a.official ? undefined : (a.ownerEmail ?? a.ownerName),
        confirm: 'Gizlət',
        reason: 'optional',
        presets: HIDE_REASONS,
        note: 'Elan saytda görünməyəcək, amma silinmir. Təşkilatçı onu öz profilində “gizlədilib” qeydi ilə görür. Elana aid açıq şikayətlər bağlanır.',
        run: async (reason) => {
          const r = await adminApi.hideActivity(a.id, reason)
          done('Elan gizlədildi', r.mail)
          changed()
        },
      }),
    unhide: (a: { id: number; title: string; ownerName: string; ownerEmail?: string; official?: boolean; hiddenReason?: string }) =>
      ask({
        title: 'Elanı yenidən göstər',
        target: a.title,
        // The owner was told why it was hidden, so they hear that it is back.
        mailTo: a.official || !a.hiddenReason ? undefined : (a.ownerEmail ?? a.ownerName),
        confirm: 'Göstər',
        reason: 'none',
        note: 'Elan yenidən hamıya görünəcək.',
        run: async () => {
          const r = await adminApi.unhideActivity(a.id)
          done('Elan yenidən görünür', r.mail)
          changed()
        },
      }),
    remove: (a: { id: number; title: string; ownerName: string; ownerEmail?: string; official?: boolean }) =>
      ask({
        title: 'Elanı birdəfəlik sil',
        target: a.title,
        mailTo: a.official ? undefined : (a.ownerEmail ?? a.ownerName),
        confirm: 'Elanı sil',
        danger: true,
        reason: a.official ? 'none' : 'required',
        presets: DELETE_ACTIVITY_REASONS,
        note: 'Elan, iştirakçılar siyahısı və şikayətlər silinəcək. Bunu geri qaytarmaq olmur.',
        run: async (reason) => {
          const r = await adminApi.deleteActivity(a.id, reason)
          done('Elan silindi', r.mail)
          changed()
        },
      }),
  }
}

export default function ActivitiesPage() {
  const { ask, version, changed } = useAdmin()
  const { user } = useAuth()
  const { of: categoryOf } = useCategories()
  const [params, setParams] = useSearchParams()
  const fresh = Number(params.get('new')) || 0
  const status = (params.get('status') as Status) || 'all'
  const [q, setQ] = useState(params.get('q')?.trim() ?? '')
  const [rows, setRows] = useState<AdminActivity[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const act = activityActions(ask, changed)

  useEffect(() => {
    setError(null)
    adminApi.activities({ q, status }).then(setRows).catch(setError)
  }, [q, status, version])

  return (
    <>
      <PageHead title="Elanlar" sub="Saytdakı bütün elanlar, gizlədilənlər də daxil">
        <SearchBox placeholder="Başlıq, təşkilatçı və ya email…" onChange={setQ} initial={q} />
        <Link to="/admin/activities/new" className="ad-btn ad-btn-primary">
          <Plus size={16} /> Yeni elan
        </Link>
      </PageHead>

      <Tabs<Status>
        value={status}
        onChange={(s) => setParams(s === 'all' ? {} : { status: s }, { replace: true })}
        items={[
          { key: 'all', label: 'Hamısı' },
          { key: 'live', label: 'Aktiv' },
          { key: 'official', label: 'Rəsmi' },
          { key: 'reported', label: 'Şikayətli' },
          { key: 'hidden', label: 'Gizli' },
          { key: 'cancelled', label: 'Ləğv edilmiş' },
          { key: 'past', label: 'Keçmiş' },
        ]}
      />

      {error ? (
        <ErrorView compact kind={errorKind(error)} onRetry={changed} />
      ) : !rows ? (
        <Loader />
      ) : rows.length === 0 ? (
        <p className="ad-empty ad-card">Bu filtrə uyğun elan yoxdur.</p>
      ) : (
        <div className="ad-table-wrap">
          <table className="ad-table ad-table-cards">
            <thead>
              <tr>
                <th>Elan</th>
                <th>Təşkilatçı</th>
                <th>Vaxt</th>
                <th className="num">Yer</th>
                <th className="num">Şikayət</th>
                <th>Status</th>
                <th aria-label="Əməliyyatlar" />
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const ref = { id: a.id, title: a.title, ownerName: a.owner.name, ownerEmail: a.owner.email, official: a.owner.official }
                const editable = a.owner.id === user?.id && a.status === 'open' && new Date(a.startsAt).getTime() > Date.now()
                return (
                  <tr key={a.id} className={`${a.hiddenAt ? 'is-off' : ''} ${a.id === fresh ? 'is-new' : ''}`}>
                    <td>
                      <div className="ad-title">
                        <strong>{a.title}</strong>
                        <span className={`ad-cat cat-${a.category}`}>
                          <i /> {categoryOf(a.category).short} · {a.district}
                        </span>
                        {a.hiddenAt && a.hiddenReason && <div className="ad-sub">Gizlətmə səbəbi: {a.hiddenReason}</div>}
                      </div>
                    </td>
                    <td data-label="Təşkilatçı">
                      <div className="ad-title">
                        <strong>{a.owner.name}</strong>
                        <span>{a.owner.email}</span>
                        {a.owner.official && (
                          <span className="ad-official">
                            <BadgeCheck size={13} /> Rəsmi
                          </span>
                        )}
                        {a.owner.blocked && <Pill tone="bad">Bloklanıb</Pill>}
                      </div>
                    </td>
                    <td className="mono" data-label="Vaxt">{stamp(a.startsAt)}</td>
                    <td className="num mono" data-label="Yer">
                      {a.filled}/{a.total}
                    </td>
                    <td className="num" data-label="Şikayət">{a.reports > 0 ? <Pill tone="bad">{a.reports}</Pill> : 0}</td>
                    <td data-label="Status">{activityState(a)}</td>
                    <td className="ad-td-actions">
                      <div className="ad-actions">
                        <Link to={`/activity/${a.id}`} className="ad-icon" title="Saytda bax" target="_blank">
                          <ExternalLink size={16} />
                        </Link>
                        {editable && (
                          <Link to={`/admin/activities/${a.id}/edit`} className="ad-icon" title="Redaktə et">
                            <Pencil size={16} />
                          </Link>
                        )}
                        {a.hiddenAt ? (
                          <button className="ad-btn ad-btn-sm" onClick={() => act.unhide({ ...ref, hiddenReason: a.hiddenReason })}>
                            <Eye size={14} /> Göstər
                          </button>
                        ) : (
                          <button className="ad-btn ad-btn-sm" onClick={() => act.hide(ref)}>
                            <EyeOff size={14} /> Gizlət
                          </button>
                        )}
                        <button className="ad-icon ad-icon-danger" onClick={() => act.remove(ref)} title="Elanı sil">
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows && rows.length > 0 && <p className="ad-count">{rows.length} elan</p>}
    </>
  )
}
