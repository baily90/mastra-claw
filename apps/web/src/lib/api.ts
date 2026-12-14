import { MastraClient } from '@mastra/client-js'


const TOKEN_KEY = 'mastra-claw-token'
const USER_KEY = 'mastra-claw-user'

export type User = { id: string; email: string; plan?: string }

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || ''
}
export function getUser(): User | null {
  const raw = localStorage.getItem(USER_KEY)
  return raw ? JSON.parse(raw) : null
}
export function setAuth(token: string, user: User) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}
export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

async function post(path: string, body: unknown) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || '请求失败')
  return data
}

export async function getPlans(): Promise<{ free: number; pro: number }> {
  const res = await fetch('/plans')
  const data = await res.json()
  if (!res.ok) throw new Error('获取档位失败')
  return data
}

export async function register(email: string, password: string) {
  return post('/auth/register', { email, password })
}
export async function login(email: string, password: string) {
  return post('/auth/login', { email, password })
}

export function createClient(signal?: AbortSignal): MastraClient {
  return new MastraClient({
    baseUrl: '',
    headers: { Authorization: 'Bearer ' + getToken() },
    ...(signal ? { abortSignal: signal } : {}),
  })
}

export function newThreadId(): string {
  return 't-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

export type Thread = { id: string; title: string; createdAt: string; updatedAt: string }
export type Msg = { role: 'user' | 'assistant'; content: string; attachments?: { name: string; mimeType: string; url: string; text: string; dataUrl?: string; key?: string }[] }

function guessMime(name: string): string {
  const n = name.toLowerCase()
  if (n.endsWith('.pdf')) return 'application/pdf'
  if (n.endsWith('.doc') || n.endsWith('.docx') || n.endsWith('.rtf')) return 'application/msword'
  if (n.endsWith('.ppt') || n.endsWith('.pptx')) return 'application/vnd.ms-powerpoint'
  if (n.endsWith('.xls') || n.endsWith('.xlsx') || n.endsWith('.csv')) return 'text/csv'
  return 'text/plain'
}

// 把存成文本的附件标记解析回结构化附件（图片 URL 直接当缩略图 src）
function parseUserContent(content: string): { text: string; attachments: NonNullable<Msg['attachments']> } {
  const attachments: NonNullable<Msg['attachments']> = []
  const parts = content.split(/【(图片|文件)：/)
  if (parts.length === 1) return { text: content.trim(), attachments }
  const text = parts[0].trim()
  for (let i = 1; i < parts.length; i += 2) {
    const kind = parts[i]
    const body = parts[i + 1] || ''
    const nameEnd = body.indexOf('】')
    const name = nameEnd === -1 ? body.trim() : body.slice(0, nameEnd)
    const after = nameEnd === -1 ? '' : body.slice(nameEnd + 1)
    if (kind === '图片') {
      const lines = after.split('\n').filter(l => l.trim() !== '')
      let url = ''
      let key = ''
      for (const l of lines) {
        const t = l.trim()
        if (t.startsWith('KEY: ')) { key = t.slice(5); break }
        if (t.startsWith('URL: ')) { url = t.slice(5); break }
        if (t.startsWith('http')) { url = t; break }
      }
      attachments.push({ name, mimeType: 'image/*', url, text: '', dataUrl: url, key })
    } else {
      let fileText = after
      if (fileText.startsWith('\n')) fileText = fileText.slice(1)
      attachments.push({ name, mimeType: guessMime(name), url: '', text: fileText.trim() })
    }
  }
  return { text, attachments }
}

function extractText(content: any): string {
  if (typeof content === 'string') return content
  if (content && typeof content.content === 'string') return content.content
  if (content && Array.isArray(content.parts)) {
    return content.parts.map((p: any) => p?.text || '').join('')
  }
  return ''
}

export async function listThreads(): Promise<Thread[]> {
  const client = createClient()
  const res: any = await client.listMemoryThreads()
  return (res?.threads || []).map((t: any) => ({
    id: t.id,
    title: t.title || '新对话',
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  }))
}

export async function getFileUrl(key: string): Promise<string> {
  const res = await fetch('/files/' + encodeURIComponent(key) + '/url', {
    headers: { Authorization: 'Bearer ' + getToken() },
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || '获取地址失败')
  return data.url
}

export async function listMessages(threadId: string): Promise<Msg[]> {
  const client = createClient()
  const res: any = await client.listThreadMessages(threadId)
  const msgs: Msg[] = (res?.messages || []).map((m: any) => {
    if (m.role === 'user') {
      const parsed = parseUserContent(extractText(m.content))
      return { role: 'user', content: parsed.text, attachments: parsed.attachments }
    }
    return { role: 'assistant', content: extractText(m.content) }
  })
  // 私有 bucket：历史图片按 key 动态换新的 presigned URL（24h），保证永久可访问
  await Promise.all(
    msgs.flatMap(m => (m.attachments || []).map(async a => {
      if (a.key) {
        try { const u = await getFileUrl(a.key); a.url = u; a.dataUrl = u } catch { /* 保留旧值 */ }
      }
    })),
  )
  return msgs
}

export async function uploadFile(file: File): Promise<{ url: string; key: string; filename: string; mimeType: string; size: number; text: string }> {
  const form = new FormData()
  form.append('file', file)
  const res = await fetch('/files', { method: 'POST', body: form, headers: { Authorization: 'Bearer ' + getToken() } })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || '上传失败')
  return data
}

export async function renameThread(threadId: string, title: string) {
  const client = createClient()
  const thread = client.getMemoryThread({ threadId, agentId: 'claw' })
  await thread.update({ title, agentId: 'claw' })
}

export async function deleteThread(threadId: string) {
  const client = createClient()
  const thread = client.getMemoryThread({ threadId, agentId: 'claw' })
  await thread.delete({ agentId: 'claw' })
}
