import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { CalendarPlus, ExternalLink, MapPin, Plus, Settings, Ticket } from 'lucide-react'
import { api, type Activity } from '../api'
import { useAuth } from '../auth'
import { formatMonthYear } from '../constants'
import { useCategories } from '../categories'
import ActivityCard from '../components/ActivityCard'
import { Avatar, CountUp, EmptyState, Reveal } from '../components/ui'
import { Stamp } from '../components/NoticeBoard'
import { Loader } from '../components/Status'
import { toast } from '../fx'

export default function Profile() {
  const { user, loading, setUser } = useAuth()
  const { list: CATEGORIES } = useCategories()
  const [params, setParams] = useSearchParams()
  const [mine, setMine] = useState<{ organized: Activity[]; joined: Activity[] } | null>(null)
  const tab: 'organized' | 'joined' = params.get('tab') === 'joined' ? 'joined' : 'organized'
  const setTab = (t: 'organized' | 'joined') => setParams(t === 'joined' ? { tab: t } : {}, { replace: true })
  const [name, setName] = useState(user?.name ?? '')
  const [bio, setBio] = useState(user?.bio ?? '')
  const [interests, setInterests] = useState<string[]>(user?.interests ?? [])
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!user) return
    setName(user.name)
    setBio(user.bio)
    setInterests(user.interests)
    api.myActivities().then(setMine).catch((e) => setError(e.message))
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <Loader />
  if (!user) return <Navigate to="/login?next=/me" replace />

  const dirty = name.trim() !== user.name || bio !== user.bio || interests.join() !== user.interests.join()
  const toggle = (k: string) => setInterests((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]))
  const save = async () => {
    try {
      if (name.trim().length < 2) throw new Error('Ad ən azı 2 simvol olmalıdır')
      const u = await api.updateMe({ name: name.trim(), bio, interests })
      setUser(u)
      setSaved(true)
      toast('Profil yeniləndi')
      setTimeout(() => setSaved(false), 2000)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const since = formatMonthYear(user.createdAt)
  const list = mine?.[tab] ?? []

  return (
    <>
      <section className="profile-head">
        <div className="profile-main">
          <Stamp plain text={`GƏNC+ ÜZVÜ · ${new Date(user.createdAt).getFullYear()} · ${user.city.toLocaleUpperCase('az')} ·`} className="profile-stamp">
            <Avatar name={user.name} size="xl" />
          </Stamp>
          <div className="profile-id">
            <h1>{user.name}</h1>
            <span className="muted small row" style={{ gap: 6 }}>
              <MapPin size={14} /> {user.city} · {since} tarixindən üzv
            </span>
            <Link to={`/u/${user.id}`} className="link-btn">
              <ExternalLink size={14} /> Başqaları profilimi necə görür
            </Link>
          </div>
          <div className="profile-stats">
            <div>
              <strong>{mine ? <CountUp value={mine.organized.length} /> : '–'}</strong>
              <span>Təşkil etdiyim</span>
            </div>
            <div>
              <strong>{mine ? <CountUp value={mine.joined.length} /> : '–'}</strong>
              <span>Qoşulduğum</span>
            </div>
          </div>
        </div>
      </section>

      <div className="profile-grid">
        <aside className="card profile-edit">
          <h2>Profil</h2>
          <label className="field">
            <span className="field-label">Ad, soyad</span>
            <input className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Haqqımda</span>
            <textarea
              className="input"
              rows={3}
              maxLength={300}
              placeholder="Nələri sevirsən? Məs: həftəsonları futbol, axşamlar stolüstü oyunlar…"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </label>
          <div className="field">
            <span className="field-label">Maraqlarım</span>
            <div className="chips">
              {CATEGORIES.map((c) => (
                <button key={c.key} className={`chip cat-${c.key} ${interests.includes(c.key) ? 'active' : ''}`} onClick={() => toggle(c.key)}>
                  <i aria-hidden />
                  {c.short}
                </button>
              ))}
            </div>
          </div>
          {error && <div className="alert">{error}</div>}
          <div className="row between">
            <Link to="/settings" className="btn btn-ghost btn-sm">
              <Settings size={15} /> Ayarlar
            </Link>
            <button className="btn btn-primary btn-sm" disabled={!dirty && !saved} onClick={save}>
              {saved ? 'Yadda saxlanıldı' : 'Yadda saxla'}
            </button>
          </div>
        </aside>

        <section>
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'organized'} className={tab === 'organized' ? 'active' : ''} onClick={() => setTab('organized')}>
              Təşkil etdiklərim <span className="tab-count">{mine?.organized.length ?? 0}</span>
            </button>
            <button role="tab" aria-selected={tab === 'joined'} className={tab === 'joined' ? 'active' : ''} onClick={() => setTab('joined')}>
              Qoşulduqlarım <span className="tab-count">{mine?.joined.length ?? 0}</span>
            </button>
          </div>

          {!mine && <div className="skeleton" style={{ height: 210 }} />}

          {mine && list.length === 0 && (
            <EmptyState
              icon={tab === 'organized' ? <CalendarPlus size={24} /> : <Ticket size={24} />}
              title={tab === 'organized' ? 'Hələ elan yaratmamısınız' : 'Hələ heç bir fəaliyyətə qoşulmamısınız'}
              text={tab === 'organized' ? 'İlk elanınızı yaradın, insanlar qoşulsun.' : 'Maraqlı fəaliyyət tapın və bir kliklə qoşulun.'}
            >
              {tab === 'organized' ? (
                <Link to="/new" className="btn btn-primary">
                  <Plus size={16} /> Elan yarat
                </Link>
              ) : (
                <Link to="/" className="btn btn-primary">
                  Fəaliyyətlərə bax
                </Link>
              )}
            </EmptyState>
          )}

          {list.length > 0 && (
            <Reveal className="grid" key={tab}>
              {list.map((a, i) => (
                <ActivityCard key={a.id} a={a} index={i} />
              ))}
            </Reveal>
          )}
        </section>
      </div>
    </>
  )
}
