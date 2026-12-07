import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { adminApi, api, ApiError, tokenStore, useServerWaking } from '../src/api'

type Call = { url: string; method: string; headers: Record<string, string>; body?: unknown }

/** Replaces fetch; answers every call with `reply` and records what was asked. */
function server(reply: (call: Call) => { status: number; body?: unknown } | Promise<never>) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const call = { url, method: init.method!, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(init.body as string) : undefined }
      calls.push(call)
      const r = await reply(call)
      return new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status })
    }),
  )
  return calls
}

describe('requests', () => {
  it('sends JSON with the saved token', async () => {
    tokenStore.set('tok-1')
    const calls = server(() => ({ status: 200, body: { token: 't', user: { id: 1 } } }))
    await api.login({ email: 'a@b.az', password: 'x' })
    expect(calls[0]).toEqual({
      url: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-1' },
      body: { email: 'a@b.az', password: 'x' },
    })
  })

  it('sends no body headers on GET, and no token when signed out', async () => {
    const calls = server(() => ({ status: 200, body: [] }))
    await api.categories()
    expect(calls[0].headers).toEqual({})
    expect(calls[0].body).toBeUndefined()
  })

  it('builds query strings without empty filters', async () => {
    const calls = server(() => ({ status: 200, body: [] }))
    await api.activities({ q: '50% endirim & çay', category: '', district: 'Yasamal' })
    await api.activities({ q: '', category: '' })
    await adminApi.users({ q: 'a+b', status: '' })
    await adminApi.reports('')
    expect(calls.map((c) => c.url)).toEqual([
      '/api/activities?q=50%25+endirim+%26+%C3%A7ay&district=Yasamal',
      '/api/activities',
      '/api/admin/users?q=a%2Bb',
      '/api/admin/reports',
    ])
  })

  it('escapes the reset token in the path', async () => {
    const calls = server(() => ({ status: 200, body: {} }))
    await api.checkReset('a/b?c#d')
    expect(calls[0].url).toBe('/api/auth/reset/a%2Fb%3Fc%23d')
  })

  it('returns nothing for 204', async () => {
    server(() => ({ status: 204 }))
    await expect(api.cancelActivity(5)).resolves.toBeUndefined()
  })

  it('turns errors into ApiError with the server’s message', async () => {
    server(() => ({ status: 409, body: { error: 'Yerlər doludur' } }))
    const err = await api.join(1).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 409, message: 'Yerlər doludur' })
  })

  it('has a fallback message when the server says nothing useful', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>502</html>', { status: 502 })))
    await expect(api.me()).rejects.toMatchObject({ status: 502, message: 'Xəta baş verdi' })
  })

  it('signs out on 401 only when a token was sent', async () => {
    tokenStore.set('old')
    server(() => ({ status: 401, body: { error: 'Şifrə dəyişdirilib, yenidən daxil olun' } }))
    await expect(api.me()).rejects.toMatchObject({ status: 401 })
    expect(tokenStore.get()).toBeNull()

    // A wrong password at sign-in is also 401, but there is no session to drop.
    await expect(api.login({ email: 'a@b.az', password: 'bad' })).rejects.toMatchObject({ status: 401 })
  })

  it('keeps the token on other errors, so an outage does not sign people out', async () => {
    tokenStore.set('keep')
    server(() => ({ status: 500, body: { error: 'Server xətası' } }))
    await expect(api.me()).rejects.toMatchObject({ status: 500 })
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    await expect(api.me()).rejects.toMatchObject({
      status: 0,
      message: 'Serverə qoşulmaq alınmadı. İnterneti yoxlayın və yenidən cəhd edin.',
    })
    expect(tokenStore.get()).toBe('keep')
  })
})

describe('server waking up', () => {
  it('turns on after 2.5 s of waiting and off when every request is done', async () => {
    vi.useFakeTimers()
    const answers: (() => void)[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => answers.push(() => resolve(new Response('[]', { status: 200 }))))),
    )
    const { result } = renderHook(() => useServerWaking())
    expect(result.current).toBe(false)

    const a = api.categories()
    const b = api.stats()
    act(() => vi.advanceTimersByTime(2400))
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(200))
    expect(result.current).toBe(true)

    answers[0]()
    await act(() => a)
    expect(result.current).toBe(true) // one is still waiting
    answers[1]()
    await act(() => b)
    expect(result.current).toBe(false)
  })

  it('never turns on for quick answers', async () => {
    vi.useFakeTimers()
    server(() => ({ status: 200, body: [] }))
    const { result } = renderHook(() => useServerWaking())
    await act(() => api.categories())
    act(() => vi.advanceTimersByTime(5000))
    expect(result.current).toBe(false)
  })
})

describe('tokenStore', () => {
  it('saves and clears', () => {
    tokenStore.set('abc')
    expect(localStorage.getItem('gencplus.token')).toBe('abc')
    tokenStore.set(null)
    expect(tokenStore.get()).toBeNull()
  })
})
