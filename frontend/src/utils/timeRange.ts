export const LAST_24_HOURS_PRESET = 'last24Hours'

export interface ExactTimeWindow {
  start_time: string
  end_time: string
}

export function formatLocalDateString(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function createRolling24HoursWindow(now = new Date()): ExactTimeWindow {
  const endMs = Math.floor(now.getTime() / 1000) * 1000
  const end = new Date(endMs)
  const start = new Date(endMs - 24 * 60 * 60 * 1000)
  return {
    start_time: start.toISOString(),
    end_time: end.toISOString(),
  }
}

export function getRolling24HoursRange(now = new Date()): {
  start: string
  end: string
  window: ExactTimeWindow
} {
  const endMs = Math.floor(now.getTime() / 1000) * 1000
  const end = new Date(endMs)
  const start = new Date(endMs - 24 * 60 * 60 * 1000)
  return {
    start: formatLocalDateString(start),
    end: formatLocalDateString(end),
    window: {
      start_time: start.toISOString(),
      end_time: end.toISOString(),
    },
  }
}
