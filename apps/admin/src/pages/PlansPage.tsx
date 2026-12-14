import { useEffect, useState } from 'react'
import { listPlans, updatePlans } from '../api'

export default function PlansPage() {
  const [free, setFree] = useState(3)
  const [pro, setPro] = useState(100)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    listPlans().then(p => { setFree(p.free); setPro(p.pro) }).catch(() => {})
  }, [])

  async function save() {
    setSaving(true); setMsg('')
    try {
      const p = await updatePlans({ free, pro })
      setFree(p.free); setPro(p.pro)
      setMsg('已保存')
    } catch (e) {
      setMsg('保存失败：' + (e instanceof Error ? e.message : String(e)))
    } finally { setSaving(false) }
  }

  return (
    <div className="page">
      <div className="page-head"><h2>配额配置</h2></div>
      <p className="hint">设置各档位每天可消耗的 token 额度。新注册用户默认 free 档。</p>
      <div className="form">
        <label>free 档 · 每日 token 额度
          <input type="number" min={0} value={free} onChange={e => setFree(Number(e.target.value))} />
        </label>
        <label>pro 档 · 每日 token 额度
          <input type="number" min={0} value={pro} onChange={e => setPro(Number(e.target.value))} />
        </label>
        <div className="form-actions">
          <button className="btn" onClick={save} disabled={saving}>{saving ? '保存中…' : '保存'}</button>
          {msg && <span className="msg">{msg}</span>}
        </div>
      </div>
    </div>
  )
}
