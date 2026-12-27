/**
 * When a goal's periods start and end, and when a goal needs a nudge.
 * Used by the server, the reminder job and the dashboard, so all three agree.
 *
 * Everything works on calendar days in the person's own time zone, written as
 * 'YYYY-MM-DD'. Days have no clock, so daylight saving can't shift them, and
 * the strings sort in date order.
 */
import { type Goal } from 'wasp/entities'

export type Day = string

type Schedule = Pick<
  Goal,
  'frequency' | 'cycleLength' | 'cycleUnit' | 'startDate' | 'endDate'
>
type Target = Pick<Goal, 'type' | 'targetValue' | 'isReverse'>

export type Period = {
  /** First day of the period. */
  start: Day
  /** First day of the next period. */
  end: Day
  /** 0 for the first cycle. Always 0 for calendar days, weeks and months. */
  index: number
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

export function isTimeZone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== 'string' || !timeZone) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

function localParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date)
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]))
}

/** The calendar day a moment falls on in a time zone. */
export function localDay(date: Date, timeZone: string): Day {
  const { year, month, day } = localParts(date, timeZone)
  return `${year}-${month}-${day}`
}

/** The wall-clock time in a time zone, as 'HH:MM'. */
export function localTime(date: Date, timeZone: string): string {
  const { hour, minute } = localParts(date, timeZone)
  return `${hour}:${minute}`
}

/** A moment around the middle of a calendar day in a time zone. */
export function middleOf(day: Day, timeZone: string): Date {
  const noon = new Date(`${day}T12:00:00.000Z`)
  const { hour, minute } = localParts(noon, timeZone)
  const daysOff = daysBetween(day, localDay(noon, timeZone))
  const minutesOff = daysOff * 24 * 60 + (Number(hour) - 12) * 60 + +minute
  return new Date(noon.getTime() - minutesOff * 60 * 1000)
}

/** Goal dates come from a date picker and are stored as midnight UTC. */
export function storedDay(date: Date): Day {
  return new Date(date).toISOString().slice(0, 10)
}

function toDate(day: Day): Date {
  return new Date(`${day}T00:00:00.000Z`)
}

export function addDays(day: Day, count: number): Day {
  return storedDay(new Date(toDate(day).getTime() + count * MS_PER_DAY))
}

/** Keeps to the end of shorter months: 31 January + 1 month = 28 February. */
export function addMonths(day: Day, count: number): Day {
  const date = toDate(day)
  const dayOfMonth = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + count)
  const lastDay = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate()
  date.setUTCDate(Math.min(dayOfMonth, lastDay))
  return storedDay(date)
}

export function daysBetween(from: Day, to: Day): number {
  return Math.round(
    (toDate(to).getTime() - toDate(from).getTime()) / MS_PER_DAY,
  )
}

function dayOfWeek(day: Day): number {
  return toDate(day).getUTCDay() // 0 = Sunday
}

function dayOfMonth(day: Day): number {
  return toDate(day).getUTCDate()
}

function dayCycle(anchor: Day, today: Day, length: number): Period {
  const index = Math.max(0, Math.floor(daysBetween(anchor, today) / length))
  return {
    start: addDays(anchor, index * length),
    end: addDays(anchor, (index + 1) * length),
    index,
  }
}

function monthCycle(anchor: Day, today: Day, length: number): Period {
  // Always count from the anchor, so a goal begun on the 31st stays on it.
  let index = Math.max(
    0,
    Math.floor(daysBetween(anchor, today) / (31 * length)),
  )
  while (addMonths(anchor, (index + 1) * length) <= today) index++
  return {
    start: addMonths(anchor, index * length),
    end: addMonths(anchor, (index + 1) * length),
    index,
  }
}

/** The period a day belongs to, or null for goals that never reset. */
export function getPeriod(goal: Schedule, today: Day): Period | null {
  const anchor = storedDay(goal.startDate)
  switch (goal.frequency) {
    case 'DAILY':
      return { start: today, end: addDays(today, 1), index: 0 }
    case 'WEEKLY': {
      const start = addDays(today, -dayOfWeek(today))
      return { start, end: addDays(start, 7), index: 0 }
    }
    case 'MONTHLY': {
      const start = `${today.slice(0, 8)}01`
      return { start, end: addMonths(start, 1), index: 0 }
    }
    case 'ANNUAL':
      return monthCycle(anchor, today, 12)
    case 'CUSTOM': {
      const length = goal.cycleLength
      if (!length || length < 1) return null
      if (goal.cycleUnit === 'days') return dayCycle(anchor, today, length)
      if (goal.cycleUnit === 'weeks') return dayCycle(anchor, today, length * 7)
      if (goal.cycleUnit === 'months') return monthCycle(anchor, today, length)
      return null
    }
    default:
      return null
  }
}

/** Whether a check-in still counts today. */
export function countsToday(
  goal: Schedule,
  checkInDay: Day,
  today: Day,
): boolean {
  const period = getPeriod(goal, today)
  if (!period || checkInDay >= period.start) return true
  // Check-ins made before the start date belong to the first cycle.
  const isCycle = goal.frequency === 'ANNUAL' || goal.frequency === 'CUSTOM'
  return isCycle && period.index === 0
}

function hasEnded(goal: Schedule, today: Day): boolean {
  return goal.endDate != null && today > storedDay(goal.endDate)
}

/** First day of the last quarter of a period. */
function lastQuarter({ start, end }: Period): Day {
  const length = daysBetween(start, end)
  return addDays(start, Math.min(Math.ceil(length * 0.75), length - 1))
}

/** Whether there is still something to do in the current period. */
export function isBehind(
  goal: Schedule & Target,
  value: number | null,
  today: Day,
): boolean {
  if (goal.frequency === 'ANNUAL') {
    if (goal.type !== 'COUNTABLE' || !goal.targetValue || goal.isReverse) {
      return false
    }
    const period = getPeriod(goal, today)!
    const pace =
      daysBetween(period.start, today) / daysBetween(period.start, period.end)
    return (value ?? 0) < Math.floor(pace * goal.targetValue)
  }
  if (goal.type === 'YES_NO') return !value
  // With no target, or when lower is better, only a missing check-in counts.
  if (!goal.targetValue || goal.isReverse) return value === null
  return (value ?? 0) < goal.targetValue
}

/** Whether a goal still needs a check-in today. */
export function needsAttention(
  goal: Schedule & Target,
  value: number | null,
  today: Day,
): boolean {
  if (hasEnded(goal, today)) return false
  const period = getPeriod(goal, today)
  if (!period || !isBehind(goal, value, today)) return false
  switch (goal.frequency) {
    case 'WEEKLY':
      return dayOfWeek(today) >= 4 // Thursday or later
    case 'MONTHLY':
      return dayOfMonth(today) >= 25
    case 'CUSTOM':
      return today >= lastQuarter(period)
    default:
      return true
  }
}

/** Whether a goal is listed under "today": anything daily, and anything due. */
export function isForToday(
  goal: Schedule & Target,
  value: number | null,
  today: Day,
): boolean {
  if (hasEnded(goal, today)) return false
  return goal.frequency === 'DAILY' || needsAttention(goal, value, today)
}

/**
 * The first day of the current reminder window, or null when no email is due.
 * One email is sent per window. Weekly goals are nudged on Thursday, monthly
 * goals on the 25th and annual goals on the 1st of a month.
 */
export function reminderWindow(
  goal: Schedule & Target,
  value: number | null,
  today: Day,
): Day | null {
  if (hasEnded(goal, today) || !isBehind(goal, value, today)) return null
  const period = getPeriod(goal, today)
  if (!period) return null
  switch (goal.frequency) {
    case 'DAILY':
      return today
    case 'WEEKLY':
      return dayOfWeek(today) === 4 ? today : null
    case 'MONTHLY':
      return dayOfMonth(today) === 25 ? today : null
    case 'ANNUAL':
      return dayOfMonth(today) === 1 ? today : null
    case 'CUSTOM': {
      const start = lastQuarter(period)
      return today >= start ? start : null
    }
    default:
      return null
  }
}
