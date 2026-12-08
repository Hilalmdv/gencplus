import { useSyncExternalStore } from 'react'

export type User = {
  id: number
  name: string
  email: string
  city: string
  bio: string
  interests: string[]
  role: 'user' | 'admin'
  createdAt: string
}

export type Activity = {
  id: number
  category: string
  title: string
  description: string
  startsAt: string
  city: string
  district: string
  place: string
  groupSize: number
  spots: number
  joined: number
  filled: number
  total: number
  isFull: boolean
  costAzn: number
  status: 'open' | 'cancelled'
  owner: { id: number; name: string; official?: boolean }
  isOwner: boolean
  isJoined: boolean
  hidden: boolean
  hiddenReason: string
  createdAt: string
}

export type Participant = { id: number; name: string; joinedAt: string }
export type ActivityDetail = Activity & {
  participants: Participant[]
  /** The organizer's number; empty for guests (see hasPhone) and when there is none. */
  phone: string
  hasPhone: boolean
}
export type PublicUser = Pick<User, 'id' | 'name' | 'city' | 'bio' | 'interests' | 'createdAt'> & {
  official?: boolean
  organizedCount: number
  joinedCount: number
  upcoming: Activity[]
}

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
const TOKEN_KEY = 'gencplus.token'

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY)),
}

// --- "server is waking up" signal (free Render instances sleep after 15 min) ---
let slow = false
const listeners = new Set<() => void>()
function setSlow(v: boolean) {
  if (slow !== v) {
    slow = v
    listeners.forEach((l) => l())
  }
}
export function useServerWaking() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => slow,
  )
}
let pending = 0

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = tokenStore.get()
  pending++
  const timer = setTimeout(() => setSlow(true), 2500)
  try {
    const res = await fetch(`${BASE}/api${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    if (res.status === 204) return undefined as T
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      if (res.status === 401 && token) tokenStore.set(null)
      throw new ApiError(res.status, data.error || 'Xəta baş verdi')
    }
    return data as T
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError(0, 'Serverə qoşulmaq alınmadı. İnterneti yoxlayın və yenidən cəhd edin.')
  } finally {
    clearTimeout(timer)
    if (--pending === 0) setSlow(false)
  }
}

export const api = {
  register: (b: { name: string; email: string; password: string }) =>
    request<{ token: string; user: User }>('POST', '/auth/register', b),
  login: (b: { email: string; password: string }) => request<{ token: string; user: User }>('POST', '/auth/login', b),
  me: () => request<User>('GET', '/me'),
  updateMe: (b: Partial<Pick<User, 'name' | 'bio' | 'interests'>>) => request<User>('PATCH', '/me', b),
  changePassword: (b: { current: string; next: string }) => request<{ token: string }>('POST', '/me/password', b),
  forgotPassword: (email: string) => request<{ ok: true; minutes: number }>('POST', '/auth/forgot', { email }),
  checkReset: (token: string) => request<{ email: string; expiresAt: string }>('GET', `/auth/reset/${encodeURIComponent(token)}`),
  resetPassword: (token: string, password: string) =>
    request<{ token: string; user: User }>('POST', '/auth/reset', { token, password }),
  deleteAccount: (password: string) => request<void>('DELETE', '/me', { password }),
  user: (id: number) => request<PublicUser>('GET', `/users/${id}`),

  activities: (params: Record<string, string>) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString()
    return request<Activity[]>('GET', `/activities${qs ? `?${qs}` : ''}`)
  },
  activity: (id: number) => request<ActivityDetail>('GET', `/activities/${id}`),
  createActivity: (b: Record<string, unknown>) => request<ActivityDetail>('POST', '/activities', b),
  updateActivity: (id: number, b: Record<string, unknown>) => request<ActivityDetail>('PUT', `/activities/${id}`, b),
  cancelActivity: (id: number) => request<void>('DELETE', `/activities/${id}`),
  report: (id: number, b: { reason: string; note: string }) => request<void>('POST', `/activities/${id}/report`, b),
  join: (id: number) => request<ActivityDetail>('POST', `/activities/${id}/join`),
  leave: (id: number) => request<ActivityDetail>('DELETE', `/activities/${id}/join`),
  myActivities: () => request<{ organized: Activity[]; joined: Activity[] }>('GET', '/me/activities'),

  categories: () => request<Category[]>('GET', '/categories'),
  stats: () => request<SiteStats>('GET', '/stats'),
  contact: (b: { name: string; email: string; topic: string; message: string; website?: string }) =>
    request<{ ok: true }>('POST', '/contact', b),
}

export type Category = { key: string; label: string; short: string; hint: string; color: string; colorDark: string; icon: string }
export type SiteStats = { members: number; activities: number; joins: number; categories: number; byCategory: Record<string, number>; contactEmail: string }

/* ---------- Admin ---------- */
export type MailStatus = 'sent' | 'failed' | 'not_configured' | null
export type ModerationEntry = {
  id: number
  admin_name: string
  action: string
  target_type: string
  target_id: number
  target_label: string
  reason: string
  created_at: string
}
export type AdminStats = {
  users: number
  users_week: number
  users_blocked: number
  activities: number
  activities_live: number
  activities_hidden: number
  reports_open: number
  messages_new: number
  categories: number
  emails_sent: number
  emails_unsent: number
  mailConfigured: boolean
  log: ModerationEntry[]
  reports: { id: number; reason: string; created_at: string; activity_id: number; title: string }[]
}
export type AdminUser = {
  id: number
  name: string
  email: string
  city: string
  role: 'user' | 'admin'
  blockedAt: string | null
  blockReason: string
  createdAt: string
  activities: number
  joined: number
  reports: number
}
export type AdminActivity = {
  id: number
  title: string
  category: string
  startsAt: string
  district: string
  status: 'open' | 'cancelled'
  hiddenAt: string | null
  hiddenReason: string
  createdAt: string
  filled: number
  total: number
  owner: { id: number; name: string; email: string; blocked: boolean; official: boolean }
  reports: number
}
export type AdminReport = {
  id: number
  reason: string
  note: string
  createdAt: string
  resolvedAt: string | null
  activity: { id: number; title: string; category: string; hidden: boolean }
  reporter: { id: number; name: string }
  owner: { id: number; name: string; email: string }
}
export type AdminEmail = { id: number; to: string; subject: string; body: string; html: string; status: Exclude<MailStatus, null>; error: string; createdAt: string }
type Done = { ok: true; mail: MailStatus }

const qs = (p: Record<string, string>) => {
  const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v)).toString()
  return s ? `?${s}` : ''
}

export const adminApi = {
  stats: () => request<AdminStats>('GET', '/admin/stats'),
  users: (p: Record<string, string>) => request<AdminUser[]>('GET', `/admin/users${qs(p)}`),
  blockUser: (id: number, reason: string) => request<Done>('POST', `/admin/users/${id}/block`, { reason }),
  unblockUser: (id: number) => request<Done>('POST', `/admin/users/${id}/unblock`, {}),
  deleteUser: (id: number, reason: string) => request<Done>('DELETE', `/admin/users/${id}`, { reason }),
  activities: (p: Record<string, string>) => request<AdminActivity[]>('GET', `/admin/activities${qs(p)}`),
  hideActivity: (id: number, reason: string) => request<Done>('POST', `/admin/activities/${id}/hide`, { reason }),
  unhideActivity: (id: number) => request<Done>('POST', `/admin/activities/${id}/unhide`, {}),
  deleteActivity: (id: number, reason: string) => request<Done>('DELETE', `/admin/activities/${id}`, { reason }),
  reports: (status: string) => request<AdminReport[]>('GET', `/admin/reports${qs({ status })}`),
  resolveReport: (id: number) => request<Done>('POST', `/admin/reports/${id}/resolve`, {}),
  emails: () => request<{ configured: boolean; items: AdminEmail[] }>('GET', '/admin/emails'),
  testEmail: (to?: string) => request<{ ok: true; mail: MailStatus; to: string }>('POST', '/admin/emails/test', to ? { to } : {}),
  log: () => request<ModerationEntry[]>('GET', '/admin/log'),
  categories: () => request<AdminCategory[]>('GET', '/admin/categories'),
  createCategory: (b: CategoryInput) => request<Category>('POST', '/admin/categories', b),
  updateCategory: (key: string, b: CategoryInput) => request<Category>('PUT', `/admin/categories/${key}`, b),
  deleteCategory: (key: string, moveTo?: string) => request<{ ok: true; moved: number }>('DELETE', `/admin/categories/${key}`, { moveTo }),
  messages: (status: string) => request<ContactMessage[]>('GET', `/admin/messages${qs({ status })}`),
  replyMessage: (id: number, text: string) => request<Done>('POST', `/admin/messages/${id}/reply`, { text }),
  archiveMessage: (id: number) => request<Done>('POST', `/admin/messages/${id}/archive`, {}),
  restoreMessage: (id: number) => request<Done>('POST', `/admin/messages/${id}/restore`, {}),
}

export type CategoryInput = Omit<Category, 'key'>
export type AdminCategory = Category & { activities: number; live: number; fans: number }
export type ContactMessage = {
  id: number
  name: string
  email: string
  topic: string
  message: string
  status: 'new' | 'answered' | 'archived'
  reply: string
  repliedBy: string
  repliedAt: string | null
  createdAt: string
  userId: number | null
}
