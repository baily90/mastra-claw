import { useState } from 'react'

type Props = {
  plans: { free: number; pro: number }
  currentPlan: string
  onClose: () => void
  onSubscribe: (plan: string) => void
}

export default function UpgradeModal({ plans, currentPlan, onClose, onSubscribe }: Props) {
  const [selected, setSelected] = useState<'free' | 'pro'>('pro')

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="upgrade-modal" onClick={e => e.stopPropagation()}>
        <div className="um-head">
          <div className="um-title">今日额度已用完</div>
          <div className="um-sub">升级到 Pro，解锁更多对话与全部模型</div>
        </div>

        <div className="um-plans">
          <button className={'um-plan' + (selected === 'free' ? ' selected' : '')} onClick={() => setSelected('free')}>
            <div className="um-plan-name">Free {currentPlan === 'free' && <span className="um-plan-tag">当前</span>}</div>
            <div className="um-plan-limit">{plans.free} token/天</div>
            <div className="um-plan-desc">基础模型</div>
          </button>
          <button className={'um-plan' + (selected === 'pro' ? ' selected' : '')} onClick={() => setSelected('pro')}>
            <div className="um-plan-name">Pro</div>
            <div className="um-plan-limit">{plans.pro} token/天</div>
            <div className="um-plan-desc">全部模型</div>
          </button>
        </div>

        <div className="um-actions">
          <button className="um-close" onClick={onClose}>关闭</button>
          <button className="um-subscribe" onClick={() => onSubscribe(selected)}>订阅</button>
        </div>
      </div>
    </div>
  )
}
