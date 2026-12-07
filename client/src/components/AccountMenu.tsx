import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CalendarCheck, ChevronDown, LogOut, Settings, ShieldCheck, UserRound } from 'lucide-react'
import { useAuth } from '../auth'
import { toast } from '../fx'
import { Avatar } from './ui'

/** Avatar button in the header that opens the account menu. */
export default function AccountMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // Close on route change, outside click and Escape.
  useEffect(() => {
    setOpen(false)
  }, [location.pathname])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!user) return null

  const signOut = () => {
    logout()
    toast('Hesabdan çıxdınız', 'info')
    navigate('/')
  }

  return (
    <div className="account" ref={ref}>
      <button className="user-chip" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
        <Avatar name={user.name} size="sm" />
        <span className="hide-sm">{user.name.split(' ')[0]}</span>
        <ChevronDown size={14} className={`hide-sm ${open ? 'flip' : ''}`} />
      </button>
      {open && (
        <div className="account-menu" role="menu">
          <div className="account-head">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </div>
          {user.role === 'admin' && (
            <Link to="/admin" role="menuitem" className="account-admin">
              <ShieldCheck size={16} /> İdarəetmə paneli
            </Link>
          )}
          <Link to="/me" role="menuitem">
            <UserRound size={16} /> Profilim
          </Link>
          <Link to="/me?tab=joined" role="menuitem">
            <CalendarCheck size={16} /> Qoşulduğum fəaliyyətlər
          </Link>
          <Link to="/settings" role="menuitem">
            <Settings size={16} /> Hesab ayarları
          </Link>
          <button role="menuitem" className="account-out" onClick={signOut}>
            <LogOut size={16} /> Çıxış
          </button>
        </div>
      )}
    </div>
  )
}
