import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, KeyRound, MailCheck, RotateCw } from 'lucide-react'
import { api } from '../api'

/** Step one of "forgot password": ask for the address and send a one-time link. */
export default function ForgotPassword() {
  const [params] = useSearchParams()
  const [email, setEmail] = useState(params.get('email') ?? '')
  const [sentTo, setSentTo] = useState('')
  const [minutes, setMinutes] = useState(30)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0) // seconds until another letter may be asked for

  useEffect(() => {
    if (!wait) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const send = async (e?: FormEvent) => {
    e?.preventDefault()
    const v = email.trim()
    if (!/^\S+@\S+\.\S+$/.test(v)) return setError('Email düzgün deyil')
    setBusy(true)
    setError('')
    try {
      const r = await api.forgotPassword(v)
      setMinutes(r.minutes)
      setSentTo(v)
      setWait(60)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="recover">
      <div className="recover-card card pinned">
        {sentTo ? (
          <>
            <span className="recover-icon tone-ok">
              <MailCheck size={26} />
            </span>
            <div className="recover-head">
              <span className="kicker">Link göndərildi</span>
              <h1>Emailinizi yoxlayın</h1>
              <p className="muted">
                <b>{sentTo}</b> ünvanı ilə hesab varsa, şifrəni yeniləmək üçün link göndərdik. Link {minutes} dəqiqə etibarlıdır və
                yalnız bir dəfə işləyir.
              </p>
            </div>
            <ul className="recover-tips">
              <li>Məktub bir neçə dəqiqəyə gəlməsə, Spam və ya Promotions qovluğuna baxın.</li>
              <li>Yalnız ən son göndərilən link işləyir, əvvəlkilər avtomatik etibarsız olur.</li>
            </ul>
            {error && <div className="alert">{error}</div>}
            <div className="recover-actions">
              <button className="btn btn-primary btn-block" onClick={() => send()} disabled={busy || wait > 0}>
                <RotateCw size={16} />
                {busy ? 'Göndərilir…' : wait > 0 ? `Yenidən göndər · 0:${String(wait).padStart(2, '0')}` : 'Yenidən göndər'}
              </button>
              <button
                className="btn btn-block"
                onClick={() => {
                  setSentTo('')
                  setError('')
                }}
              >
                Başqa email yaz
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="recover-icon">
              <KeyRound size={26} />
            </span>
            <div className="recover-head">
              <span className="kicker">Şifrə bərpası</span>
              <h1>Şifrənizi unutmusunuz?</h1>
              <p className="muted">Hesabınızın emailini yazın, yeni şifrə təyin etmək üçün link göndərək.</p>
            </div>
            <form className="stack" onSubmit={send} noValidate>
              <label className="field">
                <span className="field-label">Email</span>
                <input
                  className="input"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  maxLength={120}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ad@nümunə.az"
                />
              </label>
              {error && <div className="alert">{error}</div>}
              <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
                {busy ? 'Göndərilir…' : 'Link göndər'}
              </button>
            </form>
          </>
        )}
        <Link to="/login" className="recover-back">
          <ArrowLeft size={15} /> Daxil ol səhifəsinə qayıt
        </Link>
      </div>
    </div>
  )
}
