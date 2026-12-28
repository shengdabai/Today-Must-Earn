import { execFile } from 'node:child_process'

// 读取 Apple 日历今天的事件,统计「中文课」节数。
// 走 osascript 调用日历 App,无第三方依赖。首次需用户在系统设置授予日历权限。

export type CalendarStatusReason = 'ok' | 'permission_denied' | 'timeout' | 'error'

type OsascriptOutcome =
  | { ok: true; stdout: string }
  | { ok: false; reason: Exclude<CalendarStatusReason, 'ok'>; message: string }

const PERMISSION_DENIED_RE =
  /(?:-1743|not\s+authorized|not\s+permitted|operation\s+not\s+permitted|permission\s+denied|access\s+denied|tcc|不允许发送\s*Apple\s*事件|无权访问)/i
const TIMEOUT_RE = /(?:\bETIMEDOUT\b|timed?\s*out)/i

function classifyOsascriptFailure(
  err: Error & { killed?: boolean; signal?: string | null; code?: string | number | null },
  stderr: string,
): Exclude<CalendarStatusReason, 'ok'> {
  const combined = `${err.message || ''}\n${stderr || ''}`
  if (PERMISSION_DENIED_RE.test(combined)) {
    return 'permission_denied'
  }
  if (err.killed || err.signal === 'SIGTERM' || err.code === 'ETIMEDOUT' || TIMEOUT_RE.test(combined)) {
    return 'timeout'
  }
  return 'error'
}

function runOsascript(script: string): Promise<OsascriptOutcome> {
  return new Promise((resolve) => {
    execFile('osascript', ['-e', script], { timeout: 15000 }, (err, stdout, stderr) => {
      if (err) {
        const stderrText = typeof stderr === 'string' ? stderr.trim() : ''
        const reason = classifyOsascriptFailure(err, stderrText)
        resolve({
          ok: false,
          reason,
          message: stderrText || err.message || 'Calendar query failed',
        })
        return
      }
      resolve({ ok: true, stdout: stdout.trim() })
    })
  })
}

export interface CalendarResult {
  lessons: number
  available: boolean // 是否成功读到日历(权限/可用性)
  reason: CalendarStatusReason
  errorMessage?: string
}

// 返回今天所有日历事件标题(用换行分隔)
async function todayEventTitles(): Promise<
  | { ok: true; titles: string[] }
  | { ok: false; reason: Exclude<CalendarStatusReason, 'ok'>; message: string }
> {
  const script = `
set output to ""
set today to current date
set hours of today to 0
set minutes of today to 0
set seconds of today to 0
set tomorrow to today + (1 * days)
tell application "Calendar"
  repeat with cal in calendars
    set evs to (every event of cal whose start date ≥ today and start date < tomorrow)
    repeat with ev in evs
      set output to output & (summary of ev) & "\n"
    end repeat
  end repeat
end tell
return output`
  const out = await runOsascript(script)
  if (!out.ok) return out
  if (!out.stdout) return { ok: true, titles: [] }
  return {
    ok: true,
    titles: out.stdout.split('\n').map((s) => s.trim()).filter(Boolean),
  }
}

export async function countLessonsToday(keyword: string): Promise<CalendarResult> {
  try {
    const query = await todayEventTitles()
    // 列出日历成功不代表事件查询成功;失败时让主进程保留同日缓存。
    if (!query.ok) {
      return {
        lessons: 0,
        available: false,
        reason: query.reason,
        errorMessage: query.message,
      }
    }
    const kw = keyword.trim()
    const lessons = kw
      ? query.titles.filter((t) => t.includes(kw)).length
      : query.titles.length
    return { lessons, available: true, reason: 'ok' }
  } catch (err) {
    return {
      lessons: 0,
      available: false,
      reason: 'error',
      errorMessage: err instanceof Error ? err.message : 'Calendar query failed',
    }
  }
}
