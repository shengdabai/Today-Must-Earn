import { money, pct, shortMoney } from './format'
import type { AppSnapshot, Config, FishStatus } from './types'

export type CashflowMilestoneId = 'breakeven' | 'leap' | 'scale'

export interface CashflowMilestonePreset {
  id: CashflowMilestoneId
  label: string
  englishStage: string
  shortBadge: string
  monthlyTarget: number
  currency: string
  note: string
}

// Conservative monthly cashflow ladder (¥10k Breakeven -> ¥25k Leap -> ¥50k Scale).
export const CASHFLOW_MILESTONES: readonly CashflowMilestonePreset[] = [
  {
    id: 'breakeven',
    label: '¥10k/月 · 保本线',
    englishStage: 'Breakeven',
    shortBadge: '¥10k/mo Breakeven',
    monthlyTarget: 10_000,
    currency: '¥',
    note: '覆盖固定生活与工具成本，稳住自由职业底盘',
  },
  {
    id: 'leap',
    label: '¥25k/月 · 跃迁线',
    englishStage: 'Leap',
    shortBadge: '¥25k/mo Leap',
    monthlyTarget: 25_000,
    currency: '¥',
    note: '标准化产品与高客单服务并行，开始攒下安全垫',
  },
  {
    id: 'scale',
    label: '¥50k/月 · 规模线',
    englishStage: 'Scale',
    shortBadge: '¥50k/mo Scale',
    monthlyTarget: 50_000,
    currency: '¥',
    note: '多线产品与企业顾问协同，进入稳健复利阶段',
  },
] as const

export const CARD_WATERMARK = 'Today-Must-Earn · zturnsgo.com'

export interface MilestoneMathResult {
  monthlyTarget: number
  dailyTarget: number
  hourlyRate: number
  perMinuteRate: number
  todayProgressPct: number
  todayGap: number
  nextMilestone: CashflowMilestonePreset | null
  lifetimeToMonthlyRatio: number
}

export interface EarningsCardModel {
  dateLabel: string
  headlineAmount: string
  targetLine: string
  progressPct: number
  progressRatio: number
  milestoneTag: string
  focusSummary: string
  lifetimeLine: string
  statusBadge: string
  isFishing: boolean
  watermarkText: string
  filename: string
}

const CARD_STATUS_LABEL: Record<FishStatus, string> = {
  working: '专注进账中',
  idle: '短暂离开',
  entertainment: '摸鱼警报',
  switching: '高频切屏',
}

function safePositive(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function safeNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0
}

export function getMilestonePreset(id: CashflowMilestoneId): CashflowMilestonePreset {
  const found = CASHFLOW_MILESTONES.find((preset) => preset.id === id)
  if (!found) {
    throw new Error(`Unknown milestone preset: ${id}`)
  }
  return found
}

export function applyMilestonePreset(config: Config, presetId: CashflowMilestoneId): Config {
  const preset = getMilestonePreset(presetId)
  return {
    ...config,
    monthlySalary: preset.monthlyTarget,
    currency: preset.currency,
  }
}

export function detectActiveMilestone(config: Pick<Config, 'monthlySalary' | 'currency'>): CashflowMilestoneId | 'custom' {
  const currency = config.currency.trim()
  const matched = CASHFLOW_MILESTONES.find(
    (preset) => preset.currency === currency && Math.round(config.monthlySalary) === preset.monthlyTarget,
  )
  return matched ? matched.id : 'custom'
}

export function computeMilestoneMath(input: {
  monthlyTarget: number
  workdaysPerMonth: number
  workHoursPerDay: number
  earnedToday: number
  lifetimeTotal?: number
}): MilestoneMathResult {
  const monthlyTarget = safeNonNegative(input.monthlyTarget)
  const workdays = safePositive(input.workdaysPerMonth, 22)
  const workHours = safePositive(input.workHoursPerDay, 8)
  const earnedToday = safeNonNegative(input.earnedToday)
  const lifetimeTotal = safeNonNegative(input.lifetimeTotal ?? 0)

  const dailyTarget = monthlyTarget / workdays
  const hourlyRate = dailyTarget / workHours
  const perMinuteRate = hourlyRate / 60
  const todayProgressPct = dailyTarget > 0 ? pct(earnedToday, dailyTarget) : 0
  const todayGap = Math.max(0, dailyTarget - earnedToday)
  const nextMilestone =
    CASHFLOW_MILESTONES.find((preset) => preset.monthlyTarget > monthlyTarget) ?? null
  const lifetimeToMonthlyRatio = monthlyTarget > 0 ? lifetimeTotal / monthlyTarget : 0

  return {
    monthlyTarget,
    dailyTarget,
    hourlyRate,
    perMinuteRate,
    todayProgressPct,
    todayGap,
    nextMilestone,
    lifetimeToMonthlyRatio,
  }
}

function formatDateStamp(now: Date): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function buildEarningsCardModel(
  snapshot: Pick<AppSnapshot, 'config' | 'earnings' | 'monitor' | 'workMode'>,
  now: Date = new Date(),
): EarningsCardModel {
  const { config, earnings, monitor, workMode } = snapshot
  const currency = config.currency.trim() || '¥'
  const dateLabel = formatDateStamp(now)
  const earnedToday = safeNonNegative(earnings.totalToday)
  const todayTarget = safeNonNegative(earnings.todayTarget)
  const progressPct = todayTarget > 0 ? pct(earnedToday, todayTarget) : 0
  const progressRatio = Math.max(0, Math.min(1, progressPct / 100))

  const activePresetId = detectActiveMilestone(config)
  const milestoneTag =
    activePresetId === 'custom'
      ? `月目标 ${shortMoney(safeNonNegative(config.monthlySalary), currency)}/mo`
      : getMilestonePreset(activePresetId).shortBadge

  const focusMinutes = Math.max(0, Math.round(safeNonNegative(earnings.focusMinutes)))
  const hours = Math.floor(focusMinutes / 60)
  const mins = focusMinutes % 60
  const focusLabel = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`
  const lessonSegment = earnings.lessonsToday > 0 ? ` · ${earnings.lessonsToday} 节课` : ''

  const statusBadge = !workMode
    ? '计时暂停'
    : CARD_STATUS_LABEL[monitor.status] ?? '专注进账中'

  return {
    dateLabel,
    headlineAmount: money(earnedToday, currency),
    targetLine:
      todayTarget > 0
        ? `今日目标 ${money(todayTarget, currency)} · 已达成 ${progressPct.toFixed(1)}%`
        : '尚未设定月目标，先在设置中选择稳健现金流档位',
    progressPct,
    progressRatio,
    milestoneTag,
    focusSummary: `有效专注 ${focusLabel}${lessonSegment}`,
    lifetimeLine: `生涯累计 ${shortMoney(safeNonNegative(earnings.lifetimeTotal), currency)}`,
    statusBadge,
    isFishing: workMode && monitor.status !== 'working',
    watermarkText: CARD_WATERMARK,
    filename: `today-must-earn-${dateLabel}.png`,
  }
}

export interface CanvasLike2DContext {
  fillStyle: string | CanvasGradient | CanvasPattern
  strokeStyle: string | CanvasGradient | CanvasPattern
  lineWidth: number
  font: string
  textAlign: CanvasTextAlign
  textBaseline: CanvasTextBaseline
  fillRect: (x: number, y: number, w: number, h: number) => void
  strokeRect: (x: number, y: number, w: number, h: number) => void
  fillText: (text: string, x: number, y: number, maxWidth?: number) => void
  beginPath: () => void
  moveTo: (x: number, y: number) => void
  lineTo: (x: number, y: number) => void
  stroke: () => void
}

export interface CanvasLike {
  width: number
  height: number
  getContext: (type: '2d') => CanvasLike2DContext | null
}

/** Pure local HTML5 Canvas 2D poster renderer (zero external network calls). */
export function renderEarningsCardToCanvas(canvas: CanvasLike, model: EarningsCardModel): boolean {
  const width = 960
  const height = 1120
  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  if (!ctx) return false

  // Base dark poster canvas
  ctx.fillStyle = '#0a0a0a'
  ctx.fillRect(0, 0, width, height)

  // Outer poster frame & bold yellow top rule
  ctx.strokeStyle = '#262626'
  ctx.lineWidth = 4
  ctx.strokeRect(36, 36, width - 72, height - 72)

  ctx.fillStyle = '#ffd400'
  ctx.fillRect(36, 36, width - 72, 12)

  // Header brand + date stamp
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  ctx.fillStyle = '#8a8a82'
  ctx.font = '700 24px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.fillText('今天 · 也 · 得 · 赚 · 钱', 76, 88)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#f5f5f0'
  ctx.font = '700 24px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.fillText(model.dateLabel, width - 76, 88)

  // Status + conservative milestone pill
  ctx.textAlign = 'left'
  ctx.fillStyle = '#141414'
  ctx.fillRect(76, 152, width - 152, 68)
  ctx.strokeStyle = model.isFishing ? '#ff2e2e' : '#18e08a'
  ctx.lineWidth = 2
  ctx.strokeRect(76, 152, width - 152, 68)

  ctx.fillStyle = model.isFishing ? '#ff2e2e' : '#18e08a'
  ctx.font = '700 24px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.fillText(`● ${model.statusBadge}`, 104, 173)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#ffd400'
  ctx.fillText(model.milestoneTag, width - 104, 173)

  // Main daily earnings headline
  ctx.textAlign = 'left'
  ctx.fillStyle = '#8a8a82'
  ctx.font = '700 26px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.fillText('今日已赚 · DAILY EARNINGS', 76, 286)

  // Print-offset drop shadow + bold yellow figure
  ctx.font = '900 112px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.fillStyle = 'rgba(255, 46, 46, 0.28)'
  ctx.fillText(model.headlineAmount, 82, 344, width - 156)
  ctx.fillStyle = '#ffd400'
  ctx.fillText(model.headlineAmount, 76, 338, width - 156)

  // Target & progress percentage
  ctx.fillStyle = '#f5f5f0'
  ctx.font = '700 28px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.fillText(model.targetLine, 76, 510, width - 152)

  // Geometric progress bar
  const barX = 76
  const barY = 576
  const barW = width - 152
  const barH = 38
  ctx.fillStyle = '#141414'
  ctx.fillRect(barX, barY, barW, barH)
  ctx.strokeStyle = '#262626'
  ctx.lineWidth = 2
  ctx.strokeRect(barX, barY, barW, barH)

  const filledW = Math.round(barW * model.progressRatio)
  if (filledW > 0) {
    ctx.fillStyle = '#ffd400'
    ctx.fillRect(barX, barY, filledW, barH)
    // Subtle diagonal stripe accents inside filled region
    ctx.strokeStyle = '#ff9d00'
    ctx.lineWidth = 6
    for (let sx = barX + 12; sx < barX + filledW - 6; sx += 24) {
      ctx.beginPath()
      ctx.moveTo(sx, barY + barH)
      ctx.lineTo(Math.min(sx + 12, barX + filledW), barY)
      ctx.stroke()
    }
  }

  // Metric cards (Focus summary + Lifetime progress)
  ctx.fillStyle = '#141414'
  ctx.fillRect(76, 668, width - 152, 220)
  ctx.strokeStyle = '#262626'
  ctx.lineWidth = 2
  ctx.strokeRect(76, 668, width - 152, 220)
  ctx.fillStyle = '#ffd400'
  ctx.fillRect(76, 668, width - 152, 5)

  ctx.fillStyle = '#8a8a82'
  ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.fillText('今日执行记录 · FOCUS & CASHFLOW', 108, 704)

  ctx.fillStyle = '#f5f5f0'
  ctx.font = '700 32px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.fillText(model.focusSummary, 108, 754, width - 216)

  ctx.fillStyle = '#ffd400'
  ctx.font = '700 28px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.fillText(model.lifetimeLine, 108, 816, width - 216)

  // Subtle footer separator & watermark
  ctx.strokeStyle = '#262626'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(76, 976)
  ctx.lineTo(width - 76, 976)
  ctx.stroke()

  ctx.textAlign = 'left'
  ctx.fillStyle = '#8a8a82'
  ctx.font = '600 22px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.fillText('本地生成 · 零联网上传', 76, 1006)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#8a8a82'
  ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.fillText(model.watermarkText, width - 76, 1006)

  return true
}
