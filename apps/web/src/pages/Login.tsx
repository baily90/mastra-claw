import { useState } from 'react'
import { register, login, setAuth } from '../lib/api'

export default function Login({ onAuthed }: { onAuthed: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const fn = mode === 'login' ? login : register
      const data = await fn(email, password)
      setAuth(data.token, data.user)
      onAuthed()
    } catch (err) {
      setError(err instanceof Error ? err.message : '出错了')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="logo"><span className="mark">M</span> mastra-claw</div>
        <p className="sub">{mode === 'login' ? '登录你的账号' : '创建一个新账号'}</p>
        <div className="auth-error">{error}</div>
        <div className="field">
          <label>邮箱</label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" required autoFocus />
        </div>
        <div className="field">
          <label>密码</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="至少 6 位" required minLength={6} />
        </div>
        <button className="btn btn-primary" disabled={loading}>
          {loading ? '处理中…' : mode === 'login' ? '登录' : '注册'}
        </button>
        <div className="auth-switch">
          {mode === 'login' ? '还没有账号？' : '已有账号？'}
          <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
            {mode === 'login' ? '去注册' : '去登录'}
          </button>
        </div>
      </form>
    </div>
  )
}
