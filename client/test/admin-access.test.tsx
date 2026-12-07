import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import { AuthProvider } from '../src/auth'
import { tokenStore } from '../src/api'
import AdminApp from '../src/admin/AdminApp'

const MEMBER = { id: 2, name: 'Üzv', email: 'member@test.az', city: 'Bakı', bio: '', interests: [], role: 'user', createdAt: '2026-01-01' }
const ADMIN = { ...MEMBER, id: 1, name: 'Admin', email: 'admin@test.az', role: 'admin' }
const STATS = {
  users: 3, users_week: 1, users_blocked: 0, activities: 2, activities_live: 2, activities_hidden: 0, reports_open: 4,
  messages_new: 2, categories: 6, emails_sent: 1, emails_unsent: 0, mailConfigured: true, log: [], reports: [],
}

function server(routes: Record<string, { status: number; body?: unknown }>) {
  const calls: { method: string; url: string; body?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const path = url.replace(/^\/api/, '').split('?')[0]
      calls.push({ method: init.method!, url: path, body: init.body ? JSON.parse(init.body as string) : undefined })
      const r = routes[`${init.method} ${path}`] ?? { status: 200, body: [] }
      return new Response(JSON.stringify(r.body ?? {}), { status: r.status })
    }),
  )
  return calls
}

let where = ''
function Spy() {
  const l = useLocation()
  where = l.pathname + l.search
  return null
}
function mount(path: string) {
  const router = createMemoryRouter([{ path: '/admin/*', element: <><Spy /><AdminApp /></> }, { path: '*', element: <Spy /> }], {
    initialEntries: [path],
  })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}
const input = (type: string) => document.querySelector<HTMLInputElement>(`input[type="${type}"]`)!

describe('admin console access', () => {
  it('sends signed-out visitors to its own sign-in, remembering the page', async () => {
    server({})
    mount('/admin/reports?status=open')
    await waitFor(() => expect(where).toBe('/admin/login?next=%2Fadmin%2Freports%3Fstatus%3Dopen'))
  })

  it('also turns away a signed-in member', async () => {
    tokenStore.set('member')
    server({ 'GET /me': { status: 200, body: MEMBER } })
    mount('/admin/users')
    await waitFor(() => expect(where).toBe('/admin/login?next=%2Fadmin%2Fusers'))
  })

  it('asks for both fields before calling the server', async () => {
    const calls = server({})
    mount('/admin/login')
    fireEvent.submit(input('email').form!)
    expect(await screen.findByText('Email və şifrəni daxil edin')).toBeTruthy()
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0)
  })

  it('a member who signs in here is signed out again and told why', async () => {
    server({ 'POST /auth/login': { status: 200, body: { token: 'member-token', user: MEMBER } } })
    mount('/admin/login')
    fireEvent.change(input('email'), { target: { value: MEMBER.email } })
    fireEvent.change(input('password'), { target: { value: 'secret123' } })
    fireEvent.submit(input('email').form!)
    expect(await screen.findByText('Bu hesabın idarəetmə panelinə giriş icazəsi yoxdur.')).toBeTruthy()
    expect(tokenStore.get()).toBeNull()
    expect(input('password').value).toBe('')
    expect(where).toBe('/admin/login')
  })

  it('an admin lands on the page they asked for, with badges from the stats', async () => {
    server({ 'POST /auth/login': { status: 200, body: { token: 'admin-token', user: ADMIN } }, 'GET /admin/stats': { status: 200, body: STATS } })
    mount('/admin/login?next=%2Fadmin%2Freports')
    fireEvent.change(input('email'), { target: { value: ADMIN.email } })
    fireEvent.change(input('password'), { target: { value: 'secret123' } })
    fireEvent.submit(input('email').form!)
    await waitFor(() => expect(where).toBe('/admin/reports'))
    expect(tokenStore.get()).toBe('admin-token')
    const nav = document.querySelector('.ad-nav')!
    await waitFor(() => expect(nav.textContent).toMatch(/Şikayətlər\s*4/))
  })

  it.each(['/', '//evil.example', '/admin/login', 'https://evil.example/admin'])('ignores a next of %j and opens the overview', async (next) => {
    tokenStore.set('admin-token')
    server({ 'GET /me': { status: 200, body: ADMIN }, 'GET /admin/stats': { status: 200, body: STATS } })
    mount(`/admin/login?next=${encodeURIComponent(next)}`)
    await waitFor(() => expect(where).toBe('/admin'))
  })

  it('a wrong password shows the server’s message', async () => {
    server({ 'POST /auth/login': { status: 401, body: { error: 'Email və ya şifrə yanlışdır' } } })
    mount('/admin/login')
    fireEvent.change(input('email'), { target: { value: ADMIN.email } })
    fireEvent.change(input('password'), { target: { value: 'nope' } })
    fireEvent.submit(input('email').form!)
    expect(await screen.findByText('Email və ya şifrə yanlışdır')).toBeTruthy()
  })
})
