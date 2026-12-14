import { useEffect, useState } from 'react'
import UsersPage from './pages/UsersPage'
import PlansPage from './pages/PlansPage'
import UsagePage from './pages/UsagePage'
import { getToken, setToken, clearToken, login } from './api'

type MenuKey = 'users' | 'plans' | 'usage'
const MENU: { key: MenuKey; label: string }[] = [
  { key: 'users', label: '用户管理' },
  { key: 'plans', label: '配额配置' },
  { key: 'usage', label: '用量看板' },
]

// 菜单路由：用 URL hash 记录当前页，刷新/前进后退都能保留
function menuFromHash(): MenuKey {
  const h = window.location.hash.replace(/^#\/?/, '')
  return h === 'plans' || h === 'usage' || h === 'users' ? h : 'users'
}

export default function App() {
  const [token, setTokenState] = useState(getToken)
  const [active, setActive] = useState<MenuKey>(menuFromHash)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  async function doLogin(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    try {
      const data = await login(email, password)
      setToken(data.token)
      setTokenState(data.token)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  function doLogout() { clearToken(); setTokenState('') }

  useEffect(() => {
    const onHash = () => setActive(menuFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  if (!token) {
    return (
      <div className="login-wrap">
        <form className="login-card" onSubmit={doLogin}>
          <h1>mastra-claw 管理后台</h1>
          <input value={email} onChange={e => setEmail(e.target.value)} placeholder="管理员邮箱" autoFocus />
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="密码" />
          {error && <div className="err">{error}</div>}
          <button type="submit">登录</button>
        </form>
      </div>
    )
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="logo"><span className="mark">M</span> mastra-claw 管理台</div>
        <nav className="menu">
          {MENU.map(m => (
            <button key={m.key} className={'menu-item' + (active === m.key ? ' active' : '')} onClick={() => { window.location.hash = '/' + m.key }}>
              {m.label}
            </button>
          ))}
        </nav>
        <button className="logout" onClick={doLogout}>退出登录</button>
      </aside>
      <main className="content">
        {active === 'users' ? <UsersPage /> : active === 'plans' ? <PlansPage /> : <UsagePage />}
      </main>
    </div>
  )
}
