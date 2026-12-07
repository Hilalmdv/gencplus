import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CalendarX, MapPin } from 'lucide-react'
import { api, type PublicUser } from '../api'
import { useAuth } from '../auth'
import { formatMonthYear } from '../constants'
import { useCategories } from '../categories'
import ActivityCard from '../components/ActivityCard'
import { Stamp } from '../components/NoticeBoard'
import { Avatar, CountUp, EmptyState, OfficialBadge, Reveal } from '../components/ui'
import { ErrorView, Loader, errorKind } from '../components/Status'

/** Public profile of a member, as other people see it. */
export default function UserPage() {
  const { id } = useParams()
  const { user: me } = useAuth()
  const { list: CATEGORIES } = useCategories()
  const [u, setU] = useState<PublicUser | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    setU(null)
    setError(null)
    api
      .user(Number(id))
      .then(setU)
      .catch(setError)
  }, [id, me?.id, attempt])

  if (error) {
    const kind = errorKind(error, 'user')
    return <ErrorView kind={kind} onRetry={kind === 'user' ? undefined : () => setAttempt((n) => n + 1)} />
  }
  if (!u) return <Loader label="Profil yüklənir" />

  const isMe = me?.id === u.id
  const interests = CATEGORIES.filter((c) => u.interests.includes(c.key))

  return (
    <>
      <section className="profile-head">
        <div className="profile-main">
          <Stamp plain text={`GƏNC+ ÜZVÜ · ${new Date(u.createdAt).getFullYear()} · ${u.city.toLocaleUpperCase('az')} ·`} className="profile-stamp">
            <Avatar name={u.name} size="xl" />
          </Stamp>
          <div className="profile-id">
            <h1>{u.name}</h1>
            {u.official && <OfficialBadge />}
            <span className="muted small row" style={{ gap: 6 }}>
              <MapPin size={14} /> {u.city} · {formatMonthYear(u.createdAt)} tarixindən üzv
            </span>
            {isMe && (
              <Link to="/me" className="link-btn">
                Profilini redaktə et
              </Link>
            )}
          </div>
          <div className="profile-stats">
            <div>
              <strong>
                <CountUp value={u.organizedCount} />
              </strong>
              <span>Təşkil edib</span>
            </div>
            <div>
              <strong>
                <CountUp value={u.joinedCount} />
              </strong>
              <span>Qoşulub</span>
            </div>
          </div>
        </div>
      </section>

      <div className="profile-grid">
        <aside className="card profile-edit">
          <h2>Haqqında</h2>
          <p className={u.bio ? '' : 'muted'}>{u.bio || 'Hələ özü haqqında heç nə yazmayıb.'}</p>
          {interests.length > 0 && (
            <div className="field">
              <span className="field-label">Maraqları</span>
              <div className="chips">
                {interests.map((c) => (
                  <span key={c.key} className={`chip active cat-${c.key}`}>
                    <i aria-hidden />
                    {c.short}
                  </span>
                ))}
              </div>
            </div>
          )}
        </aside>

        <section>
          <div className="tabs">
            <span className="tab-static">
              Yaxınlaşan elanları <span className="tab-count">{u.upcoming.length}</span>
            </span>
          </div>
          {u.upcoming.length === 0 ? (
            <EmptyState icon={<CalendarX size={22} />} title="Hazırda açıq elanı yoxdur" text="Yeni elan yerləşdirəndə burada görünəcək." />
          ) : (
            <Reveal className="grid">
              {u.upcoming.map((a, i) => (
                <ActivityCard key={a.id} a={a} index={i} />
              ))}
            </Reveal>
          )}
        </section>
      </div>
    </>
  )
}
