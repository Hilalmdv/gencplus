import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from '../src/auth'
import { tokenStore } from '../src/api'
import { LEVELS, strength } from '../src/password'
import Login from '../src/pages/Login'
import ForgotPassword from '../src/pages/ForgotPassword'
import ResetPassword from '../src/pages/ResetPassword'

type Reply = { status: number; body?: unknown }
type Call = { url: string; method: string; body?: Record<string, unknown> }

/** fetch that answers by "METHOD /path" and records calls. */
function server(routes: Record<string, Reply | ((c: Call) => Reply)>) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const call = { url, method: init.method!, body: init.body ? JSON.parse(init.body as string) : undefined }
      calls.push(call)
      const route = routes[`${call.method} ${url.replace(/^\/api/, '').split('?')[0]}`]
      const r = typeof route === 'function' ? route(call) : (route ?? { status: 404, body: { error: 'Tapılmadı' } })
      return new Response(JSON.stringify(r.body ?? {}), { status: r.status })
    }),
  )
  return calls
}

const USER = { id: 1, name: 'Aysel', email: 'aysel@test.az', city: 'Bakı', bio: '', interests: [], role: 'user', createdAt: '2026-01-01' }

let where = ''
let signedIn: string | null = null
function Spy() {
  const loc = useLocation()
  const { user } = useAuth()
  where = loc.pathname + loc.search
  signedIn = user?.name ?? null
  return null
}

function mount(path: string, element: React.ReactNode, at = path.split('?')[0]) {
  const router = createMemoryRouter(
    [
      { path: at, element: <><Spy />{element}</> },
      { path: '*', element: <Spy /> },
    ],
    { initialEntries: [path] },
  )
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

const type = (el: Element, value: string) => fireEvent.change(el, { target: { value } })
const field = (label: string) => screen.getByText(label, { selector: '.field-label, .field-label *' }).closest('label')!.querySelector('input')!

describe('password strength', () => {
  it.each([
    ['', 0],
    ['abc', 0],
    ['abcdefgh', 1],
    ['abcdefgh1', 1],
    ['abcdefgh1!', 2],
    ['Abcdefgh1!', 3],
    ['Abcdefghijkl', 3],
    ['Abcdefghijk1!', 4],
    ['Əlifba12345!', 4],
    ['ŞİFRƏŞİFRƏ', 1],
    ['ışıqlı gecə 2', 3],
  ])('%j → %i', (pw, level) => {
    expect(strength(pw)).toBe(level)
    expect(LEVELS[strength(pw)]).toBeTruthy()
  })
})

describe('Login', () => {
  it('signs in and goes where the reader was heading', async () => {
    const calls = server({ 'POST /auth/login': { status: 200, body: { token: 'tok', user: USER } } })
    mount('/login?next=%2Factivity%2F5', <Login />, '/login')
    type(field('Email'), 'aysel@test.az')
    type(field('Şifrə'), 'secret123')
    fireEvent.submit(field('Email').form!)
    await waitFor(() => expect(where).toBe('/activity/5'))
    expect(calls[0].body).toEqual({ email: 'aysel@test.az', password: 'secret123' })
    expect(tokenStore.get()).toBe('tok')
    expect(signedIn).toBe('Aysel')
  })

  it.each(['//evil.example/x', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)'])(
    'never leaves the site after sign-in (next=%s)',
    async (next) => {
      server({ 'POST /auth/login': { status: 200, body: { token: 'tok', user: USER } } })
      mount(`/login?next=${encodeURIComponent(next)}`, <Login />, '/login')
      type(field('Email'), 'aysel@test.az')
      type(field('Şifrə'), 'secret123')
      fireEvent.submit(field('Email').form!)
      await waitFor(() => expect(signedIn).toBe('Aysel'))
      await waitFor(() => expect(where).toBe('/'))
    },
  )

  it('shows the server’s error and lets the reader try again', async () => {
    server({ 'POST /auth/login': { status: 401, body: { error: 'Email və ya şifrə yanlışdır' } } })
    mount('/login', <Login />)
    type(field('Email'), 'aysel@test.az')
    type(field('Şifrə'), 'wrong-pass')
    fireEvent.submit(field('Email').form!)
    expect(await screen.findByText('Email və ya şifrə yanlışdır')).toBeTruthy()
    expect(field('Email').form!.querySelector('button')!.disabled).toBe(false)
    expect(tokenStore.get()).toBeNull()
  })

  it('registers in register mode', async () => {
    const calls = server({ 'POST /auth/register': { status: 201, body: { token: 'new', user: { ...USER, name: 'Kamran' } } } })
    mount('/login?mode=register', <Login />, '/login')
    expect(screen.getByRole('heading', { name: 'Hesab yaradın' })).toBeTruthy()
    type(field('Ad, soyad'), 'Kamran')
    type(field('Email'), 'kamran@test.az')
    type(field('Şifrə'), 'secret123')
    fireEvent.submit(field('Email').form!)
    await waitFor(() => expect(signedIn).toBe('Kamran'))
    expect(calls[0]).toMatchObject({ url: '/api/auth/register', body: { name: 'Kamran', email: 'kamran@test.az', password: 'secret123' } })
  })

  it('switches between the two modes', () => {
    server({})
    mount('/login', <Login />)
    expect(screen.queryByText('Ad, soyad')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Qeydiyyat' }))
    expect(screen.getByText('Ad, soyad')).toBeTruthy()
    expect(screen.queryByText('Şifrəni unutmusunuz?')).toBeNull()
  })

  it('“forgot password” carries the typed email along', () => {
    server({})
    mount('/login', <Login />)
    type(field('Email'), ' aysel+1@test.az ')
    expect(screen.getByText('Şifrəni unutmusunuz?').getAttribute('href')).toBe('/sifre-berpa?email=aysel%2B1%40test.az')
  })

  it('sends a signed-in visitor straight on', async () => {
    tokenStore.set('tok')
    server({ 'GET /me': { status: 200, body: USER } })
    mount('/login?next=/settings', <Login />, '/login')
    await waitFor(() => expect(where).toBe('/settings'))
  })

  it('drops a dead session on start, but keeps it when the server is down', async () => {
    tokenStore.set('dead')
    server({ 'GET /me': { status: 401, body: { error: 'x' } } })
    mount('/login', <Login />)
    await waitFor(() => expect(tokenStore.get()).toBeNull())

    tokenStore.set('alive')
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
    mount('/login', <Login />)
    await act(() => new Promise((r) => setTimeout(r, 20)))
    expect(tokenStore.get()).toBe('alive')
  })
})

describe('ForgotPassword', () => {
  it('checks the address before asking the server', () => {
    const calls = server({})
    mount('/sifre-berpa', <ForgotPassword />)
    type(field('Email'), 'not-an-email')
    fireEvent.submit(field('Email').form!)
    expect(screen.getByText('Email düzgün deyil')).toBeTruthy()
    expect(calls).toHaveLength(0)
  })

  it('takes the email from the link, sends, and holds "send again" for a minute', async () => {
    const calls = server({ 'POST /auth/forgot': { status: 200, body: { ok: true, minutes: 30 } } })
    mount('/sifre-berpa?email=aysel%40test.az', <ForgotPassword />, '/sifre-berpa')
    expect(field('Email').value).toBe('aysel@test.az')
    fireEvent.submit(field('Email').form!)
    expect(await screen.findByText('Emailinizi yoxlayın')).toBeTruthy()
    expect(calls[0].body).toEqual({ email: 'aysel@test.az' })
    expect(screen.getByText(/30 dəqiqə etibarlıdır/)).toBeTruthy()

    const again = screen.getByRole('button', { name: /Yenidən göndər/ }) as HTMLButtonElement
    expect(again.disabled).toBe(true)
    expect(again.textContent).toContain('0:60')

    fireEvent.click(screen.getByRole('button', { name: 'Başqa email yaz' }))
    expect(field('Email').value).toBe('aysel@test.az')
  })

  it('counts the minute down and enables "send again" at zero', async () => {
    vi.useFakeTimers()
    server({ 'POST /auth/forgot': { status: 200, body: { ok: true, minutes: 30 } } })
    mount('/sifre-berpa?email=a%40test.az', <ForgotPassword />, '/sifre-berpa')
    fireEvent.submit(field('Email').form!)
    for (let i = 0; i < 5; i++) await act(async () => {})
    const again = () => screen.getByRole('button', { name: /Yenidən göndər/ }) as HTMLButtonElement
    expect(again().textContent).toContain('0:60')
    act(() => vi.advanceTimersByTime(1000))
    expect(again().textContent).toContain('0:59')
    for (let i = 0; i < 59; i++) act(() => vi.advanceTimersByTime(1000))
    expect(again().disabled).toBe(false)
    expect(again().textContent).toBe('Yenidən göndər')
  })

  it('shows a limit error from the server', async () => {
    server({ 'POST /auth/forgot': { status: 429, body: { error: 'Çox sayda sorğu. Bir az sonra yenidən cəhd edin.' } } })
    mount('/sifre-berpa', <ForgotPassword />)
    type(field('Email'), 'a@test.az')
    fireEvent.submit(field('Email').form!)
    expect(await screen.findByText(/Çox sayda sorğu/)).toBeTruthy()
  })
})

describe('ResetPassword', () => {
  const ok = { 'GET /auth/reset/TOKEN123': { status: 200, body: { email: 'ay•••@test.az', expiresAt: '2030-01-01' } } }

  it('says so when the link has no token', () => {
    const calls = server({})
    mount('/sifre-yenile', <ResetPassword />)
    expect(screen.getByRole('heading', { name: 'Link işləmir' })).toBeTruthy()
    expect(screen.getByText(/bərpa kodu tapılmadı/)).toBeTruthy()
    expect(calls).toHaveLength(0)
  })

  it('checks the token, then removes it from the address bar', async () => {
    server(ok)
    mount('/sifre-yenile?token=TOKEN123', <ResetPassword />, '/sifre-yenile')
    expect(await screen.findByText('ay•••@test.az')).toBeTruthy()
    expect(where).toBe('/sifre-yenile')
  })

  it('shows why a dead link does not work', async () => {
    server({ 'GET /auth/reset/OLD': { status: 410, body: { error: 'Linkin vaxtı bitib. Yeni link istəyin.' } } })
    mount('/sifre-yenile?token=OLD', <ResetPassword />, '/sifre-yenile')
    expect(await screen.findByText('Linkin vaxtı bitib. Yeni link istəyin.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Yeni link istə' }).getAttribute('href')).toBe('/sifre-berpa')
  })

  it('checks the new password on the page first', async () => {
    const calls = server(ok)
    mount('/sifre-yenile?token=TOKEN123', <ResetPassword />, '/sifre-yenile')
    await screen.findByText('ay•••@test.az')
    const [pw, repeat] = Array.from(document.querySelectorAll('input'))
    type(pw, '12345')
    fireEvent.submit(pw.form!)
    expect(screen.getByText('Şifrə ən azı 6 simvol olmalıdır')).toBeTruthy()
    type(pw, 'Abcdefgh1!')
    expect(screen.getByText('Yaxşı')).toBeTruthy()
    type(repeat, 'Abcdefgh1?')
    fireEvent.submit(pw.form!)
    expect(screen.getByText('Şifrələr eyni deyil')).toBeTruthy()
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0)
  })

  it('sets the password and signs in', async () => {
    const calls = server({ ...ok, 'POST /auth/reset': { status: 200, body: { token: 'fresh', user: USER } } })
    mount('/sifre-yenile?token=TOKEN123', <ResetPassword />, '/sifre-yenile')
    await screen.findByText('ay•••@test.az')
    const [pw, repeat] = Array.from(document.querySelectorAll('input'))
    type(pw, 'new-pass-1')
    type(repeat, 'new-pass-1')
    fireEvent.submit(pw.form!)
    expect(await screen.findByRole('heading', { name: 'Şifrəniz yeniləndi' })).toBeTruthy()
    expect(calls.at(-1)!.body).toEqual({ token: 'TOKEN123', password: 'new-pass-1' })
    expect(tokenStore.get()).toBe('fresh')
    expect(signedIn).toBe('Aysel')
  })

  it('turns into "link does not work" if the link dies while the form is open', async () => {
    server({ ...ok, 'POST /auth/reset': { status: 410, body: { error: 'Bu link artıq istifadə olunub. Yeni link istəyin.' } } })
    mount('/sifre-yenile?token=TOKEN123', <ResetPassword />, '/sifre-yenile')
    await screen.findByText('ay•••@test.az')
    const [pw, repeat] = Array.from(document.querySelectorAll('input'))
    type(pw, 'new-pass-1')
    type(repeat, 'new-pass-1')
    fireEvent.submit(pw.form!)
    expect(await screen.findByRole('heading', { name: 'Link işləmir' })).toBeTruthy()
  })

  it('keeps the form for other errors', async () => {
    server({ ...ok, 'POST /auth/reset': { status: 400, body: { error: 'Yeni şifrə köhnəsi ilə eyni olmamalıdır' } } })
    mount('/sifre-yenile?token=TOKEN123', <ResetPassword />, '/sifre-yenile')
    await screen.findByText('ay•••@test.az')
    const [pw, repeat] = Array.from(document.querySelectorAll('input'))
    type(pw, 'old-pass-1')
    type(repeat, 'old-pass-1')
    fireEvent.submit(pw.form!)
    expect(await screen.findByText('Yeni şifrə köhnəsi ilə eyni olmamalıdır')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Yeni şifrə təyin edin' })).toBeTruthy()
  })
})
