import { useState, type FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Eye, EyeOff, Lock, Moon, ScrollText, ShieldCheck, Sun } from 'lucide-react'
import { useAuth } from '../auth'
import { useTheme } from '../fx'

/** Sign-in screen of the moderation console. Only admin accounts get past it. */
export default function AdminLogin() {
  const { user, login, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const [params] = useSearchParams()
  const raw = params.get('next') || ''
  const next = raw.startsWith('/admin') && !raw.startsWith('/admin/login') ? raw : '/admin'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (user?.role === 'admin') return <Navigate to={next} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) return setError('Email və şifrəni daxil edin')
    setBusy(true)
    setError('')
    try {
      const u = await login(email, password)
      if (u.role !== 'admin') {
        logout()
        setError('Bu hesabın idarəetmə panelinə giriş icazəsi yoxdur.')
        setPassword('')
        setBusy(false)
      }
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="ad ad-login">
      <aside className="ad-login-side">
        <Link to="/admin/login" className="ad-brand">
          Gənc<span>+</span>
          <small>Moderasiya</small>
        </Link>
        <div className="ad-login-copy">
          <h2>İdarəetmə paneli</h2>
          <p>İstifadəçilər, elanlar və şikayətlər bir yerdə.</p>
        </div>
        <ul className="ad-login-facts">
          <li>
            <ShieldCheck size={16} /> Yalnız admin hesabları daxil ola bilər
          </li>
          <li>
            <ScrollText size={16} /> Hər əməliyyat jurnala yazılır
          </li>
          <li>
            <Lock size={16} /> 8 uğursuz cəhddən sonra giriş 15 dəqiqəlik bağlanır
          </li>
        </ul>
        <small className="ad-login-copy-foot">© {new Date().getFullYear()} Gənc+</small>
      </aside>

      <main className="ad-login-main">
        <div className="ad-login-top">
          <button className="ad-icon" onClick={toggle} aria-label="Rejimi dəyiş" title={theme === 'dark' ? 'İşıqlı rejim' : 'Qaranlıq rejim'}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>

        <form className="ad-login-card" onSubmit={submit} noValidate>
          <span className="ad-login-kicker">Admin girişi</span>
          <h1>Panelə daxil olun</h1>

          {user && (
            <div className="ad-login-note">
              Hazırda <b>{user.email}</b> hesabı ilə daxil olmusunuz. Bu hesabın panelə girişi yoxdur, admin hesabı ilə daxil olun.
            </div>
          )}

          <label className="ad-input">
            <span>Email</span>
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </label>
          <label className="ad-input">
            <span>Şifrə</span>
            <div className="ad-input-pw">
              <input type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="ad-icon" onClick={() => setShow((v) => !v)} aria-label={show ? 'Şifrəni gizlət' : 'Şifrəni göstər'}>
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          {error && (
            <div className="ad-error" role="alert">
              {error}
            </div>
          )}

          <button className="ad-btn ad-btn-primary ad-login-submit" disabled={busy}>
            {busy ? 'Yoxlanılır…' : 'Daxil ol'}
          </button>
          <p className="ad-login-hint">Şifrəni unutmusunuzsa, texniki administratorla əlaqə saxlayın.</p>
        </form>
      </main>
    </div>
  )
}
