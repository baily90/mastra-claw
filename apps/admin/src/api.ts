const TOKEN_KEY = 'mastra-admin-token'

export function getToken() { return localStorage.getItem(TOKEN_KEY) || '' }
export function setToken(t: string) { localStorage.setItem(TOKEN_KEY, t) }
export function clearToken() { localStorage.removeItem(TOKEN_KEY) }

export type AdminUser = {
  id: string; email: string; name: string | null; plan: string;
  dailyTokenLimit: number; usedTokensToday: number; quotaDate: string;
  banned: boolean; isWhitelisted: boolean; createdAt: string
}

async function request(path: string, opts: RequestInit = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getToken(), ...(opts.headers || {}) },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || data.error || '请求失败')
  return data
}

export async function login(email: string, password: string) {
  const res = await fetch('/admin/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || data.error || '登录失败')
  return data
}

export const listUsers = () => request('/admin/users')
export const updateUser = (id: string, data: Record<string, unknown>) =>
  request('/admin/users/' + id, { method: 'PATCH', body: JSON.stringify(data) })
export const listPlans = () => request('/admin/plans')
export const updatePlans = (data: { free: number; pro: number }) =>
  request('/admin/plans', { method: 'PUT', body: JSON.stringify(data) })

export type UsageItem = { email: string; totalTokens: number; days: { day: string; tokens: number }[] }
export const listUsage = () => request('/admin/usage')
