import { useMemo, useState, type KeyboardEvent } from 'react'
import {
  CASHFLOW_MILESTONES,
  applyMilestonePreset,
  computeMilestoneMath,
  detectActiveMilestone,
  type CashflowMilestoneId,
} from '../lib/commercial'
import { money } from '../lib/format'
import type { Config } from '../lib/types'

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string' && err.message.trim()) {
    return err.message.trim()
  }
  return fallback
}

// 设置: 保守现金流里程碑 / 月薪 / 课程关键词与单价 / 摸鱼阈值 / 梦想目标 / 显示模式 / 工作计时。
export function Settings({
  config,
  workMode,
  onSave,
  onClose,
}: {
  config: Config
  workMode: boolean
  onSave: (patch: Partial<Config>) => Promise<void> | void
  onClose: () => void
}) {
  const [form, setForm] = useState<Config>(config)
  const [isSaving, setIsSaving] = useState(false)
  const [isSwitchingMode, setIsSwitchingMode] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [modeError, setModeError] = useState<string | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const activePreset = detectActiveMilestone(form)
  const isDirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(config), [config, form])
  const milestoneMath = useMemo(
    () =>
      computeMilestoneMath({
        monthlyTarget: form.monthlySalary,
        workdaysPerMonth: form.workdaysPerMonth,
        workHoursPerDay: form.workHoursPerDay,
        earnedToday: 0,
      }),
    [form.monthlySalary, form.workHoursPerDay, form.workdaysPerMonth],
  )

  function set<K extends keyof Config>(k: K, v: Config[K]) {
    setSaveError(null)
    setConfirmDiscard(false)
    setForm((f) => ({ ...f, [k]: v }))
  }

  function handleSelectPreset(presetId: CashflowMilestoneId) {
    setSaveError(null)
    setConfirmDiscard(false)
    setForm((prev) => applyMilestonePreset(prev, presetId))
  }

  function setDream(i: number, k: 'name' | 'emoji' | 'price', v: string) {
    const dreams = form.dreams.map((d, idx) =>
      idx === i ? { ...d, [k]: k === 'price' ? Number(v) || 0 : v } : d,
    )
    set('dreams', dreams)
  }

  function addDream() {
    set('dreams', [...form.dreams, { emoji: '🎯', name: '新阶段目标', price: 10000 }])
  }

  function removeDream(index: number) {
    set(
      'dreams',
      form.dreams.filter((_, idx) => idx !== index),
    )
  }

  async function handleSubmitSave() {
    if (isSaving) return
    setIsSaving(true)
    setSaveError(null)
    setConfirmDiscard(false)
    try {
      await onSave(form)
      onClose()
    } catch (err) {
      setSaveError(extractErrorMessage(err, '保存设置失败，请稍后重试。'))
    } finally {
      setIsSaving(false)
    }
  }

  async function handleOverlaySwitch(mode: 'floating' | 'fullscreen') {
    if (isSwitchingMode || mode === form.overlayMode) return
    const previousMode = form.overlayMode
    setModeError(null)
    setIsSwitchingMode(true)
    try {
      await window.money.setOverlayMode(mode)
      setForm((prev) => ({ ...prev, overlayMode: mode }))
    } catch (err) {
      setForm((prev) => ({ ...prev, overlayMode: previousMode }))
      setModeError(extractErrorMessage(err, '切换窗口模式失败，已恢复原显示模式。'))
    } finally {
      setIsSwitchingMode(false)
    }
  }

  async function handleToggleWorkMode() {
    setModeError(null)
    try {
      await window.money.setWorkMode(!workMode)
    } catch (err) {
      setModeError(extractErrorMessage(err, '切换计时状态失败。'))
    }
  }

  function handleRequestClose() {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true)
      return
    }
    onClose()
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // 严格保护中文输入法(CJK IME)组字态，避免 Enter/Escape 误提交或误关闭。
    if (event.nativeEvent?.isComposing || event.keyCode === 229) {
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault?.()
      handleRequestClose()
    } else if (event.key === 'Enter') {
      event.preventDefault?.()
      void handleSubmitSave()
    }
  }

  const displayCurrency = form.currency.trim() || '¥'

  return (
    <div className="settings no-drag" aria-busy={isSaving || isSwitchingMode}>
      <h2 className="huge settings-title">⚙️ 设置一下,别让我瞎算</h2>
      <p className="muted text-sm mb-5">
        把你的保守现金流里程碑或自定义月目标告诉我，我才能精准算账并生成每日战报。
      </p>

      {isDirty && !saveError && (
        <div role="status" className="draft-banner mb-5">
          {confirmDiscard
            ? '草稿尚未保存：再按一次 Esc 或再次点击「取消操作」放弃改动，或点击下方保存。'
            : '当前有未保存的草稿修改，点击底部「保存」或按 Enter 生效。'}
        </div>
      )}

      {(saveError || modeError) && (
        <div role="alert" className="error-banner mb-5">
          {saveError ?? modeError}
        </div>
      )}

      {/* —— 显示与计时(应用内即可切,不必去托盘)—— */}
      <div className="row">
        <label>显示模式</label>
        <button
          type="button"
          className={`btn ${form.overlayMode === 'floating' ? '' : 'ghost'}`}
          disabled={isSaving || isSwitchingMode}
          onClick={() => void handleOverlaySwitch('floating')}
        >
          悬浮窗
        </button>
        <button
          type="button"
          className={`btn ${form.overlayMode === 'fullscreen' ? '' : 'ghost'}`}
          disabled={isSaving || isSwitchingMode}
          onClick={() => void handleOverlaySwitch('fullscreen')}
        >
          全屏大字报
        </button>
      </div>
      <div className="row">
        <label>工作计时</label>
        <button
          type="button"
          className={`btn ${workMode ? '' : 'ghost'}`}
          disabled={isSaving}
          onClick={() => void handleToggleWorkMode()}
        >
          {workMode ? '✅ 计时中(点击暂停)' : '⏸️ 已暂停(点击开工)'}
        </button>
      </div>

      {/* —— 保守现金流里程碑预设 —— */}
      <h3 className="settings-sub">保守现金流里程碑（一键切换或下方自定义）</h3>
      <div className="preset-grid" role="group" aria-label="保守现金流里程碑预设">
        {CASHFLOW_MILESTONES.map((preset) => {
          const selected = activePreset === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              className={`preset-btn ${selected ? 'active' : ''}`}
              aria-pressed={selected}
              disabled={isSaving}
              onClick={() => handleSelectPreset(preset.id)}
            >
              <span className="preset-title">{preset.label}</span>
              <span className="preset-note">{preset.note}</span>
            </button>
          )
        })}
      </div>
      <p className="muted text-xs mt-2 mb-5 mono">
        当前档位：{activePreset === 'custom' ? '自定义月目标' : activePreset.toUpperCase()} ·
        日均目标 {money(milestoneMath.dailyTarget, displayCurrency)} · 时薪{' '}
        {money(milestoneMath.hourlyRate, displayCurrency)}
      </p>

      <div className="row">
        <label htmlFor="cfg-salary">月薪 ({displayCurrency})</label>
        <input
          id="cfg-salary"
          type="number"
          min={0}
          placeholder="例如 10000"
          disabled={isSaving}
          value={form.monthlySalary}
          onChange={(e) => set('monthlySalary', Number(e.target.value) || 0)}
          onKeyDown={handleInputKeyDown}
        />
      </div>
      <div className="row">
        <label htmlFor="cfg-currency">币种符号</label>
        <input
          id="cfg-currency"
          value={form.currency}
          placeholder="¥ / € / $"
          disabled={isSaving}
          onChange={(e) => set('currency', e.target.value)}
          onKeyDown={handleInputKeyDown}
        />
      </div>
      <div className="row">
        <label htmlFor="cfg-workdays">每月工作天数</label>
        <input
          id="cfg-workdays"
          type="number"
          min={1}
          max={31}
          disabled={isSaving}
          value={form.workdaysPerMonth}
          onChange={(e) => set('workdaysPerMonth', Number(e.target.value) || 1)}
          onKeyDown={handleInputKeyDown}
        />
      </div>
      <div className="row">
        <label htmlFor="cfg-hours">每天工作小时</label>
        <input
          id="cfg-hours"
          type="number"
          min={1}
          max={24}
          disabled={isSaving}
          value={form.workHoursPerDay}
          onChange={(e) => set('workHoursPerDay', Number(e.target.value) || 1)}
          onKeyDown={handleInputKeyDown}
        />
      </div>
      <div className="row">
        <label htmlFor="cfg-keyword">日历课程关键词</label>
        <input
          id="cfg-keyword"
          value={form.lessonKeyword}
          placeholder="中文课"
          disabled={isSaving}
          onChange={(e) => set('lessonKeyword', e.target.value)}
          onKeyDown={handleInputKeyDown}
        />
      </div>
      <div className="row">
        <label htmlFor="cfg-lesson-income">一节课收入</label>
        <input
          id="cfg-lesson-income"
          type="number"
          min={0}
          placeholder="20"
          disabled={isSaving}
          value={form.lessonIncome}
          onChange={(e) => set('lessonIncome', Number(e.target.value) || 0)}
          onKeyDown={handleInputKeyDown}
        />
      </div>
      <div className="row">
        <label htmlFor="cfg-idle">摸鱼判定(秒无操作)</label>
        <input
          id="cfg-idle"
          type="number"
          min={10}
          disabled={isSaving}
          value={form.idleThresholdSec}
          onChange={(e) => set('idleThresholdSec', Number(e.target.value) || 60)}
          onKeyDown={handleInputKeyDown}
        />
      </div>

      <div className="row-between">
        <h3 className="settings-sub">梦想目标</h3>
        <button type="button" className="btn ghost" disabled={isSaving} onClick={addDream}>
          + 添加目标
        </button>
      </div>

      {form.dreams.length === 0 ? (
        <div className="empty-state mb-5" data-state="empty">
          <p className="text-sm">还没有设置梦想目标。</p>
          <p className="muted text-xs mt-1">点击右上角「+ 添加目标」，或先保存当前现金流里程碑。</p>
        </div>
      ) : (
        form.dreams.map((d, i) => (
          <div className="row" key={i}>
            <input
              className="input-emoji"
              placeholder="🎯"
              aria-label={`目标 ${i + 1} 图标`}
              disabled={isSaving}
              value={d.emoji}
              onChange={(e) => setDream(i, 'emoji', e.target.value)}
              onKeyDown={handleInputKeyDown}
            />
            <input
              value={d.name}
              placeholder="梦想名"
              aria-label={`目标 ${i + 1} 名称`}
              disabled={isSaving}
              onChange={(e) => setDream(i, 'name', e.target.value)}
              onKeyDown={handleInputKeyDown}
            />
            <input
              type="number"
              min={0}
              placeholder="目标金额"
              aria-label={`目标 ${i + 1} 金额`}
              disabled={isSaving}
              value={d.price}
              onChange={(e) => setDream(i, 'price', e.target.value)}
              onKeyDown={handleInputKeyDown}
            />
            <button
              type="button"
              className="btn ghost"
              disabled={isSaving}
              aria-label={`删除目标 ${d.name || i + 1}`}
              onClick={() => removeDream(i)}
            >
              删
            </button>
          </div>
        ))
      )}

      <div className="settings-actions">
        <button
          type="button"
          className="btn"
          disabled={isSaving}
          aria-busy={isSaving}
          onClick={() => void handleSubmitSave()}
        >
          {isSaving ? '正在保存…' : '保存,然后我去赚钱'}
        </button>
        <button type="button" className="btn ghost" disabled={isSaving} onClick={handleRequestClose}>
          {confirmDiscard ? '确认放弃修改' : '取消操作'}
        </button>
      </div>
    </div>
  )
}
