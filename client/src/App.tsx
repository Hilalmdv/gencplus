import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Compass, Moon, Plus, Search, Sun, UserRound } from 'lucide-react'
import { useAuth } from './auth'
import { useServerWaking } from './api'
import { setPalette, useOnline, useTheme } from './fx'
import { Avatar, Logo, Toaster } from './components/ui'
import { ErrorBoundary, ErrorView, Loader } from './components/Status'
import AccountMenu from './components/AccountMenu'
import CommandPalette from './components/CommandPalette'
import FooterScene from './components/FooterScene'
import { useCategories } from './categories'
import { useScrollMemory } from './scroll'
import Feed from './pages/Feed'
// Everything but the home page loads on demand.
const ActivityPage = lazy(() => import('./pages/ActivityPage'))
const NewActivity = lazy(() => import('./pages/NewActivity'))
const Login = lazy(() => import('./pages/Login'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const Profile = lazy(() => import('./pages/Profile'))
const Settings = lazy(() => import('./pages/Settings'))
const UserPage = lazy(() => import('./pages/UserPage'))
const InfoPage = lazy(() => import('./pages/InfoPage'))
const About = lazy(() => import('./pages/About'))
const Contact = lazy(() => import('./pages/Contact'))
const AdminApp = lazy(() => import('./admin/AdminApp'))

export default function App() {
  const { user, loading } = useAuth()
  const { list: categories } = useCategories()
  const waking = useServerWaking()
  const online = useOnline()
  const { theme, toggle } = useTheme()
  const location = useLocation()
  const [scrolled, setScrolled] = useState(false)
  const [netKey, setNetKey] = useState(0)

  // Back online after a drop → remount the page so it fetches again.
  useEffect(() => {
    const back = () => setNetKey((k) => k + 1)
    window.addEventListener('online', back)
    return () => window.removeEventListener('online', back)
  }, [])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // New page → top; back/forward → where the reader left off.
  useScrollMemory()

  // The moderation console has its own layout, without the site's header and footer.
  if (location.pathname === '/admin' || location.pathname.startsWith('/admin/'))
    return (
      <ErrorBoundary>
        <Suspense fallback={<Loader full />}>
          <Routes>
            <Route path="/admin/*" element={<AdminApp />} />
          </Routes>
        </Suspense>
        <Toaster />
      </ErrorBoundary>
    )

  return (
    <>
      <header className={`header ${scrolled ? 'scrolled' : ''}`}>
        <div className="container header-inner">
          <Logo />
          <nav className="nav">
            <NavLink to="/" end>
              Kəşf et
            </NavLink>
            <NavLink to="/new">Elan yarat</NavLink>
            {user && <NavLink to="/me">Fəaliyyətlərim</NavLink>}
            <NavLink to="/haqqimizda" className="nav-extra">
              Haqqımızda
            </NavLink>
            <NavLink to="/elaqe" className="nav-extra">
              Əlaqə
            </NavLink>
          </nav>
          <div className="header-right">
            <button className="search-trigger hide-sm" onClick={() => setPalette(true)}>
              <Search size={15} />
              <span>Axtar…</span>
            </button>
            <button className="icon-btn" onClick={toggle} aria-label={theme === 'dark' ? 'İşıqlı rejim' : 'Qaranlıq rejim'} title="Tema">
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <Link to="/new" className="btn btn-primary btn-sm hide-sm">
              <Plus size={16} /> Yeni elan
            </Link>
            {loading ? (
              <span className="user-chip-ghost" aria-hidden />
            ) : user ? (
              <AccountMenu />
            ) : (
              <Link to="/login" className="btn btn-sm">
                Daxil ol
              </Link>
            )}
          </div>
        </div>
      </header>

      {!online ? (
        <div className="notice notice-off" role="status">
          <div className="container">
            <i className="off-dot" aria-hidden /> İnternet bağlantısı yoxdur. Bağlantı bərpa olunanda səhifə özü yenilənəcək.
          </div>
        </div>
      ) : waking && (
        <div className="notice" role="status">
          <div className="container">
            <span className="spinner" /> Yüklənir, bir neçə saniyə çəkə bilər…
          </div>
        </div>
      )}

      <main className="container page" key={`${location.pathname}:${netKey}`}>
        <ErrorBoundary>
        <Suspense fallback={<Loader />}>
        <Routes>
          <Route path="/" element={<Feed />} />
          <Route path="/activity/:id" element={<ActivityPage />} />
          <Route path="/activity/:id/edit" element={<NewActivity />} />
          <Route path="/new" element={<NewActivity />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Navigate to="/login?mode=register" replace />} />
          <Route path="/sifre-berpa" element={<ForgotPassword />} />
          <Route path="/sifre-yenile" element={<ResetPassword />} />
          <Route path="/me" element={<Profile />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/u/:id" element={<UserPage />} />
          <Route path="/haqqimizda" element={<About />} />
          <Route path="/elaqe" element={<Contact />} />
          <Route path="/tehlukesizlik" element={<InfoPage page="safety" />} />
          <Route path="/qaydalar" element={<InfoPage page="rules" />} />
          <Route path="/mexfilik" element={<InfoPage page="privacy" />} />
          <Route path="/komek" element={<InfoPage page="help" />} />
          <Route path="*" element={<ErrorView kind="notfound" />} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </main>

      <nav className="tabbar" aria-label="Əsas menyu">
        <NavLink to="/" end>
          <Compass size={22} />
          <span>Kəşf et</span>
        </NavLink>
        <button onClick={() => setPalette(true)}>
          <Search size={22} />
          <span>Axtar</span>
        </button>
        <NavLink to="/new" className="tabbar-new" aria-label="Yeni elan">
          <span>
            <Plus size={24} />
          </span>
        </NavLink>
        <button onClick={toggle}>
          {theme === 'dark' ? <Sun size={22} /> : <Moon size={22} />}
          <span>Tema</span>
        </button>
        <NavLink to={user ? '/me' : '/login'}>
          {user ? <Avatar name={user.name} size="xs" /> : <UserRound size={22} />}
          <span>{user ? 'Profil' : 'Daxil ol'}</span>
        </NavLink>
      </nav>

      <footer className="footer">
        <FooterScene key={location.pathname} pathname={location.pathname} />
        <div className="container footer-inner">
          <div className="footer-brand">
            <Logo />
            <p>Gənclər üçün real həyatda birgə fəaliyyət lövhəsi. Elan yerləşdir, uyğun insanlar qoşulsun.</p>
          </div>
          <div className="footer-cols">
            <div>
              <strong>Platforma</strong>
              <Link to="/">Kəşf et</Link>
              <Link to="/new">Elan yarat</Link>
              <Link to="/me">Profil</Link>
            </div>
            <div>
              <strong>Kateqoriyalar</strong>
              {categories.slice(0, 4).map((c) => (
                <Link key={c.key} to={`/?category=${c.key}#activities`}>
                  {c.label}
                </Link>
              ))}
            </div>
            <div>
              <strong>Gənc+</strong>
              <Link to="/haqqimizda">Haqqımızda</Link>
              <Link to="/elaqe">Əlaqə</Link>
              <Link to="/tehlukesizlik">Təhlükəsizlik</Link>
              <Link to="/komek">Kömək</Link>
            </div>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© {new Date().getFullYear()} Gənc+. Bütün hüquqlar qorunur.</span>
          <span className="footer-legal">
            <Link to="/qaydalar">İstifadə qaydaları</Link>
            <Link to="/mexfilik">Məxfilik siyasəti</Link>
          </span>
        </div>
      </footer>

      <CommandPalette />
      <Toaster />
    </>
  )
}
