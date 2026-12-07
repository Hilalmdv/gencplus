import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Clock, Mail, MapPin, Send } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import { Stamp } from '../components/NoticeBoard'

// Keep in sync with CONTACT_TOPICS in server/src/routes/site.ts
const TOPICS = ['Ümumi sual', 'Texniki problem', 'Təklif və rəy', 'Əməkdaşlıq', 'Şikayət'] as const

export default function Contact() {
  const { user } = useAuth()
  const [address, setAddress] = useState('')
  const [f, setF] = useState({ name: user?.name ?? '', email: user?.email ?? '', topic: '' as string, message: '', website: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')

  useEffect(() => {
    api
      .stats()
      .then((s) => setAddress(s.contactEmail))
      .catch(() => {})
  }, [])

  // Fill in name and email once the session is known.
  useEffect(() => {
    if (user) setF((s) => ({ ...s, name: s.name || user.name, email: s.email || user.email }))
  }, [user])

  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (f.name.trim().length < 2) return setError('Adınızı yazın')
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError('Email düzgün deyil')
    if (!f.topic) return setError('Mövzunu seçin')
    if (f.message.trim().length < 10) return setError('Mesaj ən azı 10 simvol olmalıdır')
    setBusy(true)
    setError('')
    try {
      await api.contact({ ...f, name: f.name.trim(), email: f.email.trim(), message: f.message.trim() })
      setSentTo(f.email.trim())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="contact">
      <section className="contact-info">
        <span className="kicker">Əlaqə</span>
        <h1>
          <span className="line">
            <span>Bizə yazın.</span>
          </span>
        </h1>
        <p className="about-lead">
          Sual, təklif, əməkdaşlıq və ya texniki problem: formu doldurun, komandamız cavabı emailinizə yazacaq.
        </p>

        <ul className="contact-list">
          {address && (
            <li>
              <Mail size={18} />
              <div>
                <span>Email</span>
                <a href={`mailto:${address}`}>{address}</a>
              </div>
            </li>
          )}
          <li>
            <Clock size={18} />
            <div>
              <span>Cavab müddəti</span>
              <strong>Adətən 1-2 iş günü</strong>
            </div>
          </li>
          <li>
            <MapPin size={18} />
            <div>
              <span>Şəhər</span>
              <strong>Bakı, Azərbaycan</strong>
            </div>
          </li>
        </ul>

        <div className="contact-help">
          <strong>Sürətli cavab lazımdır?</strong>
          <p className="muted">Ən çox verilən suallar və hesabla bağlı addımlar Kömək səhifəsindədir.</p>
          <Link to="/komek" className="about-link">
            Kömək səhifəsi <ArrowRight size={14} />
          </Link>
        </div>
      </section>

      <section className="contact-card card pinned">
        {sentTo ? (
          <div className="contact-done">
            <Stamp text="GÖNDƏRİLDİ · GƏNC+ · GÖNDƏRİLDİ ·" className="contact-stamp">
              <Send size={26} />
            </Stamp>
            <h2>Təşəkkür edirik!</h2>
            <p className="muted">
              Müraciətiniz komandamıza çatdı. Cavabı <b>{sentTo}</b> ünvanına yazacağıq.
            </p>
            <button
              className="btn"
              onClick={() => {
                setSentTo('')
                setF((s) => ({ ...s, topic: '', message: '' }))
              }}
            >
              Yeni mesaj yaz
            </button>
          </div>
        ) : (
          <form className="stack" onSubmit={submit} noValidate>
            <h2>Mesaj göndərin</h2>
            <div className="grid-2">
              <label className="field">
                <span className="field-label">Adınız</span>
                <input className="input" maxLength={60} autoComplete="name" value={f.name} onChange={(e) => set('name', e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Email</span>
                <input className="input" type="email" maxLength={120} autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
              </label>
            </div>

            <div className="field">
              <span className="field-label">Mövzu</span>
              <div className="chips" role="radiogroup" aria-label="Mövzu">
                {TOPICS.map((t) => (
                  <button type="button" key={t} role="radio" aria-checked={f.topic === t} className={`chip ${f.topic === t ? 'active' : ''}`} onClick={() => set('topic', t)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <label className="field">
              <span className="field-label">Mesaj</span>
              <textarea
                className="input"
                rows={6}
                maxLength={2000}
                value={f.message}
                onChange={(e) => set('message', e.target.value)}
                placeholder="Nə barədə yazırsınız? Problem varsa, hansı səhifədə və nə vaxt baş verdiyini qeyd edin."
              />
              <span className="field-hint">{f.message.length}/2000</span>
            </label>

            {/* Left empty by people; filled by spam bots. */}
            <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden value={f.website} onChange={(e) => set('website', e.target.value)} />

            {error && <div className="alert">{error}</div>}
            <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
              {busy ? 'Göndərilir…' : (
                <>
                  <Send size={17} /> Göndər
                </>
              )}
            </button>
            <p className="field-hint">
              Göndərməklə <Link to="/mexfilik">məxfilik siyasəti</Link> ilə razılaşırsınız. Məlumatlarınız yalnız cavab vermək üçün
              istifadə olunur.
            </p>
          </form>
        )}
      </section>
    </div>
  )
}
