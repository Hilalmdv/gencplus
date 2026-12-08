import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, TriangleAlert } from 'lucide-react'
import { adminApi, type AdminStats } from '../api'
import { CountUp } from '../components/ui'
import { ErrorView, Loader, errorKind } from '../components/Status'
import { useAdmin } from './AdminApp'
import { PageHead, stamp } from './shared'
import { ACTIONS } from './LogPages'

const REASON_LABEL: Record<string, string> = {
  spam: 'Reklam və ya spam',
  fake: 'Saxta elan',
  unsafe: 'Təhlükəli görünür',
  offensive: 'Təhqiramiz məzmun',
  other: 'Digər',
}
// eslint-disable-next-line react-refresh/only-export-components
export const reasonLabel = (k: string) => REASON_LABEL[k] ?? k

export default function Overview() {
  const { version } = useAdmin()
  const [s, setS] = useState<AdminStats | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    adminApi.stats().then(setS).catch(setError)
  }, [version])

  if (error) return <ErrorView compact kind={errorKind(error)} onRetry={() => location.reload()} />
  if (!s) return <Loader label="Məlumat yüklənir" />

  const tiles = [
    { label: 'İstifadəçi', value: s.users, sub: `+${s.users_week} bu həftə`, to: '/admin/users' },
    { label: 'Bloklanmış', value: s.users_blocked, sub: 'hesab', to: '/admin/users?status=blocked', tone: s.users_blocked ? 'bad' : '' },
    { label: 'Aktiv elan', value: s.activities_live, sub: `${s.activities} cəmi`, to: '/admin/activities' },
    { label: 'Gizli elan', value: s.activities_hidden, sub: 'moderasiyada', to: '/admin/activities?status=hidden', tone: s.activities_hidden ? 'warn' : '' },
    { label: 'Açıq şikayət', value: s.reports_open, sub: 'baxılmayıb', to: '/admin/reports', tone: s.reports_open ? 'bad' : '' },
    { label: 'Yeni müraciət', value: s.messages_new, sub: 'cavab gözləyir', to: '/admin/messages', tone: s.messages_new ? 'warn' : '' },
    { label: 'Kateqoriya', value: s.categories, sub: 'saytda', to: '/admin/categories' },
    { label: 'Məktub', value: s.emails_sent, sub: s.emails_unsent ? `${s.emails_unsent} göndərilməyib` : 'göndərilib', to: '/admin/emails', tone: s.emails_unsent ? 'warn' : '' },
  ]

  return (
    <>
      <PageHead title="İcmal" sub={`Vəziyyət ${stamp(new Date().toISOString())} üzrə`} />

      {!s.mailConfigured && (
        <div className="ad-banner">
          <TriangleAlert size={18} />
          <div>
            <strong>SMTP qurulmayıb.</strong> Bloklama və silmə məktubları istifadəçilərə getmir, yalnız “Məktublar” bölməsinə yazılır.
            Serverdə <code>MAIL_RELAY_URL</code> və <code>MAIL_RELAY_SECRET</code> (Apps Script, Render üçün) və ya <code>SMTP_HOST</code>,{' '}
            <code>SMTP_USER</code>, <code>SMTP_PASS</code> doldurulmalıdır.
          </div>
        </div>
      )}

      <div className="ad-tiles">
        {tiles.map((t) => (
          <Link key={t.label} to={t.to} className={`ad-tile ${t.tone ? `ad-tile-${t.tone}` : ''}`}>
            <span>{t.label}</span>
            <strong>
              <CountUp value={t.value} duration={700} />
            </strong>
            <small>{t.sub}</small>
          </Link>
        ))}
      </div>

      <div className="ad-cols">
        <section className="ad-card">
          <div className="ad-card-head">
            <h2>Son şikayətlər</h2>
            <Link to="/admin/reports">
              Hamısı <ArrowRight size={14} />
            </Link>
          </div>
          {s.reports.length === 0 ? (
            <p className="ad-empty">Baxılmamış şikayət yoxdur.</p>
          ) : (
            <ul className="ad-list">
              {s.reports.map((r) => (
                <li key={r.id}>
                  <div>
                    <strong>{r.title}</strong>
                    <span>{reasonLabel(r.reason)}</span>
                  </div>
                  <time>{stamp(r.created_at)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ad-card">
          <div className="ad-card-head">
            <h2>Son əməliyyatlar</h2>
            <Link to="/admin/log">
              Jurnal <ArrowRight size={14} />
            </Link>
          </div>
          {s.log.length === 0 ? (
            <p className="ad-empty">Hələ heç bir moderasiya əməliyyatı olmayıb.</p>
          ) : (
            <ul className="ad-list">
              {s.log.map((l) => (
                <li key={l.id}>
                  <div>
                    <strong>
                      <i className={`ad-dot ad-dot-${ACTIONS[l.action]?.tone ?? 'mute'}`} /> {ACTIONS[l.action]?.label ?? l.action}: {l.target_label}
                    </strong>
                    <span>
                      {l.admin_name}
                      {l.reason && ` · ${l.reason}`}
                    </span>
                  </div>
                  <time>{stamp(l.created_at)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
