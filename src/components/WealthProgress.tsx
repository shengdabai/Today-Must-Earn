import type { AppSnapshot } from '../lib/types'
import { pct, shortMoney } from '../lib/format'

const MAX_DISPLAY_DREAMS = 12

// 财富进度条:用「生涯累计赚到的钱」对照梦想目标(跨天累积,不每天归零)。
export function WealthProgress({
  snapshot,
  onOpenSettings,
}: {
  snapshot: AppSnapshot
  onOpenSettings?: () => void
}) {
  const { config, earnings } = snapshot
  const earned = earnings.lifetimeTotal
  const validDreams = config.dreams.filter((d) => d.name.trim().length > 0 && d.price > 0)
  const visibleDreams = validDreams.slice(0, MAX_DISPLAY_DREAMS)

  return (
    <div className="card">
      <h3>💰 财富进度条 · 梦想还有多远</h3>
      {visibleDreams.length === 0 ? (
        <div className="empty-state" data-state="empty">
          <p className="text-sm">暂无有效梦想目标（空状态）。</p>
          <p className="muted text-xs mt-1">
            先去设置一个保守现金流里程碑或梦想金额，进度条才会开始追踪。
          </p>
          {onOpenSettings && (
            <button type="button" className="btn ghost mt-2" onClick={onOpenSettings}>
              去设置目标
            </button>
          )}
        </div>
      ) : (
        <>
          {visibleDreams.map((d, idx) => {
            const p = pct(earned, d.price)
            return (
              <div className="dream" key={`${d.name}-${idx}`}>
                <div className="dream-top">
                  <span className="dream-name">
                    {d.emoji} {d.name}
                  </span>
                  <span className="dream-pct money">{p.toFixed(p < 1 ? 3 : 1)}%</span>
                </div>
                <div className="bar">
                  <i style={{ width: `${Math.max(p, 0.5)}%` }} />
                </div>
                <div className="muted text-xs mt-1">
                  累计已赚 {shortMoney(earned, config.currency)} / 目标{' '}
                  {shortMoney(d.price, config.currency)}
                </div>
              </div>
            )
          })}
          {validDreams.length > MAX_DISPLAY_DREAMS && (
            <div className="muted text-xs mt-1">
              仅展示前 {MAX_DISPLAY_DREAMS} 项（上限 limit={MAX_DISPLAY_DREAMS}）
            </div>
          )}
        </>
      )}
    </div>
  )
}
