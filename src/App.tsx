import { useEffect, useState } from 'react'
import { useAppState } from './hooks/useAppState'
import { MoneyCounter } from './components/MoneyCounter'
import { RoastBanner } from './components/RoastBanner'
import { FutureSelf } from './components/FutureSelf'
import { WealthProgress } from './components/WealthProgress'
import { LifeSimulator } from './components/LifeSimulator'
import { Achievements } from './components/Achievements'
import { MemeWall } from './components/MemeWall'
import { Settings } from './components/Settings'
import { EarningsCardModal } from './components/EarningsCardModal'
import { ACHIEVEMENTS } from './data/achievements'
import type { Config, FishStatus } from './lib/types'

const STATUS_LABEL: Record<FishStatus, string> = {
  working: '🔥 正在赚钱',
  idle: '💤 发呆/离开',
  entertainment: '🐟 在娱乐网站摸鱼',
  switching: '🌀 假装很忙(疯狂切屏)',
}

export default function App() {
  const { snapshot, fish, achievementId, clearAchievement, isLoading, loadError } = useAppState()
  const [showSettings, setShowSettings] = useState(false)
  const [showShareCard, setShowShareCard] = useState(false)
  const [storageError, setStorageError] = useState<string | null>(null)
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  )

  // 监听离线状态（离线时本地计时与战报照常工作，仅提示远端 AI 吐槽自动回退本地）
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
    const onOnline = () => setIsOffline(false)
    const onOffline = () => setIsOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  // 成就解锁 toast：自动定时关闭 + Escape 键关闭
  useEffect(() => {
    if (!achievementId) return
    const timer = setTimeout(clearAchievement, 6000)
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') clearAchievement()
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', handleKeyDown)
    }
    return () => {
      clearTimeout(timer)
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', handleKeyDown)
      }
    }
  }, [achievementId, clearAchievement])

  if (loadError) {
    return (
      <div className="floating drag" role="alert">
        <div className="label danger">初始化失败</div>
        <div className="text-sm mt-2">{loadError}</div>
        <button
          type="button"
          className="btn no-drag mt-2"
          onClick={() => window.location.reload()}
        >
          重试加载
        </button>
      </div>
    )
  }

  if (isLoading || !snapshot) {
    return (
      <div className="floating drag" aria-busy="true" data-state="loading">
        <div className="label">正在加载…</div>
        <div className="amount huge mono money">¥0.00</div>
        <div className="muted text-xs">正在算你今天该赚多少</div>
      </div>
    )
  }

  const isFishing = snapshot.monitor.status !== 'working'
  const floating = snapshot.config.overlayMode === 'floating'
  const screenPermDenied = snapshot.monitor.permissionMissing
  const calendarPermDenied = Boolean(snapshot.diagnostics?.calendarPermissionDenied)
  const calendarError = snapshot.diagnostics?.calendarError ?? null
  const roastError = snapshot.diagnostics?.lastRoastError ?? null
  const activeErrorMessage = storageError ?? calendarError ?? roastError
  const hasNoIncomeGoals =
    snapshot.config.monthlySalary <= 0 &&
    snapshot.config.lessonIncome <= 0 &&
    snapshot.config.dreams.length === 0

  async function save(patch: Partial<Config>) {
    setStorageError(null)
    try {
      await window.money.setConfig(patch)
    } catch (err) {
      const msg = err instanceof Error ? err.message : '保存本地配置失败，请检查磁盘权限。'
      setStorageError(msg)
      throw new Error(msg)
    }
  }

  const ach = achievementId ? ACHIEVEMENTS.find((a) => a.id === achievementId) : null

  // 设置面板覆盖在最上层
  if (showSettings) {
    return (
      <Settings
        config={snapshot.config}
        workMode={snapshot.workMode}
        onSave={save}
        onClose={() => setShowSettings(false)}
      />
    )
  }

  // —— 成就 / 未来的自己 / 每日战报卡片 浮层 ——
  const overlays = (
    <>
      <FutureSelf fish={fish} />
      {ach && (
        <button
          type="button"
          className="toast toast-btn no-drag"
          onClick={clearAchievement}
          aria-label={`关闭成就解锁提示：${ach.title}`}
        >
          <span className="from">🏆 成就解锁（点按或 Esc 关闭）</span>
          <span className="body">
            <b>
              {ach.icon} {ach.title}
            </b>{' '}
            —— {ach.reward}
          </span>
        </button>
      )}
      {showShareCard && (
        <EarningsCardModal snapshot={snapshot} onClose={() => setShowShareCard(false)} />
      )}
    </>
  )

  const permissionNoticeText =
    screenPermDenied && calendarPermDenied
      ? '权限不足：请在 macOS「系统设置 → 隐私与安全性」开启「屏幕录制」与「日历」权限。'
      : screenPermDenied
        ? '无权限（屏幕录制）：请前往 macOS「系统设置 → 隐私与安全性 → 屏幕录制」勾选本应用。'
        : calendarPermDenied
          ? '无权限（日历）：请前往 macOS「系统设置 → 隐私与安全性 → 日历」允许读取课程排期。'
          : null

  // —— 悬浮窗布局 ——
  if (floating) {
    return (
      <div className={`floating drag ${isFishing ? 'fishing' : ''}`}>
        {overlays}
        <div className="no-drag row-between">
          <span className={`pill ${isFishing ? 'fishing' : 'working'}`}>
            {STATUS_LABEL[snapshot.monitor.status]}
          </span>
          <span className="floating-actions no-drag">
            <button
              type="button"
              className="muted no-drag icon-btn"
              onClick={() => setShowShareCard(true)}
              title="生成今日战报卡片"
              aria-label="生成今日战报卡片"
            >
              📸
            </button>
            <button
              type="button"
              className="muted no-drag icon-btn"
              onClick={() => setShowSettings(true)}
              title="设置"
              aria-label="打开设置"
            >
              ⚙️
            </button>
          </span>
        </div>
        <MoneyCounter snapshot={snapshot} size="floating" />
        <div className="roast no-drag">
          <RoastBanner fish={fish} />
        </div>
        {permissionNoticeText && (
          <div className="perm-hint danger no-drag" role="status" data-state="permission_denied">
            {permissionNoticeText}
          </div>
        )}
        {activeErrorMessage && (
          <div className="perm-hint danger no-drag" role="alert">
            错误提示：{activeErrorMessage}
          </div>
        )}
        {isOffline && (
          <div className="perm-hint muted no-drag" role="status" data-state="offline">
            离线模式：本地计费正常，吐槽已切换本地库。
          </div>
        )}
      </div>
    )
  }

  // —— 全屏大字报布局 ——
  return (
    <div className="fullscreen">
      {overlays}
      <div className="fs-header drag">
        <span className="fs-title">今天 · 也 · 得 · 赚 · 钱</span>
        <span className="statusbar no-drag">
          <span className={`pill ${isFishing ? 'fishing' : 'working'}`}>
            {STATUS_LABEL[snapshot.monitor.status]}
          </span>
          {isOffline && (
            <span className="offline-pill" role="status" data-state="offline">
              离线（本地模式）
            </span>
          )}
          <button
            type="button"
            className="btn ghost no-drag"
            onClick={() => setShowShareCard(true)}
          >
            📸 分享战报
          </button>
          <button
            type="button"
            className="btn ghost no-drag"
            onClick={() => setShowSettings(true)}
          >
            ⚙️ 设置
          </button>
        </span>
      </div>

      {(permissionNoticeText || activeErrorMessage || hasNoIncomeGoals) && (
        <div className="fs-banners no-drag">
          {permissionNoticeText && (
            <div className="perm-banner" role="status" data-state="permission_denied">
              <span>🔒 {permissionNoticeText}</span>
            </div>
          )}
          {activeErrorMessage && (
            <div className="error-banner" role="alert">
              错误提示：{activeErrorMessage}
            </div>
          )}
          {hasNoIncomeGoals && (
            <div className="empty-state" data-state="empty">
              <span>暂无收入与目标设置：点「⚙️ 设置」一键选 ¥10k / ¥25k / ¥50k 保守现金流里程碑。</span>
            </div>
          )}
        </div>
      )}

      <MoneyCounter snapshot={snapshot} size="fullscreen" />

      <div className="fs-side">
        <WealthProgress snapshot={snapshot} onOpenSettings={() => setShowSettings(true)} />
        <Achievements snapshot={snapshot} />
        <MemeWall />
      </div>

      <div className="fs-footer">
        {/* 大字报横幅裸字,不套卡片框,保留砸脸冲击(修审查 P1-2) */}
        <div className="roast-stage">
          <RoastBanner fish={fish} />
        </div>
        <LifeSimulator snapshot={snapshot} />
      </div>
    </div>
  )
}
