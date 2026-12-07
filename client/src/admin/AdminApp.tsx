import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Flag, Inbox, LayoutGrid, LogOut, Mail, Megaphone, Moon, ScrollText, Sun, Tags, Users } from 'lucide-react'
import { adminApi } from '../api'
import { useAuth } from '../auth'
import { toast, useTheme } from '../fx'
import { Avatar } from '../components/ui'
import { ErrorView, Loader } from '../components/Status'
import AdminLogin from './AdminLogin'
import { ReasonDialog, type DialogSpec } from './shared'
import Overview from './Overview'
import UsersPage from './UsersPage'
import ActivitiesPage from './ActivitiesPage'
import ActivityForm from './ActivityForm'
import CategoriesPage from './CategoriesPage'
import MessagesPage from './MessagesPage'
import ReportsPage from './ReportsPage'
import { EmailsPage, LogPage } from './LogPages'
import './admin.css'

type Ctx = {
  ask: (spec: DialogSpec) => void
  mailConfigured: boolean
  /** Bumped after every action so open lists and counters reload. */
  version: number
  changed: () => void
  openReports: number
}
const AdminCtx = createContext<Ctx | null>(null)
// eslint-disable-next-line react-refresh/only-export-components
export const useAdmin = () => useContext(AdminCtx)!

const NAV = [
  { to: '/admin', end: true, icon: LayoutGrid, label: 'İcmal' },
  { to: '/admin/users', icon: Users, label: 'İstifadəçilər' },
  { to: '/admin/activities', icon: Megaphone, label: 'Elanlar' },
  { to: '/admin/categories', icon: Tags, label: 'Kateqoriyalar' },
  { to: '/admin/reports', icon: Flag, label: 'Şikayətlər', badge: 'reports' },
  { to: '/admin/messages', icon: Inbox, label: 'Müraciətlər', badge: 'messages' },
  { to: '/admin/emails', icon: Mail, label: 'Məktublar' },
  { to: '/admin/log', icon: ScrollText, label: 'Jurnal' },
]

export default function AdminApp() {
  const { user, loading, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const [spec, setSpec] = useState<DialogSpec | null>(null)
  const [mailConfigured, setMailConfigured] = useState(true)
  const [openReports, setOpenReports] = useState(0)
  const [newMessages, setNewMessages] = useState(0)
  const [version, setVersion] = useState(0)
  const changed = useCallback(() => setVersion((v) => v + 1), [])

  const isAdmin = user?.role === 'admin'
  useEffect(() => {
    if (!isAdmin) return
    adminApi
      .stats()
      .then((s) => {
        setMailConfigured(s.mailConfigured)
        setOpenReports(s.reports_open)
        setNewMessages(s.messages_new)
      })
      .catch(() => {})
  }, [isAdmin, version])

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [location.pathname])

  // On phones the menu is a sideways strip: keep the current section in sight
  // (also once the menu first appears, after the admin check).
  useEffect(() => {
    const center = () => {
      const nav = document.querySelector<HTMLElement>('.ad-nav')
      const link = nav?.querySelector<HTMLElement>('a.active')
      if (nav && link && nav.scrollWidth > nav.clientWidth)
        nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2
    }
    center()
    // The web font and the count badges widen the labels when they arrive: measure again then.
    let live = true
    document.fonts?.ready.then(() => live && center())
    return () => {
      live = false
    }
  }, [location.pathname, isAdmin, loading, openReports, newMessages])

  if (loading) return <Loader full />
  if (location.pathname === '/admin/login') return <AdminLogin />
  // Signed out, or signed in without admin rights: the console's own sign-in screen.
  if (!isAdmin) return <Navigate to={`/admin/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />

  const signOut = () => {
    logout()
    toast('Paneldən çıxdınız', 'info')
    navigate('/admin/login', { replace: true })
  }

  return (
    <AdminCtx.Provider value={{ ask: setSpec, mailConfigured, version, changed, openReports }}>
      <div className="ad">
        <aside className="ad-side">
          <Link to="/admin" className="ad-brand">
            Gənc<span>+</span>
            <small>Moderasiya</small>
          </Link>
          <nav className="ad-nav">
            {NAV.map(({ to, end, icon: Icon, label, badge }) => (
              <NavLink key={to} to={to} end={end}>
                <Icon size={17} strokeWidth={1.8} />
                <span>{label}</span>
                {badge === 'reports' && openReports > 0 && <b>{openReports}</b>}
                {badge === 'messages' && newMessages > 0 && <b>{newMessages}</b>}
              </NavLink>
            ))}
          </nav>
          <div className="ad-side-foot">
            <button className="ad-side-link" onClick={toggle}>
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />} {theme === 'dark' ? 'İşıqlı rejim' : 'Qaranlıq rejim'}
            </button>
            <div className="ad-me">
              <Avatar name={user.name} size="sm" />
              <div>
                <strong>{user.name}</strong>
                <span>{user.email}</span>
              </div>
              <button className="ad-icon" onClick={signOut} aria-label="Çıxış" title="Çıxış">
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </aside>

        <main className="ad-main" key={location.pathname}>
          <Routes>
            <Route index element={<Overview />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="activities" element={<ActivitiesPage />} />
            <Route path="activities/new" element={<ActivityForm />} />
            <Route path="activities/:id/edit" element={<ActivityForm />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="messages" element={<MessagesPage />} />
            <Route path="emails" element={<EmailsPage />} />
            <Route path="log" element={<LogPage />} />
            <Route path="*" element={<ErrorView kind="notfound" />} />
          </Routes>
        </main>
        {spec && <ReasonDialog spec={spec} mailConfigured={mailConfigured} onClose={() => setSpec(null)} />}
      </div>
    </AdminCtx.Provider>
  )
}
