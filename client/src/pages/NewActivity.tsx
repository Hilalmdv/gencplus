import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check } from 'lucide-react'
import { api } from '../api'
import { toast } from '../fx'
import { useAuth } from '../auth'
import { DISTRICTS } from '../constants'
import { CategoryIcon, useCategories } from '../categories'
import ActivityCard from '../components/ActivityCard'
import { Loader } from '../components/Status'
import { Stamp } from '../components/NoticeBoard'

/** Value for <input type="datetime-local"> in the browser's local time. */
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function inHours(h: number) {
  const d = new Date(Date.now() + h * 3600_000)
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0)
  return d
}

function dayAt(daysAhead: number, hour: number) {
  const d = new Date()
  d.setDate(d.getDate() + daysAhead)
  d.setHours(hour, 0, 0, 0)
  return d
}

function nextSaturday(hour: number) {
  const d = new Date()
  const diff = (6 - d.getDay() + 7) % 7 || 7
  return dayAt(diff, hour)
}

const TEMPLATES: { label: string; category: string; title: string; groupSize: number; spots: number }[] = [
  { label: 'Domino, 1 nəfər çatmır', category: 'board', title: 'Domino üçün 4-cü oyunçu axtarırıq', groupSize: 3, spots: 1 },
  { label: 'Futbol 5x5', category: 'sport', title: 'Futbol 5x5, oyunçu axtarırıq', groupSize: 6, spots: 4 },
  { label: 'Mafia gecəsi', category: 'board', title: 'Mafia gecəsi', groupSize: 3, spots: 7 },
  { label: 'Brain Ring komandası', category: 'intellect', title: 'Brain Ring komandasına oyunçu lazımdır', groupSize: 4, spots: 2 },
  { label: 'Həftəsonu səfər', category: 'travel', title: 'Həftəsonu səfəri', groupSize: 2, spots: 4 },
]

export default function NewActivity() {
  const { user, loading } = useAuth()
  const { list: CATEGORIES } = useCategories()
  // Quick-start templates only for categories that still exist.
  const templates = TEMPLATES.filter((t) => CATEGORIES.some((c) => c.key === t.category))
  const navigate = useNavigate()
  const { id } = useParams()
  const editId = id ? Number(id) : null
  const [loaded, setLoaded] = useState(!editId)
  const [f, setF] = useState({
    category: '',
    title: '',
    description: '',
    startsAt: toLocalInput(inHours(2)),
    district: '',
    place: '',
    groupSize: 1,
    spots: 1,
    costAzn: 0,
    phone: '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Edit mode: load the activity into the form (owners only).
  useEffect(() => {
    if (!editId || !user) return
    api
      .activity(editId)
      .then((a) => {
        if (!a.isOwner || a.status !== 'open') {
          toast('Bu elanı redaktə edə bilməzsiniz', 'error')
          navigate(`/activity/${editId}`, { replace: true })
          return
        }
        setF({
          category: a.category,
          title: a.title,
          description: a.description,
          startsAt: toLocalInput(new Date(a.startsAt)),
          district: a.district,
          place: a.place,
          groupSize: a.groupSize,
          spots: a.spots,
          costAzn: a.costAzn,
          phone: a.phone,
        })
        setLoaded(true)
      })
      .catch((e) => {
        toast(e.message, 'error')
        navigate('/', { replace: true })
      })
  }, [editId, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <Loader />
  if (!user) return <Navigate to={`/login?next=${editId ? `/activity/${editId}/edit` : '/new'}`} replace />
  if (!loaded) return <Loader label="Elan yüklənir" />

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.category) return setError('Kateqoriya seçin')
    if (!f.district) return setError('Rayon seçin')
    if (!f.phone.trim()) return setError('Əlaqə nömrəsini yazın')
    setBusy(true)
    setError('')
    try {
      const body = { ...f, startsAt: new Date(f.startsAt).toISOString() }
      const saved = editId ? await api.updateActivity(editId, body) : await api.createActivity(body)
      toast(editId ? 'Dəyişikliklər yadda saxlanıldı' : 'Elan yerləşdirildi!')
      navigate(`/activity/${saved.id}`)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const done = [Boolean(f.category && f.title.trim().length >= 4), Boolean(f.startsAt && f.district && f.phone.trim()), f.groupSize >= 1 && f.spots >= 1]
  const progress = done.filter(Boolean).length

  const startsAtIso = (() => {
    const d = new Date(f.startsAt)
    return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
  })()

  return (
    <>
      <Link to={editId ? `/activity/${editId}` : '/'} className="back">
        <ArrowLeft size={16} /> {editId ? 'Elana qayıt' : 'Bütün fəaliyyətlər'}
      </Link>
      <div className="page-head">
        <span className="kicker">{editId ? 'Redaktə' : 'Elan yarat'}</span>
        <h1>{editId ? 'Elanı yenilə' : 'Kimə ehtiyacın var?'}</h1>
        <p className="muted">
          {editId ? 'Dəyişikliklər qoşulanlara elan səhifəsində dərhal görünəcək.' : 'Bir dəqiqəyə elan yarat, uyğun insanlar qoşulsun.'}
        </p>
      </div>

      <div className="create">
        <div>
          {!editId && <div className="templates">
            {templates.map((t) => (
              <button
                type="button"
                key={t.label}
                className={`template cat-${t.category}`}
                onClick={() => setF((s) => ({ ...s, category: t.category, title: t.title, groupSize: t.groupSize, spots: t.spots }))}
              >
                <i aria-hidden />
                {t.label}
              </button>
            ))}
          </div>}

          <form className="card form-card" onSubmit={submit}>
            <section className="form-section">
              <div className="form-section-head">
                <span className={`step ${done[0] ? 'done' : ''}`}>{done[0] ? <Check size={14} strokeWidth={2.5} /> : '01'}</span>
                <h2>Nə edəcəksiniz?</h2>
              </div>
              <div className="cat-grid" role="radiogroup" aria-label="Kateqoriya">
                {CATEGORIES.map((c) => (
                  <button
                    type="button"
                    key={c.key}
                    role="radio"
                    aria-checked={f.category === c.key}
                    className={`cat-option cat-${c.key} ${f.category === c.key ? 'active' : ''}`}
                    onClick={() => set('category', c.key)}
                  >
                    <span className="cat-option-icon"><CategoryIcon icon={c.icon} size={20} /></span>
                    <span className="cat-option-text">
                      <strong>{c.label}</strong>
                      <span>{c.hint}</span>
                    </span>
                  </button>
                ))}
              </div>
              <label className="field">
                <span className="field-label">Başlıq</span>
                <input
                  className="input"
                  required
                  minLength={4}
                  maxLength={80}
                  placeholder="Məs: Domino üçün 4-cü oyunçu axtarırıq"
                  value={f.title}
                  onChange={(e) => set('title', e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Ətraflı məlumat</span>
                <textarea
                  className="input"
                  rows={4}
                  maxLength={1000}
                  placeholder="Səviyyə, nə gətirmək lazımdır, qaydalar…"
                  value={f.description}
                  onChange={(e) => set('description', e.target.value)}
                />
                <span className="field-hint">İstəyə görə. Ətraflı yazılmış elanlara daha çox insan qoşulur.</span>
              </label>
            </section>

            <section className="form-section">
              <div className="form-section-head">
                <span className={`step ${done[1] ? 'done' : ''}`}>{done[1] ? <Check size={14} strokeWidth={2.5} /> : '02'}</span>
                <h2>Vaxt, məkan və əlaqə</h2>
              </div>
              <div className="grid-2">
                <label className="field">
                  <span className="field-label">Tarix və saat</span>
                  <input
                    className="input"
                    type="datetime-local"
                    required
                    value={f.startsAt}
                    min={toLocalInput(new Date())}
                    onChange={(e) => set('startsAt', e.target.value)}
                  />
                  <span className="quick">
                    <button type="button" onClick={() => set('startsAt', toLocalInput(inHours(2)))}>
                      2 saatdan sonra
                    </button>
                    <button type="button" onClick={() => set('startsAt', toLocalInput(dayAt(1, 19)))}>
                      Sabah 19:00
                    </button>
                    <button type="button" onClick={() => set('startsAt', toLocalInput(nextSaturday(11)))}>
                      Şənbə 11:00
                    </button>
                  </span>
                </label>
                <label className="field">
                  <span className="field-label">Rayon</span>
                  <select className="input" required value={f.district} onChange={(e) => set('district', e.target.value)}>
                    <option value="">Seçin…</option>
                    {DISTRICTS.map((d) => (
                      <option key={d}>{d}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid-2">
                <label className="field">
                  <span className="field-label">Məkan</span>
                  <input
                    className="input"
                    maxLength={120}
                    placeholder="Məs: 28 May metrosu, kafe, park…"
                    value={f.place}
                    onChange={(e) => set('place', e.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Əlaqə nömrəsi</span>
                  <input
                    className="input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    maxLength={30}
                    placeholder="050 123 45 67"
                    value={f.phone}
                    onChange={(e) => set('phone', e.target.value)}
                  />
                  <span className="field-hint">Nömrəni yalnız sayta daxil olmuş istifadəçilər görür.</span>
                </label>
              </div>
            </section>

            <section className="form-section">
              <div className="form-section-head">
                <span className={`step ${done[2] ? 'done' : ''}`}>{done[2] ? <Check size={14} strokeWidth={2.5} /> : '03'}</span>
                <h2>İştirakçılar və xərc</h2>
              </div>
              <div className="grid-3">
                <label className="field">
                  <span className="field-label">Artıq neçə nəfərsiniz?</span>
                  <input className="input" type="number" min={1} max={50} value={f.groupSize} onChange={(e) => set('groupSize', Number(e.target.value))} />
                </label>
                <label className="field">
                  <span className="field-label">Neçə nəfər lazımdır?</span>
                  <input className="input" type="number" min={1} max={50} value={f.spots} onChange={(e) => set('spots', Number(e.target.value))} />
                </label>
                <label className="field">
                  <span className="field-label">Adambaşı xərc (AZN)</span>
                  <input className="input" type="number" min={0} max={1000} value={f.costAzn} onChange={(e) => set('costAzn', Number(e.target.value))} />
                </label>
              </div>
            </section>

            <div className="form-actions">
              <div className="progress" aria-label={`${progress}/3 addım tamamlandı`}>
                <span style={{ width: `${(progress / 3) * 100}%` }} />
              </div>
              {error && <div className="alert">{error}</div>}
              <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
                {busy ? 'Yadda saxlanılır…' : editId ? 'Dəyişiklikləri yadda saxla' : 'Elanı yerləşdir'}
              </button>
            </div>
          </form>
        </div>

        <aside className="preview-col">
          <span className="preview-label">Önizləmə</span>
          <div className="preview-pin">
          <Stamp text={editId ? 'REDAKTƏ · GƏNC+ · REDAKTƏ ·' : 'TƏZƏ ELAN · GƏNC+ · TƏZƏ ELAN ·'} className="preview-stamp">
            <strong>+</strong>
          </Stamp>
          <ActivityCard
            key={f.category || 'other'}
            preview
            a={{
              category: f.category || 'other',
              title: f.title,
              startsAt: startsAtIso,
              district: f.district,
              costAzn: f.costAzn || 0,
              filled: f.groupSize || 1,
              total: (f.groupSize || 1) + (f.spots || 1),
              spots: f.spots || 1,
              joined: 0,
              isFull: false,
              owner: { id: user.id, name: user.name },
            }}
          />
          </div>
          <div className="card tips pinned">
            <strong>Yaxşı elan üçün</strong>
            <ul>
              <li>
                <Check size={15} /> Başlıqda nə lazım olduğunu dəqiq yazın
              </li>
              <li>
                <Check size={15} /> Tanınan, ictimai məkan seçin
              </li>
              <li>
                <Check size={15} /> Xərc varsa, əvvəlcədən qeyd edin
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </>
  )
}
