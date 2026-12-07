import { useState, type FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../auth'
import { Logo } from '../components/ui'
import { Stamp } from '../components/NoticeBoard'


export default function Login() {
  const { user, login, register } = useAuth()
  const [params] = useSearchParams()
  // Only a path inside this site: "//host" and "/\host" would leave it.
  const wanted = params.get('next') ?? ''
  const next = /^\/(?![/\\])/.test(wanted) ? wanted : '/'
  const [mode, setMode] = useState<'login' | 'register'>(params.get('mode') === 'register' ? 'register' : 'login')
  const [show, setShow] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={next} replace />

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    run(() => (mode === 'login' ? login(email, password) : register(name, email, password)))
  }

  return (
    <div className="auth">
      <div className="auth-brand">
        <Logo />
        <Stamp text="BOŞ VAXTINI DOLDUR · GƏNC+ ·" className="auth-stamp">
          <strong>+</strong>
        </Stamp>
        <h2>Dördüncü oyunçu çatmır? Burada tapılır.</h2>
        <ol className="auth-steps">
          <li className="pinned">
            <strong>Elan yerləşdir</strong>
            Nə edəcəyinizi, harada və neçə nəfər lazım olduğunu yazın.
          </li>
          <li className="pinned">
            <strong>İnsanlar qoşulur</strong>
            Eyni maraqlı gənclər bir kliklə qrupa qoşulur.
          </li>
          <li className="pinned">
            <strong>Görüşürsünüz</strong>
            Real həyatda, ictimai məkanda. Pulsuz.
          </li>
        </ol>
      </div>

      <div className="auth-form">
        <div>
          <h1>{mode === 'login' ? 'Xoş gəlmisiniz' : 'Hesab yaradın'}</h1>
          <p className="muted" style={{ marginTop: 6 }}>
            {mode === 'login' ? 'Davam etmək üçün hesabınıza daxil olun.' : 'Qeydiyyat bir dəqiqədən az çəkir.'}
          </p>
        </div>

        <div className="segmented">
          <button className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')} type="button">
            Daxil ol
          </button>
          <button className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')} type="button">
            Qeydiyyat
          </button>
        </div>

        <form onSubmit={submit} className="stack">
          {mode === 'register' && (
            <label className="field">
              <span className="field-label">Ad, soyad</span>
              <input className="input" required minLength={2} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </label>
          )}
          <label className="field">
            <span className="field-label">Email</span>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="ad@nümunə.az" />
          </label>
          <label className="field">
            <span className="field-label field-label-row">
              Şifrə
              {mode === 'login' && (
                <Link to={`/sifre-berpa${email.trim() ? `?email=${encodeURIComponent(email.trim())}` : ''}`} className="forgot-link">
                  Şifrəni unutmusunuz?
                </Link>
              )}
            </span>
            <span className="pw-field">
            <input
              className="input"
              type={show ? 'text' : 'password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              placeholder="Ən azı 6 simvol"
            />
            <button type="button" className="input-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Şifrəni gizlət' : 'Şifrəni göstər'}>
              {show ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
            </span>
          </label>
          {error && <div className="alert">{error}</div>}
          <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy ? 'Gözləyin…' : mode === 'login' ? 'Daxil ol' : 'Hesab yarat'}
          </button>
        </form>

        <p className="auth-legal">
          {mode === 'register' ? 'Hesab yaratmaqla ' : 'Daxil olmaqla '}
          <Link to="/qaydalar">İstifadə qaydaları</Link> və <Link to="/mexfilik">Məxfilik siyasəti</Link> ilə razılaşırsınız.
        </p>
      </div>
    </div>
  )
}
