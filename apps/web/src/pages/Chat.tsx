import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { createClient, getUser, clearAuth, getToken, getPlans, newThreadId, listThreads, listMessages, renameThread, deleteThread, uploadFile } from '../lib/api'
import Markdown from '../components/Markdown'
import UpgradeModal from '../components/UpgradeModal'
import type { Thread } from '../lib/api'

function getThreadFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('thread')
}
function setThreadInUrl(id: string | null) {
  const url = id ? '?thread=' + encodeURIComponent(id) : window.location.pathname
  window.history.pushState(null, '', url)
}

type Msg = { role: 'user' | 'assistant'; content: string; attachments?: { name: string; mimeType: string; text: string; url: string; dataUrl?: string; key?: string }[] }

function fileIcon(mimeType: string, name: string): string {
  if (mimeType.startsWith('image/')) return '🖼️'
  if (/\.(pdf)$/i.test(name)) return '📕'
  if (/\.(docx?|rtf)$/i.test(name)) return '📘'
  if (/\.(pptx?)$/i.test(name)) return '📊'
  if (/\.(xlsx?|csv)$/i.test(name)) return '📗'
  if (/\.(txt|md|json|js|ts|py|java|go|rs)$/i.test(name)) return '📝'
  return '📄'
}

function serializeForAgent(m: Msg, index: number): { role: 'user' | 'assistant'; content: string; id: string } {
  const id = 'msg-' + index + '-' + Math.random().toString(36).slice(2, 6)
  if (m.role === 'assistant' || !m.attachments?.length) return { id, role: m.role, content: m.content }
  const parts = m.attachments.map(a => {
    if (a.mimeType.startsWith('image/')) return '【图片：' + a.name + '】\nKEY: ' + (a.key || a.url)
    return '【文件：' + a.name + '】\n' + (a.text || '(空)')
  })
  return { id, role: m.role, content: [m.content, parts.join('\n\n')].filter(Boolean).join('\n\n') }
}

type Step = { id: string; toolName: string; label: string; detail: string; status: 'running' | 'done' }

type Attach = { id: string; name: string; mimeType: string; size: number; text: string; url: string; dataUrl?: string; uploading: boolean; key?: string }

const TOOL_LABELS: Record<string, string> = {
  'mastra_workspace_read_file': '读取文件',
  'mastra_workspace_write_file': '写入文件',
  'mastra_workspace_edit_file': '编辑文件',
  'mastra_workspace_list_files': '列出文件',
  'mastra_workspace_delete': '删除文件',
  'mastra_workspace_file_stat': '查看文件信息',
  'mastra_workspace_mkdir': '创建目录',
  'mastra_workspace_grep': '搜索内容',
  'mastra_workspace_execute_command': '执行命令',
  'mastra_workspace_get_process_output': '读取进程输出',
  'mastra_workspace_kill_process': '结束进程',
  'fetch_url': '抓取网页',
  'render_page': '渲染页面',
  'serve_preview': '启动预览',
  'ask_user': '询问用户',
}
function toolLabel(name: string) { return TOOL_LABELS[name] || name }
function isQuotaError(err: any): boolean {
  if (!err) return false
  const status = err.status || err.statusCode || err.response?.status
  if (status === 429) return true
  const msg = String(err.message || err.statusText || '') + String(err.response?.body || '')
  return /QUOTA_EXCEEDED|额度已用完|429/.test(msg)
}

function toolDetail(args: any): string {
  const a = args || {}
  if (a.command) return String(a.command).slice(0, 80)
  if (a.path) return String(a.path).slice(0, 80)
  if (a.url) return String(a.url).slice(0, 80)
  if (a.pattern) return String(a.pattern).slice(0, 80)
  if (a.directory) return String(a.directory).slice(0, 80)
  return ''
}

function groupThreads(threads: Thread[]): { label: string; threads: Thread[] }[] {
  const now = Date.now()
  const day = 86400000
  function bucket(createdAt: string): string {
    const age = now - new Date(createdAt).getTime()
    if (age < day) return '今天'
    if (age < 2 * day) return '昨天'
    if (age < 3 * day) return '3天前'
    if (age < 7 * day) return '1周前'
    if (age < 30 * day) return '1月前'
    if (age < 90 * day) return '3个月前'
    return '更早'
  }
  const order = ['今天', '昨天', '3天前', '1周前', '1月前', '3个月前', '更早']
  const map: Record<string, Thread[]> = {}
  for (const t of threads) {
    const b = bucket(t.createdAt)
    ;(map[b] ||= []).push(t)
  }
  return order.filter(b => map[b]?.length).map(b => ({ label: b, threads: map[b] }))
}

export default function Chat({ onLogout, theme, onToggleTheme }: { onLogout: () => void; theme: string; onToggleTheme: () => void }) {
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [threadId, setThreadId] = useState<string>(() => getThreadFromUrl() || newThreadId())
  const [threads, setThreads] = useState<Thread[]>([])
  const [menuId, setMenuId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [confirm, setConfirm] = useState<null | { kind: 'logout' } | { kind: 'delete'; threadId: string }>(null)
  const [steps, setSteps] = useState<Step[]>([])
  const [expanded, setExpanded] = useState(false)
  const [attachments, setAttachments] = useState<Attach[]>([])
  const [dragging, setDragging] = useState(false)
  const [notice, setNotice] = useState('')
  const [upgradeOpen, setUpgradeOpen] = useState(false)
  const [plans, setPlans] = useState({ free: 3, pro: 100 })
  const fileInputRef = useRef<HTMLInputElement>(null)
  const user = getUser()
  const bottomRef = useRef<HTMLDivElement>(null)
  const jumpToBottomRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)

  async function refreshThreads() {
    try { setThreads(await listThreads()) } catch { /* ignore */ }
  }

  // 加载历史消息：标记需要「瞬时跳底」，避免刷新后出现从上往下滚的动画
  function applyLoaded(msgs: Msg[]) {
    jumpToBottomRef.current = true
    setMessages(msgs)
  }

  useEffect(() => {
    refreshThreads()
    const t = getThreadFromUrl()
    if (t) listMessages(t).then(applyLoaded).catch(() => {})
    getPlans().then(setPlans).catch(() => {})
  }, [])

  useEffect(() => {
    const onPop = () => {
      const t = getThreadFromUrl()
      if (t) {
        setThreadId(t)
        listMessages(t).then(applyLoaded).catch(() => {})
      } else {
        setThreadId(newThreadId())
        setMessages([])
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  // 刷新/切换会话：瞬时定位到底部（无动画）；发送/流式输出：平滑跟随
  useLayoutEffect(() => {
    const el = bottomRef.current
    if (!el) return
    if (jumpToBottomRef.current) {
      jumpToBottomRef.current = false
      el.scrollIntoView({ block: 'end' })
    } else {
      el.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [messages])
  useEffect(() => {
    if (!menuId) return
    const close = () => setMenuId(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [menuId])

  async function addFiles(files: File[]) {
    for (const f of files) {
      const id = Math.random().toString(36).slice(2)
      let dataUrl: string | undefined
      if (f.type.startsWith('image/')) {
        dataUrl = await new Promise<string>(r => { const fr = new FileReader(); fr.onload = () => r(fr.result as string); fr.readAsDataURL(f) })
      }
      setAttachments(prev => [...prev, { id, name: f.name, mimeType: f.type, size: f.size, text: '', url: '', dataUrl, uploading: true }])
      try {
        const res = await uploadFile(f)
        setAttachments(prev => prev.map(a => a.id === id ? { ...a, text: res.text, url: res.url, key: res.key, uploading: false } : a))
      } catch (err) {
        setAttachments(prev => prev.map(a => a.id === id ? { ...a, text: '[上传/解析失败]', uploading: false } : a))
      }
    }
  }

  function removeAttach(id: string) {
    setAttachments(prev => prev.filter(a => a.id !== id))
  }

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.length) addFiles(Array.from(e.target.files))
    e.target.value = ''
  }

  function onPaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items
    if (!items) return
    const files: File[] = []
    for (const it of items) {
      if (it.kind === 'file') { const f = it.getAsFile(); if (f) files.push(f) }
    }
    if (files.length) { e.preventDefault(); addFiles(files) }
  }

  async function send() {
    const text = input.trim()
    if ((!text && attachments.length === 0) || loading || !user) return
    if (attachments.some(a => a.uploading)) return
    // 配额预检：估算 token 检查是否超限（真正扣减在 agent middleware）
    try {
      const inputChars = text.length + attachments.reduce((s, a) => s + (a.text?.length || 0), 0)
      const estTokens = Math.ceil(inputChars / 4) + 1000
      const q = await fetch('/quota/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getToken() },
        body: JSON.stringify({ tokens: estTokens }),
      })
      if (q.ok) {
        const d = await q.json().catch(() => ({}))
        if (d.allowed === false) { setUpgradeOpen(true); return }
        setNotice('')
      } else {
        setNotice('配额检查失败，请重试'); return
      }
    } catch { /* 网络异常不阻断发送 */ }
    const existingTitle = threads.find(t => t.id === threadId)?.title
    const isFirstMsg = !existingTitle || existingTitle === '新会话'
    const titleSource = text || attachments[0]?.name || '对话'
    const title = titleSource.replace(/\s+/g, ' ').trim().slice(0, 40)
    setInput('')
    const userMsg: Msg = {
      role: 'user',
      content: text,
      attachments: attachments.map(a => ({ name: a.name, mimeType: a.mimeType, text: a.text, url: a.url, dataUrl: a.dataUrl, key: a.key })),
    }
    setAttachments([])
    const displayHistory: Msg[] = [...messages, userMsg]
    setMessages([...displayHistory, { role: 'assistant', content: '' }])
    // 发给 agent 时再序列化成完整文本（含文件正文）
    const agentHistory = displayHistory.map(serializeForAgent)
    setSteps([])
    setExpanded(false)
    // 确定性标题：用首条消息截断，瞬间出、前后端一致
    const nowIso = new Date().toISOString()
    setThreads(prev => {
      const idx = prev.findIndex(t => t.id === threadId)
      if (idx >= 0) {
        if (prev[idx].title && prev[idx].title !== '新会话') return prev
        const next = [...prev]
        next[idx] = { ...prev[idx], title }
        return next
      }
      return [{ id: threadId, title, createdAt: nowIso, updatedAt: nowIso }, ...prev]
    })
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    try {
      const client = createClient(controller.signal)
      const agent = client.getAgent('claw')
      const stream = await agent.stream(agentHistory, { memory: { resource: user.id, thread: threadId } })
      let acc = ''
      await stream.processDataStream({
        onChunk: (chunk: any) => {
          const t = chunk?.type
          const p = chunk?.payload || {}
          if (t === 'text-delta') {
            acc += p.text || ''
            setMessages(prev => {
              const next = [...prev]
              next[next.length - 1] = { role: 'assistant', content: acc }
              return next
            })
          } else if (t === 'tool-call') {
            const id = p.toolCallId || chunk.toolCallId || Math.random().toString(36).slice(2)
            const name = p.toolName || chunk.toolName || ''
            const args = p.args || p.input || chunk.args
            setSteps(prev => [...prev, { id, toolName: name, label: toolLabel(name), detail: toolDetail(args), status: 'running' }])
          } else if (t === 'tool-result') {
            const id = p.toolCallId || chunk.toolCallId
            if (id) setSteps(prev => prev.map(s => s.id === id ? { ...s, status: 'done' } : s))
          }
        },
      })
      setMessages(prev => {
        const next = [...prev]
        next[next.length - 1] = { role: 'assistant', content: acc }
        return next
      })
    } catch (err) {
      if (!controller.signal.aborted) {
        if (isQuotaError(err)) {
          setMessages(prev => prev.slice(0, -1))
          setUpgradeOpen(true)
        } else {
          setMessages(prev => {
            const next = [...prev]
            next[next.length - 1] = { role: 'assistant', content: '出错了：' + (err instanceof Error ? err.message : String(err)) }
            return next
          })
        }
      }
    } finally {
      setLoading(false)
      abortRef.current = null
      setThreadInUrl(threadId)
      if (isFirstMsg) {
        // 首条消息：同步持久化确定性标题，不依赖异步 LLM
        renameThread(threadId, title).then(() => refreshThreads()).catch(() => {})
      } else {
        refreshThreads()
      }
    }
  }

  function stop() {
    abortRef.current?.abort()
  }

  async function openThread(id: string) {
    setThreadId(id)
    setThreadInUrl(id)
    setMessages([])
    try { applyLoaded(await listMessages(id)) } catch { /* ignore */ }
  }

  function newChat() {
    setThreadId(newThreadId())
    setThreadInUrl(null)
    setMessages([])
  }

  function startRename(t: Thread) {
    setMenuId(null)
    setEditingId(t.id)
    setEditValue(t.title)
  }

  function commitRename() {
    const t = threads.find(x => x.id === editingId)
    const newTitle = editValue.trim()
    if (t && newTitle && newTitle !== t.title) {
      renameThread(t.id, newTitle).then(() => refreshThreads())
    }
    setEditingId(null)
  }

  async function doDelete(targetId: string) {
    setConfirm(null)
    setMenuId(null)
    try { await deleteThread(targetId) } catch { /* ignore */ }
    if (targetId === threadId) newChat()
    refreshThreads()
  }

  function logout() { clearAuth(); onLogout() }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  const currentTitle = threads.find(t => t.id === threadId)?.title

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-logo"><span className="mark">M</span> mastra-claw</div>

        <button className="new-chat" onClick={newChat}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          新建对话
        </button>

        <div className="thread-list">
          {threads.length === 0 ? (
            <div className="thread-empty">暂无会话</div>
          ) : (
            groupThreads(threads).map(g => (
              <div key={g.label} className="thread-group">
                <div className="group-label">{g.label}</div>
                {g.threads.map(t => (
                  editingId === t.id ? (
                    <input
                      key={t.id}
                      className="thread-edit-input"
                      value={editValue}
                      autoFocus
                      onChange={e => setEditValue(e.target.value)}
                      onBlur={commitRename}
                      onKeyDown={e => {
                        if (e.key === 'Enter') { e.preventDefault(); commitRename() }
                        if (e.key === 'Escape') setEditingId(null)
                      }}
                    />
                  ) : (
                    <div key={t.id} className={'thread-row' + (t.id === threadId ? ' active' : '')}>
                      <button className="thread-item" onClick={() => openThread(t.id)} title={t.title}>{t.title}</button>
                      <button className="thread-more" onClick={e => { e.stopPropagation(); setMenuId(menuId === t.id ? null : t.id) }}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
                      </button>
                      {menuId === t.id && (
                        <div className="thread-menu" onClick={e => e.stopPropagation()}>
                          <button onClick={() => startRename(t)}>重命名</button>
                          <button className="danger" onClick={() => setConfirm({ kind: 'delete', threadId: t.id })}>删除</button>
                        </div>
                      )}
                    </div>
                  )
                ))}
              </div>
            ))
          )}
        </div>

        <div className="sidebar-user">
          <div className="user-avatar">{user?.email?.charAt(0).toUpperCase() || 'U'}</div>
          <div className="user-info">
            <div className="user-email">{user?.email}</div>
            <div className="plan-line">
              <span className="plan-name">{user?.plan === 'pro' ? 'Pro' : 'Free'}</span>
              {user?.plan !== 'pro' && <button className="upgrade-badge" onClick={() => setUpgradeOpen(true)}>升级</button>}
            </div>
          </div>
          <button className="logout-btn" title="退出登录" onClick={() => setConfirm({ kind: 'logout' })}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
          </button>
        </div>
      </aside>

      <div className={'main' + (messages.length === 0 && !loading ? ' centered' : '')}>
        <header className="chat-header">
          <div className="header-title">{currentTitle || '新对话'}</div>
          <button className="theme-toggle" onClick={onToggleTheme} title={theme === 'dark' ? '切换到明亮模式' : '切换到暗黑模式'}>
            {theme === 'dark' ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>
            )}
          </button>
        </header>

        <div className="chat-body">
          {messages.length === 0 && !loading ? (
            <div className="empty">
              <div>
                <h2>你好，我是 Claw</h2>
                <p>我能读写文件、执行命令、抓取网页，还能记住你。开始聊聊吧。</p>
              </div>
            </div>
          ) : (
            messages.map((m, i) => (
              <div key={i} className={'msg-row ' + m.role}>
                <div className={'msg-bubble' + (m.role === 'assistant' ? ' md' : '')}>
                  {m.role === 'assistant' ? (
                    <Markdown>{m.content}</Markdown>
                  ) : (
                    <>
                      {m.content && <div>{m.content}</div>}
                      {m.attachments?.map((a, j) => (
                        a.mimeType.startsWith('image/') && a.dataUrl ? (
                          <img key={j} src={a.dataUrl} className="msg-image" alt={a.name} />
                        ) : (
                          <div key={j} className="msg-attach">{fileIcon(a.mimeType, a.name)} {a.name}</div>
                        )
                      ))}
                    </>
                  )}
                </div>
              </div>
            ))
          )}
          {loading && steps.length > 0 && (
            <div className="working-line">
              <span className="pulse-dot" />
              <span className="wl-label">{steps[steps.length - 1].label}</span>
              {steps[steps.length - 1].detail && <span className="wl-detail">{steps[steps.length - 1].detail}</span>}
            </div>
          )}
          {!loading && steps.length > 0 && (expanded ? (
            <div className="steps-detail">
              <button className="steps-detail-head" onClick={() => setExpanded(false)}>
                <span>▾</span> 收起执行过程
              </button>
              {steps.map(s => (
                <div key={s.id} className="step done" title={s.detail || s.label}>
                  <span className="step-status">✓</span>
                  <span className="step-label">{s.label}</span>
                  {s.detail && <span className="step-detail">{s.detail}</span>}
                </div>
              ))}
            </div>
          ) : (
            <button className="steps-capsule" onClick={() => setExpanded(true)} title="点击查看执行过程">
              <span>✓</span>
              <span>{steps.map(s => s.label).join(' · ')}</span>
              <span className="chevron">▸</span>
            </button>
          ))}
          {loading && !messages[messages.length - 1]?.content && steps.length === 0 && (
            <div className="msg-row assistant">
              <div className="msg-bubble thinking">思考中…</div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="chat-input-wrap">
          {messages.length === 0 && !loading && (
            <div className="empty-greet">
              <h2>你好，我是 Claw</h2>
              <p>我能读写文件、执行命令、抓取网页，还能记住你。开始聊聊吧。</p>
            </div>
          )}
          {notice && <div className="quota-notice">{notice}</div>}
          <div className={'input-box' + (dragging ? ' dragging' : '')} onDragOver={e => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) addFiles(Array.from(e.dataTransfer.files)) }}>
            {dragging && <div className="drop-hint">松开以添加文件</div>}
            {attachments.length > 0 && (
              <div className="attach-list">
                {attachments.map(a => (
                  <div key={a.id} className="attach-chip">
                    {a.dataUrl ? <img src={a.dataUrl} className="attach-thumb" alt="" /> : <span className="attach-icon">{fileIcon(a.mimeType, a.name)}</span>}
                    <span className="attach-name">{a.name}</span>
                    {a.uploading && <span className="attach-loading">解析中…</span>}
                    <button className="attach-remove" onClick={() => removeAttach(a.id)} title="移除">×</button>
                  </div>
                ))}
              </div>
            )}
            <textarea className="input-textarea" value={input} onChange={e => { setInput(e.target.value); setNotice('') }} onKeyDown={onKeyDown} onPaste={onPaste} placeholder="输入消息，Enter 发送，Shift+Enter 换行" rows={1} />
            <div className="input-toolbar">
              <button className="tool-btn" onClick={() => fileInputRef.current?.click()} title="添加附件">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
              </button>
              <input ref={fileInputRef} type="file" multiple hidden onChange={onFileChange} />
              {loading ? (
                <button className="tool-btn stop-btn" onClick={stop} title="停止生成">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>
                </button>
              ) : (
                <button className="tool-btn send-btn" onClick={send} disabled={(!input.trim() && attachments.length === 0) || attachments.some(a => a.uploading)} title="发送">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 7-7 7 7" /><path d="M12 19V5" /></svg>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {upgradeOpen && (
        <UpgradeModal plans={plans} currentPlan={user?.plan || 'free'} onClose={() => setUpgradeOpen(false)} onSubscribe={() => {}} />
      )}

      {confirm && (
        <div className="modal-overlay" onClick={() => setConfirm(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-title">{confirm.kind === 'logout' ? '退出登录' : '删除会话'}</div>
            <div className="modal-body">{confirm.kind === 'logout' ? '是否确认退出？' : '删除后无法恢复，是否确认删除该会话？'}</div>
            <div className="modal-actions">
              <button className="btn-sm" onClick={() => setConfirm(null)}>取消</button>
              <button className="btn-sm danger" onClick={() => confirm.kind === 'logout' ? logout() : doDelete(confirm.threadId)}>确认</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
