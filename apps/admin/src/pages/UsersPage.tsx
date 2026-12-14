import { useEffect, useState } from 'react'
import { listUsers, updateUser, type AdminUser } from '../api'

export default function UsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true); setError('')
    try { setUsers((await listUsers()).users) }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  async function toggle(id: string, key: 'banned' | 'isWhitelisted', val: boolean) {
    setError('')
    try { setUsers((await updateUser(id, { [key]: val })).users) }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>用户管理</h2>
        <button className="btn" onClick={load} disabled={loading}>{loading ? '加载中…' : '刷新'}</button>
      </div>
      {error && <div className="err">{error}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>邮箱</th><th>档位</th><th>配额(token/天)</th><th>今日已用</th>
              <th>白名单</th><th>状态</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id} className={u.banned ? 'row-banned' : ''}>
                <td>{u.email}</td>
                <td>{u.plan}</td>
                <td>{u.dailyTokenLimit}</td>
                <td>{u.usedTokensToday}</td>
                <td>{u.isWhitelisted ? '✅ 是' : '—'}</td>
                <td><span className={'status' + (u.banned ? ' banned' : ' ok')}>{u.banned ? '已禁用' : '正常'}</span></td>
                <td className="ops">
                  <button className="btn-sm" onClick={() => toggle(u.id, 'isWhitelisted', !u.isWhitelisted)}>
                    {u.isWhitelisted ? '取消白名单' : '设白名单'}
                  </button>
                  <button className={'btn-sm ' + (u.banned ? 'ok' : 'danger')} onClick={() => toggle(u.id, 'banned', !u.banned)}>
                    {u.banned ? '启用' : '禁用'}
                  </button>
                </td>
              </tr>
            ))}
            {users.length === 0 && <tr><td colSpan={7} className="empty">暂无用户</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
