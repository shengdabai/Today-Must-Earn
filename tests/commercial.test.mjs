import assert from 'node:assert/strict'
import test from 'node:test'
import { hookRuntime, loadTypeScript, settle } from './helpers/runtime.mjs'

const format = loadTypeScript('src/lib/format.ts')
const commercial = loadTypeScript('src/lib/commercial.ts', {
  './format': format,
})

function findElements(node, type) {
  if (Array.isArray(node)) return node.flatMap((child) => findElements(child, type))
  if (!node || typeof node !== 'object') return []
  return [
    ...(node.type === type ? [node] : []),
    ...findElements(node.props?.children, type),
  ]
}

const BASE_CONFIG = {
  monthlySalary: 3000,
  currency: '€',
  workdaysPerMonth: 22,
  workHoursPerDay: 8,
  lessonKeyword: '中文课',
  lessonIncome: 20,
  idleThresholdSec: 90,
  entertainmentApps: [],
  dreams: [{ emoji: '🏝️', name: '安全垫', price: 30000 }],
  overlayMode: 'fullscreen',
  startupWorkMode: true,
}

test('conservative cashflow milestone presets match ¥10k Breakeven / ¥25k Leap / ¥50k Scale', () => {
  const summary = Array.from(commercial.CASHFLOW_MILESTONES, (m) => [
    m.id,
    m.monthlyTarget,
    m.currency,
    m.englishStage,
  ])
  assert.deepEqual(summary, [
    ['breakeven', 10000, '¥', 'Breakeven'],
    ['leap', 25000, '¥', 'Leap'],
    ['scale', 50000, '¥', 'Scale'],
  ])

  const breakevenCfg = commercial.applyMilestonePreset(BASE_CONFIG, 'breakeven')
  assert.equal(breakevenCfg.monthlySalary, 10000)
  assert.equal(breakevenCfg.currency, '¥')
  assert.equal(breakevenCfg.workdaysPerMonth, BASE_CONFIG.workdaysPerMonth)
  assert.equal(commercial.detectActiveMilestone(breakevenCfg), 'breakeven')

  const leapCfg = commercial.applyMilestonePreset(BASE_CONFIG, 'leap')
  assert.equal(commercial.detectActiveMilestone(leapCfg), 'leap')

  const scaleCfg = commercial.applyMilestonePreset(BASE_CONFIG, 'scale')
  assert.equal(commercial.detectActiveMilestone(scaleCfg), 'scale')

  assert.equal(commercial.detectActiveMilestone({ monthlySalary: 10000, currency: '€' }), 'custom')
  assert.equal(commercial.detectActiveMilestone({ monthlySalary: 18000, currency: '¥' }), 'custom')
})

test('milestone math computes daily/hourly rates, progress, gaps, and guards invalid inputs', () => {
  const res = commercial.computeMilestoneMath({
    monthlyTarget: 25000,
    workdaysPerMonth: 25,
    workHoursPerDay: 8,
    earnedToday: 500,
    lifetimeTotal: 50000,
  })
  assert.equal(res.dailyTarget, 1000)
  assert.equal(res.hourlyRate, 125)
  assert.equal(Number(res.perMinuteRate.toFixed(4)), Number((125 / 60).toFixed(4)))
  assert.equal(res.todayProgressPct, 50)
  assert.equal(res.todayGap, 500)
  assert.equal(res.nextMilestone?.id, 'scale')
  assert.equal(res.lifetimeToMonthlyRatio, 2)

  // Scale tier has no higher preset and over-target clamps progress at 100% with 0 gap
  const top = commercial.computeMilestoneMath({
    monthlyTarget: 50000,
    workdaysPerMonth: 20,
    workHoursPerDay: 8,
    earnedToday: 3200,
  })
  assert.equal(top.nextMilestone, null)
  assert.equal(top.todayProgressPct, 100)
  assert.equal(top.todayGap, 0)

  // Zero / NaN / negative inputs never produce NaN or Infinity
  const safe = commercial.computeMilestoneMath({
    monthlyTarget: Number.NaN,
    workdaysPerMonth: 0,
    workHoursPerDay: -4,
    earnedToday: -100,
  })
  assert.equal(safe.monthlyTarget, 0)
  assert.equal(safe.dailyTarget, 0)
  assert.equal(safe.hourlyRate, 0)
  assert.equal(safe.todayProgressPct, 0)
  assert.equal(Number.isFinite(safe.perMinuteRate), true)
})

test('shareable daily earnings card model formats progress, milestone badge, and zturnsgo watermark', () => {
  const snapshot = {
    config: commercial.applyMilestonePreset(BASE_CONFIG, 'leap'),
    monitor: { status: 'working', idleSec: 0, activeApp: 'Editor', switchCount: 0, permissionMissing: false },
    workMode: true,
    earnings: {
      perMinute: 2.37,
      perSecond: 0.04,
      salaryEarnedToday: 600,
      lessonsToday: 2,
      lessonIncomeToday: 400,
      totalToday: 1000,
      focusMinutes: 195,
      todayTarget: 1250,
      lifetimeTotal: 42500,
    },
  }
  const model = commercial.buildEarningsCardModel(snapshot, new Date(2026, 11, 28, 16, 30, 0))
  assert.equal(model.dateLabel, '2026-12-28')
  assert.equal(model.filename, 'today-must-earn-2026-12-28.png')
  assert.equal(model.headlineAmount, '¥1,000.00')
  assert.equal(model.progressPct, 80)
  assert.equal(model.progressRatio, 0.8)
  assert.equal(model.milestoneTag, '¥25k/mo Leap')
  assert.equal(model.focusSummary, '有效专注 3h 15m · 2 节课')
  assert.equal(model.statusBadge, '专注进账中')
  assert.equal(model.isFishing, false)
  assert.equal(model.watermarkText, 'Today-Must-Earn · zturnsgo.com')
})

test('HTML5 Canvas poster renderer draws crisp earnings card locally with watermark and fails cleanly without 2D ctx', () => {
  const texts = []
  const rects = []
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
    fillRect: (...args) => rects.push(args),
    strokeRect: () => {},
    fillText: (text) => texts.push(text),
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
  }
  const canvas = { width: 0, height: 0, getContext: (type) => (type === '2d' ? ctx : null) }
  const model = commercial.buildEarningsCardModel(
    {
      config: commercial.applyMilestonePreset(BASE_CONFIG, 'breakeven'),
      monitor: { status: 'working', idleSec: 0, activeApp: 'Code', switchCount: 0, permissionMissing: false },
      workMode: true,
      earnings: {
        perMinute: 1,
        perSecond: 0.01,
        salaryEarnedToday: 454.55,
        lessonsToday: 0,
        lessonIncomeToday: 0,
        totalToday: 454.55,
        focusMinutes: 120,
        todayTarget: 454.55,
        lifetimeTotal: 12000,
      },
    },
    new Date(2026, 11, 28, 12, 0, 0),
  )

  const ok = commercial.renderEarningsCardToCanvas(canvas, model)
  assert.equal(ok, true)
  assert.equal(canvas.width, 960)
  assert.equal(canvas.height, 1120)
  assert.ok(rects.length >= 4)
  assert.equal(texts.includes('¥454.55'), true)
  assert.equal(texts.includes('¥10k/mo Breakeven'), true)
  assert.equal(texts.includes('Today-Must-Earn · zturnsgo.com'), true)

  const brokenCanvas = { width: 0, height: 0, getContext: () => null }
  assert.equal(commercial.renderEarningsCardToCanvas(brokenCanvas, model), false)
})

test('FutureSelf renders a native button and supports click and Escape-to-dismiss', () => {
  const hooks = hookRuntime()
  const timers = []
  const listeners = new Map()
  const { FutureSelf } = loadTypeScript(
    'src/components/FutureSelf.tsx',
    {
      react: hooks.react,
      '../data/future-self': {
        getFutureMessage: () => ({ from: '3年后的你', text: '现在不干活，以后继续加班。' }),
      },
    },
    {
      Math: { ...Math, random: () => 0.1 },
      setTimeout: (fn) => {
        timers.push(fn)
        return timers.length
      },
      clearTimeout: () => {},
      window: {
        addEventListener: (ev, fn) => listeners.set(ev, fn),
        removeEventListener: (ev) => listeners.delete(ev),
      },
    },
  )

  let tree = hooks.render(() => FutureSelf({ fish: { status: 'entertainment', roast: '摸鱼', at: 1 } }))
  assert.equal(tree, null)
  // Trigger the scheduled fish popup timer
  timers[0]()
  tree = hooks.flush()
  assert.equal(tree.type, 'button')
  assert.equal(tree.props.type, 'button')
  assert.match(tree.props['aria-label'], /关闭/)

  // Escape dismisses the overlay cleanly
  listeners.get('keydown')?.({ key: 'Escape', isComposing: false })
  tree = hooks.flush()
  assert.equal(tree, null)
  hooks.unmount()
})

test('Settings protects CJK IME composition on Enter/Escape and switches milestone presets', async () => {
  const hooks = hookRuntime()
  const reactWithMemo = { ...hooks.react, useMemo: (fn) => fn() }
  const saved = []
  let closed = 0

  const { Settings } = loadTypeScript('src/components/Settings.tsx', {
    react: reactWithMemo,
    '../lib/commercial': commercial,
    '../lib/format': format,
  })

  hooks.render(() =>
    Settings({
      config: BASE_CONFIG,
      workMode: true,
      onSave: (patch) => {
        saved.push(patch)
      },
      onClose: () => {
        closed++
      },
    }),
  )

  let tree = hooks.flush()
  const buttons = findElements(tree, 'button')
  const scaleBtn = buttons.find((b) =>
    findElements(b.props.children, 'span').some((s) => String(s.props.children).includes('¥50k/月')),
  )
  assert.ok(scaleBtn, 'expected ¥50k/mo Scale milestone button')
  scaleBtn.props.onClick()
  tree = hooks.flush()

  const salaryInput = findElements(tree, 'input').find((inp) => inp.props.id === 'cfg-salary')
  assert.equal(salaryInput.props.value, 50000)

  // IME composing Enter/Escape must NOT save or close
  salaryInput.props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: true } })
  salaryInput.props.onKeyDown({ key: 'Escape', keyCode: 229, nativeEvent: { isComposing: false } })
  assert.equal(saved.length, 0)
  assert.equal(closed, 0)

  // Non-composing Enter saves the updated ¥50k preset
  salaryInput.props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: false } })
  await Promise.resolve()
  assert.equal(saved.length, 1)
  assert.equal(saved[0].monthlySalary, 50000)
  assert.equal(saved[0].currency, '¥')
  assert.equal(closed, 1)
  hooks.unmount()
})

test('countLessonsToday distinguishes permission_denied, timeout, error, and ok', async () => {
  function runCalendar(error, stdout = '', stderr = '') {
    const { countLessonsToday } = loadTypeScript('electron/calendar.ts', {
      'node:child_process': {
        execFile(_cmd, _args, _opts, cb) {
          cb(error, stdout, stderr)
        },
      },
    })
    return countLessonsToday('中文课')
  }

  const okRes = await runCalendar(null, '中文课 1\n内部会议\n')
  assert.deepEqual(
    { lessons: okRes.lessons, available: okRes.available, reason: okRes.reason },
    { lessons: 1, available: true, reason: 'ok' },
  )

  const permErr = new Error('Command failed')
  const permRes = await runCalendar(
    permErr,
    '',
    'execution error: Not authorized to send Apple events to Calendar. (-1743)',
  )
  assert.equal(permRes.available, false)
  assert.equal(permRes.reason, 'permission_denied')

  const timeoutErr = Object.assign(new Error('Process killed'), { killed: true, signal: 'SIGTERM' })
  const timeoutRes = await runCalendar(timeoutErr, '', '')
  assert.equal(timeoutRes.available, false)
  assert.equal(timeoutRes.reason, 'timeout')

  const scriptErr = new Error('Calendar app syntax failure')
  const scriptRes = await runCalendar(scriptErr, '', 'syntax error: expected end of line')
  assert.equal(scriptRes.available, false)
  assert.equal(scriptRes.reason, 'error')
})

test('EarningsCardModal disables Export PNG when canvas 2D context fails', () => {
  const hooks = hookRuntime()
  const brokenCanvas = { width: 0, height: 0, getContext: () => null }
  let memoizedModel
  const reactWithCanvas = {
    ...hooks.react,
    useMemo(fn) {
      memoizedModel ??= fn()
      return memoizedModel
    },
    useRef() {
      return hooks.react.useRef(brokenCanvas)
    },
  }
  const { EarningsCardModal } = loadTypeScript('src/components/EarningsCardModal.tsx', {
    react: reactWithCanvas,
    '../lib/commercial': commercial,
  })
  const snapshot = {
    config: commercial.applyMilestonePreset(BASE_CONFIG, 'breakeven'),
    monitor: { status: 'working', idleSec: 0, activeApp: 'Code', switchCount: 0, permissionMissing: false },
    workMode: true,
    unlockedAchievements: [],
    earnings: {
      perMinute: 1, perSecond: 0.01, salaryEarnedToday: 200, lessonsToday: 0,
      lessonIncomeToday: 0, totalToday: 200, focusMinutes: 60, todayTarget: 454, lifetimeTotal: 1000,
    },
  }

  hooks.render(() => EarningsCardModal({ snapshot, onClose: () => {} }))
  const tree = hooks.flush()
  const exportBtn = findElements(tree, 'button').find((b) => String(b.props.children).includes('导出 PNG'))
  assert.ok(exportBtn, 'expected Export PNG button')
  assert.equal(exportBtn.props.disabled, true, 'Export PNG must stay disabled when canvas init fails')
  const alertBanner = findElements(tree, 'div').find((d) => d.props.role === 'alert')
  assert.ok(alertBanner, 'expected alert error banner on canvas init failure')
  hooks.unmount()
})

test('Settings rolls back overlayMode on IPC failure and protects dirty draft on first Escape', async () => {
  const hooks = hookRuntime()
  const reactWithMemo = { ...hooks.react, useMemo: (fn) => fn() }
  let closed = 0

  const { Settings } = loadTypeScript(
    'src/components/Settings.tsx',
    {
      react: reactWithMemo,
      '../lib/commercial': commercial,
      '../lib/format': format,
    },
    {
      window: {
        money: {
          setOverlayMode: async () => {
            throw new Error('IPC window switch failed')
          },
          setWorkMode: async () => {},
        },
      },
    },
  )

  hooks.render(() =>
    Settings({
      config: { ...BASE_CONFIG, overlayMode: 'fullscreen' },
      workMode: true,
      onSave: async () => {},
      onClose: () => {
        closed++
      },
    }),
  )

  let tree = hooks.flush()
  const floatingBtn = findElements(tree, 'button').find((b) => b.props.children === '悬浮窗')
  assert.ok(floatingBtn)
  floatingBtn.props.onClick()
  await settle()
  tree = hooks.flush()

  // Must rollback overlayMode back to 'fullscreen' and show an alert error
  const fullscreenBtnAfter = findElements(tree, 'button').find((b) => b.props.children === '全屏大字报')
  assert.equal(fullscreenBtnAfter.props.className.trim(), 'btn')
  const errBanner = findElements(tree, 'div').find((d) => d.props.role === 'alert')
  assert.ok(errBanner)
  assert.match(String(errBanner.props.children), /IPC window switch failed/)

  // Dirty draft: first Escape prompts confirmation without closing; second Escape closes
  const salaryInput = findElements(tree, 'input').find((inp) => inp.props.id === 'cfg-salary')
  salaryInput.props.onChange({ target: { value: '18888' } })
  tree = hooks.flush()
  findElements(tree, 'input').find((inp) => inp.props.id === 'cfg-salary').props.onKeyDown({
    key: 'Escape',
    nativeEvent: { isComposing: false },
  })
  tree = hooks.flush()
  assert.equal(closed, 0, 'first Escape on dirty draft must confirm instead of silently discarding')

  findElements(tree, 'input').find((inp) => inp.props.id === 'cfg-salary').props.onKeyDown({
    key: 'Escape',
    nativeEvent: { isComposing: false },
  })
  assert.equal(closed, 1, 'second Escape confirms discard and closes Settings')
  hooks.unmount()
})
