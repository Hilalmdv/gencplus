import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Ban, ExternalLink, LockOpen, Trash2 } from 'lucide-react'
import { adminApi, type AdminUser } from '../api'
import { Avatar } from '../components/ui'
import { ErrorView, Loader, errorKind } from '../components/Status'
import { useAdmin } from './AdminApp'
import { BLOCK_REASONS, PageHead, Pill, SearchBox, Tabs, done, stamp } from './shared'

type Status = 'all' | 'active' | 'blocked' | 'admin'

export default function UsersPage() {
  const { ask, version, changed } = useAdmin()
  const [params, setParams] = useSearchParams()
  const status = (params.get('status') as Status) || 'all'
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<AdminUser[] | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    setError(null)
    adminApi.users({ q, status }).then(setRows).catch(setError)
  }, [q, status, version])

  const block = (u: AdminUser) =>
    ask({
      title: 'Hesabı blokla',
      target: `${u.name} · ${u.email}`,
      mailTo: u.email,
      confirm: 'Blokla',
      danger: true,
      reason: 'required',
      presets: BLOCK_REASONS,
      note: 'Bloklanmış istifadəçi daxil ola bilmir, elanları saytda görünmür. Blok istənilən vaxt götürülə bilər.',
      run: async (reason) => {
        const r = await adminApi.blockUser(u.id, reason)
        done('Hesab bloklandı', r.mail)
        changed()
      },
    })

  const unblock = (u: AdminUser) =>
    ask({
      title: 'Bloku götür',
      target: `${u.name} · ${u.email}`,
      mailTo: u.email,
      confirm: 'Bloku götür',
      reason: 'none',
      note: 'İstifadəçi yenidən daxil ola biləcək və hesabının aktiv olduğu barədə məktub alacaq.',
      run: async () => {
        const r = await adminApi.unblockUser(u.id)
        done('Blok götürüldü', r.mail)
        changed()
      },
    })

  const remove = (u: AdminUser) =>
    ask({
      title: 'Hesabı birdəfəlik sil',
      target: `${u.name} · ${u.email}`,
      mailTo: u.email,
      confirm: 'Hesabı sil',
      danger: true,
      reason: 'required',
      presets: BLOCK_REASONS,
      note: `Hesab, ${u.activities} elan və ${u.joined} iştirak qeydi silinəcək. Bunu geri qaytarmaq olmur.`,
      run: async (reason) => {
        const r = await adminApi.deleteUser(u.id, reason)
        done('Hesab silindi', r.mail)
        changed()
      },
    })

  return (
    <>
      <PageHead title="İstifadəçilər" sub="Qeydiyyatdan keçmiş bütün hesablar">
        <SearchBox placeholder="Ad və ya email…" onChange={setQ} />
      </PageHead>

      <Tabs<Status>
        value={status}
        onChange={(s) => setParams(s === 'all' ? {} : { status: s }, { replace: true })}
        items={[
          { key: 'all', label: 'Hamısı' },
          { key: 'active', label: 'Aktiv' },
          { key: 'blocked', label: 'Bloklanmış' },
          { key: 'admin', label: 'Adminlər' },
        ]}
      />

      {error ? (
        <ErrorView compact kind={errorKind(error)} onRetry={changed} />
      ) : !rows ? (
        <Loader />
      ) : rows.length === 0 ? (
        <p className="ad-empty ad-card">Bu filtrə uyğun istifadəçi yoxdur.</p>
      ) : (
        <div className="ad-table-wrap">
          <table className="ad-table ad-table-cards">
            <thead>
              <tr>
                <th>İstifadəçi</th>
                <th>Qeydiyyat</th>
                <th className="num">Elan</th>
                <th className="num">İştirak</th>
                <th className="num">Şikayət</th>
                <th>Status</th>
                <th aria-label="Əməliyyatlar" />
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className={u.blockedAt ? 'is-off' : ''}>
                  <td>
                    <div className="ad-who">
                      <Avatar name={u.name} size="sm" />
                      <div>
                        <strong>{u.name}</strong>
                        <span>{u.email}</span>
                      </div>
                    </div>
                  </td>
                  <td className="mono" data-label="Qeydiyyat">{stamp(u.createdAt, false)}</td>
                  <td className="num" data-label="Elan">{u.activities}</td>
                  <td className="num" data-label="İştirak">{u.joined}</td>
                  <td className="num" data-label="Şikayət">{u.reports > 0 ? <Pill tone="bad">{u.reports}</Pill> : 0}</td>
                  <td data-label="Status">
                    {u.role === 'admin' ? (
                      <Pill tone="ink">Admin</Pill>
                    ) : u.blockedAt ? (
                      <span title={u.blockReason}>
                        <Pill tone="bad">Bloklanıb</Pill>
                      </span>
                    ) : (
                      <Pill tone="ok">Aktiv</Pill>
                    )}
                    {u.blockedAt && <div className="ad-sub">{u.blockReason}</div>}
                  </td>
                  <td className="ad-td-actions">
                    <div className="ad-actions">
                      <Link to={`/u/${u.id}`} className="ad-icon" title="Profilə bax" target="_blank">
                        <ExternalLink size={16} />
                      </Link>
                      {u.role !== 'admin' && (
                        <>
                          {u.blockedAt ? (
                            <button className="ad-btn ad-btn-sm" onClick={() => unblock(u)}>
                              <LockOpen size={14} /> Bloku götür
                            </button>
                          ) : (
                            <button className="ad-btn ad-btn-sm" onClick={() => block(u)}>
                              <Ban size={14} /> Blokla
                            </button>
                          )}
                          <button className="ad-icon ad-icon-danger" onClick={() => remove(u)} title="Hesabı sil">
                            <Trash2 size={16} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows && rows.length > 0 && <p className="ad-count">{rows.length} istifadəçi</p>}
    </>
  )
}
