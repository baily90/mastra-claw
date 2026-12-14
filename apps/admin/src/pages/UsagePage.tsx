import { useEffect, useState } from 'react'
import { listUsage, type UsageItem } from '../api'

export default function UsagePage() {
  const [usage, setUsage] = useState<UsageItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true); setError('')
    try { setUsage((await listUsage()).usage) }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  return (
    <div className="page">
      <div className="page-head">
        <h2>用量看板</h2>
        <button className="btn" onClick={load} disabled={loading}>{loading ? '加载中…' : '刷新'}</button>
      </div>
      <p className="hint">近 7 天各用户的 token 消耗（tracing 精确统计：输入 + 输出）。</p>
      {error && <div className="err">{error}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>邮箱</th><th>近7天 token</th><th>每日明细</th></tr></thead>
          <tbody>
            {usage.map(u => (
              <tr key={u.email}>
                <td>{u.email}</td>
                <td>{u.totalTokens.toLocaleString()}</td>
                <td className="dim">{u.days.map(d => d.day.slice(5) + ': ' + d.tokens.toLocaleString()).join(' · ')}</td>
              </tr>
            ))}
            {usage.length === 0 && <tr><td colSpan={3} className="empty">暂无用量数据</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
