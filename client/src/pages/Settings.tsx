import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowLeft, LogOut, Moon, Sun } from 'lucide-react'
import { api, tokenStore } from '../api'
import { useAuth } from '../auth'
import { toast, useTheme } from '../fx'
import { Loader } from '../components/Status'

export default function Settings() {
  const { user, loading, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const navigate = useNavigate()
  const [pw, setPw] = useState({ current: '', next: '', repeat: '' })
  const [pwError, setPwError] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [delPw, setDelPw] = useState('')
  const [delError, setDelError] = useState('')
  const [delBusy, setDelBusy] = useState(false)

  if (loading) return <Loader />
  if (!user) return <Navigate to="/login?next=/settings" replace />

  const changePassword = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.next !== pw.repeat) return setPwError('Yeni şifrələr eyni deyil')
    setPwBusy(true)
    setPwError('')
    try {
      // Other devices are signed out by the change; this one continues with a fresh session.
      const r = await api.changePassword({ current: pw.current, next: pw.next })
      tokenStore.set(r.token)
      setPw({ current: '', next: '', repeat: '' })
      toast('Şifrə dəyişdirildi. Digər cihazlardakı sessiyalar bağlandı.')
    } catch (err) {
      setPwError((err as Error).message)
    } finally {
      setPwBusy(false)
    }
  }

  const deleteAccount = async (e: FormEvent) => {
    e.preventDefault()
    if (!confirm('Hesabınız, elanlarınız və iştiraklarınız birdəfəlik silinəcək. Davam edilsin?')) return
    setDelBusy(true)
    setDelError('')
    try {
      await api.deleteAccount(delPw)
      logout()
      toast('Hesabınız silindi', 'info')
      navigate('/')
    } catch (err) {
      setDelError((err as Error).message)
      setDelBusy(false)
    }
  }

  const signOut = () => {
    logout()
    toast('Hesabdan çıxdınız', 'info')
    navigate('/')
  }

  return (
    <div className="settings">
      <Link to="/me" className="back">
        <ArrowLeft size={16} /> Profil
      </Link>
      <div className="page-head">
        <span className="kicker">Hesab</span>
        <h1>Ayarlar</h1>
      </div>

      <section className="settings-row">
        <div className="settings-label">
          <h2>Hesab</h2>
          <p className="muted">Daxil olduğunuz email ünvanı.</p>
        </div>
        <div className="card settings-card">
          <div className="settings-line">
            <div>
              <span className="field-label">Email</span>
              <strong>{user.email}</strong>
            </div>
            <button className="btn btn-sm" onClick={signOut}>
              <LogOut size={15} /> Çıxış
            </button>
          </div>
        </div>
      </section>

      <section className="settings-row">
        <div className="settings-label">
          <h2>Görünüş</h2>
          <p className="muted">Seçim bu cihazda yadda saxlanılır.</p>
        </div>
        <div className="card settings-card">
          <div className="settings-line">
            <div>
              <span className="field-label">Tema</span>
              <strong>{theme === 'dark' ? 'Qaranlıq' : 'İşıqlı'}</strong>
            </div>
            <button className="btn btn-sm" onClick={toggle}>
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              {theme === 'dark' ? 'İşıqlıya keç' : 'Qaranlığa keç'}
            </button>
          </div>
        </div>
      </section>

      <section className="settings-row">
        <div className="settings-label">
          <h2>Şifrə</h2>
          <p className="muted">Ən azı 6 simvol. Başqa saytlarda istifadə etmədiyiniz şifrə seçin.</p>
        </div>
        <form className="card settings-card" onSubmit={changePassword}>
          <label className="field">
            <span className="field-label">Hazırkı şifrə</span>
            <input className="input" type="password" autoComplete="current-password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </label>
          <div className="grid-2">
            <label className="field">
              <span className="field-label">Yeni şifrə</span>
              <input className="input" type="password" autoComplete="new-password" required minLength={6} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            </label>
            <label className="field">
              <span className="field-label">Yeni şifrə (təkrar)</span>
              <input className="input" type="password" autoComplete="new-password" required minLength={6} value={pw.repeat} onChange={(e) => setPw({ ...pw, repeat: e.target.value })} />
            </label>
          </div>
          {pwError && <div className="alert">{pwError}</div>}
          <div className="row end">
            <button className="btn btn-primary" disabled={pwBusy}>
              {pwBusy ? 'Yadda saxlanılır…' : 'Şifrəni dəyiş'}
            </button>
          </div>
        </form>
      </section>

      <section className="settings-row">
        <div className="settings-label">
          <h2>Hesabı sil</h2>
          <p className="muted">Profiliniz, elanlarınız və iştiraklarınız birdəfəlik silinir. Bunu geri qaytarmaq olmur.</p>
        </div>
        <form className="card settings-card danger-zone" onSubmit={deleteAccount}>
          <label className="field">
            <span className="field-label">Təsdiq üçün şifrənizi yazın</span>
            <input className="input" type="password" autoComplete="current-password" required value={delPw} onChange={(e) => setDelPw(e.target.value)} />
          </label>
          {delError && <div className="alert">{delError}</div>}
          <div className="row end">
            <button className="btn btn-danger" disabled={delBusy || !delPw}>
              {delBusy ? 'Silinir…' : 'Hesabı birdəfəlik sil'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
