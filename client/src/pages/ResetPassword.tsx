import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check, CircleCheck, Eye, EyeOff, Link2Off, LockKeyhole } from 'lucide-react'
import { api, tokenStore } from '../api'
import { useAuth } from '../auth'
import { Loader } from '../components/Status'
import { LEVELS, strength } from '../password'

/** Step two of "forgot password": the link from the letter lands here. */
export default function ResetPassword() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { setUser } = useAuth()
  // Read once, then take it out of the address bar so it does not stay in history.
  const [token] = useState(() => params.get('token') ?? '')
  const [state, setState] = useState<'checking' | 'ready' | 'invalid' | 'done'>(token ? 'checking' : 'invalid')
  const [problem, setProblem] = useState(token ? '' : 'Linkdə bərpa kodu tapılmadı. Məktubdakı düyməyə yenidən basın və ya yeni link istəyin.')
  const [who, setWho] = useState('')
  const [pw, setPw] = useState('')
  const [repeat, setRepeat] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (params.get('token')) navigate('/sifre-yenile', { replace: true })
    if (!token) return
    api
      .checkReset(token)
      .then((r) => {
        setWho(r.email)
        setState('ready')
      })
      .catch((e) => {
        setProblem((e as Error).message)
        setState('invalid')
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const long = pw.length >= 6
  const same = pw.length > 0 && pw === repeat
  const level = strength(pw)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!long) return setError('Şifrə ən azı 6 simvol olmalıdır')
    if (!same) return setError('Şifrələr eyni deyil')
    setBusy(true)
    setError('')
    try {
      const r = await api.resetPassword(token, pw)
      tokenStore.set(r.token)
      setUser(r.user)
      setState('done')
    } catch (err) {
      const status = (err as { status?: number }).status
      // The link died while the form was open (expired, or a newer one was sent).
      if (status === 410 || status === 400) {
        const msg = (err as Error).message
        if (/link/i.test(msg)) {
          setProblem(msg)
          setState('invalid')
          return
        }
      }
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (state === 'checking') return <Loader />

  return (
    <div className="recover">
      <div className="recover-card card pinned">
        {state === 'invalid' && (
          <>
            <span className="recover-icon tone-bad">
              <Link2Off size={26} />
            </span>
            <div className="recover-head">
              <span className="kicker">Şifrə bərpası</span>
              <h1>Link işləmir</h1>
              <p className="muted">{problem}</p>
            </div>
            <Link to="/sifre-berpa" className="btn btn-primary btn-lg btn-block">
              Yeni link istə
            </Link>
          </>
        )}

        {state === 'ready' && (
          <>
            <span className="recover-icon">
              <LockKeyhole size={26} />
            </span>
            <div className="recover-head">
              <span className="kicker">Şifrə bərpası</span>
              <h1>Yeni şifrə təyin edin</h1>
              <p className="muted">
                <b>{who}</b> hesabı üçün. Yeni şifrə ilə bütün digər cihazlardakı sessiyalar bağlanacaq.
              </p>
            </div>
            <form className="stack" onSubmit={submit} noValidate>
              <label className="field">
                <span className="field-label">Yeni şifrə</span>
                <span className="pw-field">
                  <input
                    className="input"
                    type={show ? 'text' : 'password'}
                    autoComplete="new-password"
                    autoFocus
                    maxLength={100}
                    value={pw}
                    onChange={(e) => setPw(e.target.value)}
                    placeholder="Ən azı 6 simvol"
                  />
                  <button type="button" className="input-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Şifrəni gizlət' : 'Şifrəni göstər'}>
                    {show ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </label>
              {pw && (
                <div className={`pw-meter lvl-${level}`} aria-live="polite">
                  <span className="pw-bars">
                    {[0, 1, 2, 3].map((i) => (
                      <i key={i} className={i < Math.max(1, level) ? 'on' : ''} />
                    ))}
                  </span>
                  <span>{LEVELS[level]}</span>
                </div>
              )}
              <label className="field">
                <span className="field-label">Şifrəni təkrarlayın</span>
                <input
                  className="input"
                  type={show ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={100}
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                />
              </label>
              <ul className="pw-rules">
                <li className={long ? 'ok' : ''}>
                  <Check size={14} /> Ən azı 6 simvol
                </li>
                <li className={same ? 'ok' : ''}>
                  <Check size={14} /> Şifrələr eynidir
                </li>
              </ul>
              {error && <div className="alert">{error}</div>}
              <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
                {busy ? 'Yenilənir…' : 'Şifrəni yenilə'}
              </button>
            </form>
          </>
        )}

        {state === 'done' && (
          <>
            <span className="recover-icon tone-ok">
              <CircleCheck size={26} />
            </span>
            <div className="recover-head">
              <span className="kicker">Hazırdır</span>
              <h1>Şifrəniz yeniləndi</h1>
              <p className="muted">
                Hesabınıza daxil oldunuz. Təhlükəsizlik üçün digər cihazlardakı sessiyalar bağlandı və emailinizə bildiriş göndərdik.
              </p>
            </div>
            <Link to="/" className="btn btn-primary btn-lg btn-block">
              Davam et
            </Link>
          </>
        )}

        {state !== 'done' && (
          <Link to="/login" className="recover-back">
            <ArrowLeft size={15} /> Daxil ol səhifəsinə qayıt
          </Link>
        )}
      </div>
    </div>
  )
}
