import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, BadgeCheck } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import { toast } from '../fx'
import { DISTRICTS } from '../constants'
import { useCategories } from '../categories'
import ActivityCard from '../components/ActivityCard'
import { ErrorView, Loader, errorKind } from '../components/Status'
import { useAdmin } from './AdminApp'
import { PageHead } from './shared'

/** Value for <input type="datetime-local"> in the browser's local time. */
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function tomorrowAt(hour: number) {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(hour, 0, 0, 0)
  return d
}

const EMPTY = {
  category: '',
  title: '',
  description: '',
  startsAt: toLocalInput(tomorrowAt(18)),
  district: '',
  place: '',
  groupSize: 1,
  spots: 20,
  costAzn: 0,
  phone: '',
}

/** Official post by the Gənc+ team: create, or edit one of the admin's own. */
export default function ActivityForm() {
  const { user } = useAuth()
  const { changed } = useAdmin()
  const { list: CATEGORIES } = useCategories()
  const navigate = useNavigate()
  const { id } = useParams()
  const editId = id ? Number(id) : null
  const [f, setF] = useState(EMPTY)
  const [loaded, setLoaded] = useState(!editId)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!editId) return
    api
      .activity(editId)
      .then((a) => {
        if (!a.isOwner) throw Object.assign(new Error('Yalnız öz elanlarınızı redaktə edə bilərsiniz'), { status: 403 })
        if (a.status !== 'open' || new Date(a.startsAt).getTime() < Date.now()) {
          throw Object.assign(new Error('Ləğv edilmiş və ya başlamış elanı redaktə etmək olmur'), { status: 400 })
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
      .catch(setLoadError)
  }, [editId])

  if (loadError) {
    const status = (loadError as { status?: number }).status
    return status === 403 || status === 400 ? (
      <div className="ad-card ad-empty">
        {(loadError as Error).message}.{' '}
        <Link to="/admin/activities?status=official" className="ad-link">
          Rəsmi elanlara qayıt
        </Link>
      </div>
    ) : (
      <ErrorView compact kind={errorKind(loadError, 'activity')} />
    )
  }
  if (!loaded || !user) return <Loader label="Elan yüklənir" />

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.category) return setError('Kateqoriya seçin')
    if (f.title.trim().length < 4) return setError('Başlıq ən azı 4 simvol olmalıdır')
    if (!f.district) return setError('Rayon seçin')
    setBusy(true)
    setError('')
    try {
      const body = { ...f, startsAt: new Date(f.startsAt).toISOString() }
      const saved = editId ? await api.updateActivity(editId, body) : await api.createActivity(body)
      toast(editId ? 'Elan yeniləndi' : 'Rəsmi elan saytda yerləşdirildi')
      changed()
      navigate(`/admin/activities?status=official&new=${saved.id}`)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const startsAtIso = (() => {
    const d = new Date(f.startsAt)
    return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
  })()

  return (
    <>
      <Link to="/admin/activities?status=official" className="ad-back">
        <ArrowLeft size={15} /> Elanlar
      </Link>
      <PageHead
        title={editId ? 'Elanı redaktə et' : 'Yeni rəsmi elan'}
        sub={
          editId
            ? 'Dəyişikliklər saytda dərhal görünəcək.'
            : 'Elan saytda “Gənc+ komandası” nişanı ilə, adi elanlar kimi lentdə görünəcək.'
        }
      />

      <div className="ad-compose">
        <form className="ad-card ad-form" onSubmit={submit} noValidate>
          <fieldset>
            <legend>Kateqoriya</legend>
            <div className="ad-catpick" role="radiogroup" aria-label="Kateqoriya">
              {CATEGORIES.map((c) => (
                <button
                  type="button"
                  key={c.key}
                  role="radio"
                  aria-checked={f.category === c.key}
                  className={`cat-${c.key} ${f.category === c.key ? 'on' : ''}`}
                  onClick={() => set('category', c.key)}
                >
                  <i />
                  <span>
                    <strong>{c.label}</strong>
                    <small>{c.hint}</small>
                  </span>
                </button>
              ))}
            </div>
          </fieldset>

          <label className="ad-input">
            <span>Başlıq</span>
            <input maxLength={80} value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Məs: Gənclər üçün açıq şahmat turniri" />
          </label>
          <label className="ad-input">
            <span>
              Ətraflı məlumat <em>{f.description.length}/1000</em>
            </span>
            <textarea rows={5} maxLength={1000} value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="Proqram, qeydiyyat qaydası, nə gətirmək lazımdır…" />
          </label>

          <div className="ad-form-row">
            <label className="ad-input">
              <span>Tarix və saat</span>
              <input type="datetime-local" value={f.startsAt} min={toLocalInput(new Date())} onChange={(e) => set('startsAt', e.target.value)} />
            </label>
            <label className="ad-input">
              <span>Rayon</span>
              <select value={f.district} onChange={(e) => set('district', e.target.value)}>
                <option value="">Seçin…</option>
                {DISTRICTS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="ad-form-row">
            <label className="ad-input">
              <span>Məkan</span>
              <input maxLength={120} value={f.place} onChange={(e) => set('place', e.target.value)} placeholder="Məs: Gənclər mərkəzi, 2-ci mərtəbə" />
            </label>
            <label className="ad-input">
              <span>Əlaqə nömrəsi (istəyə görə)</span>
              <input type="tel" inputMode="tel" maxLength={30} value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="012 404 55 66" />
            </label>
          </div>

          <div className="ad-form-row ad-form-row-3">
            <label className="ad-input">
              <span>Təşkilatçılar</span>
              <input type="number" min={1} max={500} value={f.groupSize} onChange={(e) => set('groupSize', Number(e.target.value))} />
            </label>
            <label className="ad-input">
              <span>Yer sayı</span>
              <input type="number" min={1} max={500} value={f.spots} onChange={(e) => set('spots', Number(e.target.value))} />
            </label>
            <label className="ad-input">
              <span>Qiymət, AZN</span>
              <input type="number" min={0} max={1000} value={f.costAzn} onChange={(e) => set('costAzn', Number(e.target.value))} />
            </label>
          </div>
          <p className="ad-form-hint">Rəsmi elanlarda 500 nəfərə qədər yer açmaq olar. İstifadəçilər üçün hədd 50 nəfərdir. Qiymət 0 olsa, elan “Pulsuz” görünür.</p>

          {error && (
            <div className="ad-error" role="alert">
              {error}
            </div>
          )}
          <div className="ad-form-foot">
            <Link to="/admin/activities?status=official" className="ad-btn">
              İmtina
            </Link>
            <button className="ad-btn ad-btn-primary" disabled={busy}>
              {busy ? 'Yadda saxlanılır…' : editId ? 'Dəyişiklikləri saxla' : 'Elanı yerləşdir'}
            </button>
          </div>
        </form>

        <aside className="ad-compose-preview">
          <span className="ad-kicker">Saytda belə görünəcək</span>
          <ActivityCard
            key={f.category || 'other'}
            preview
            a={{
              category: f.category || 'other',
              title: f.title || 'Elanın başlığı',
              startsAt: startsAtIso,
              district: f.district,
              costAzn: f.costAzn || 0,
              filled: f.groupSize || 1,
              total: (f.groupSize || 1) + (f.spots || 1),
              spots: f.spots || 1,
              joined: 0,
              isFull: false,
              owner: { id: user.id, name: user.name, official: true },
            }}
          />
          <p className="ad-form-hint">
            <BadgeCheck size={14} /> Rəsmi nişan elanın kartında və səhifəsində görünür.
          </p>
        </aside>
      </div>
    </>
  )
}
