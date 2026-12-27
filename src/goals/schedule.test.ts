import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addMonths,
  countsToday,
  getPeriod,
  isBehind,
  isForToday,
  isTimeZone,
  localDay,
  localTime,
  middleOf,
  needsAttention,
  reminderWindow,
} from './schedule'

type TestGoal = Parameters<typeof reminderWindow>[0]

const goal = (overrides: Partial<TestGoal> = {}): TestGoal => ({
  type: 'COUNTABLE',
  frequency: 'DAILY',
  targetValue: 3,
  isReverse: false,
  cycleLength: null,
  cycleUnit: null,
  startDate: new Date('2026-01-15T00:00:00Z'),
  endDate: null,
  ...overrides,
})

test('a moment falls on the right local day and time', () => {
  const moment = new Date('2026-03-08T07:30:00Z')
  assert.equal(localDay(moment, 'America/Los_Angeles'), '2026-03-07')
  assert.equal(localTime(moment, 'America/Los_Angeles'), '23:30')
  assert.equal(localDay(moment, 'Pacific/Kiritimati'), '2026-03-08')
  assert.equal(localDay(moment, 'Pacific/Pago_Pago'), '2026-03-07')
  assert.equal(localTime(new Date('2026-01-01T00:05:00Z'), 'UTC'), '00:05')
})

test('the middle of a day is on that day in every zone', () => {
  const zones = ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata']
  for (const zone of [...zones, 'America/New_York', 'UTC']) {
    for (const day of ['2026-03-08', '2026-11-01', '2026-12-31']) {
      assert.equal(localDay(middleOf(day, zone), zone), day)
      assert.equal(localTime(middleOf(day, zone), zone), '12:00')
    }
  }
})

test('unknown time zones are rejected', () => {
  assert.equal(isTimeZone('Asia/Kolkata'), true)
  for (const bad of ['Mars/Olympus', '', null, undefined, 5]) {
    assert.equal(isTimeZone(bad), false)
  }
})

test('months keep to the end of shorter months', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28')
  assert.equal(addMonths('2024-02-29', 12), '2025-02-28')
  assert.equal(addMonths('2026-11-30', 3), '2027-02-28')
})

test('periods start and end on calendar days', () => {
  const periodOf = (overrides: Partial<TestGoal>, today: string) => {
    const period = getPeriod(goal(overrides), today)
    return period && [period.start, period.end]
  }
  assert.deepEqual(periodOf({ frequency: 'WEEKLY' }, '2026-12-26'), [
    '2026-12-20',
    '2026-12-27',
  ])
  assert.deepEqual(periodOf({ frequency: 'WEEKLY' }, '2026-12-27'), [
    '2026-12-27',
    '2027-01-03',
  ])
  assert.deepEqual(periodOf({ frequency: 'MONTHLY' }, '2026-12-31'), [
    '2026-12-01',
    '2027-01-01',
  ])
  assert.deepEqual(periodOf({ frequency: 'ANNUAL' }, '2027-01-14'), [
    '2026-01-15',
    '2027-01-15',
  ])
  assert.deepEqual(periodOf({ frequency: 'ANNUAL' }, '2027-01-15'), [
    '2027-01-15',
    '2028-01-15',
  ])
  assert.equal(periodOf({ frequency: 'ONE_TIME' }, '2027-01-15'), null)
})

test('monthly cycles from the 31st do not drift', () => {
  const custom = goal({
    frequency: 'CUSTOM',
    cycleLength: 1,
    cycleUnit: 'months',
    startDate: new Date('2026-01-31T00:00:00Z'),
  })
  assert.equal(getPeriod(custom, '2026-02-27')?.start, '2026-01-31')
  assert.equal(getPeriod(custom, '2026-02-28')?.start, '2026-02-28')
  assert.equal(getPeriod(custom, '2026-03-31')?.start, '2026-03-31')
  assert.equal(getPeriod(custom, '2036-01-31')?.index, 120)
})

test('check-ins last until their period ends', () => {
  const weekly = goal({ frequency: 'WEEKLY' })
  assert.equal(countsToday(weekly, '2026-12-20', '2026-12-26'), true)
  assert.equal(countsToday(weekly, '2026-12-20', '2026-12-27'), false)
  assert.equal(countsToday(goal(), '2026-12-25', '2026-12-26'), false)

  const once = goal({ frequency: 'ONE_TIME' })
  assert.equal(countsToday(once, '2020-01-01', '2026-12-26'), true)

  // Checked in the day before the goal officially starts.
  const annual = goal({ frequency: 'ANNUAL' })
  assert.equal(countsToday(annual, '2026-01-14', '2026-06-01'), true)
  assert.equal(countsToday(annual, '2026-01-14', '2027-01-15'), false)
})

test('a goal is behind until it is done', () => {
  assert.equal(isBehind(goal(), 2, '2026-12-26'), true)
  assert.equal(isBehind(goal(), 3, '2026-12-26'), false)
  assert.equal(isBehind(goal({ type: 'YES_NO' }), 0, '2026-12-26'), true)
  assert.equal(isBehind(goal({ type: 'YES_NO' }), 1, '2026-12-26'), false)
  assert.equal(isBehind(goal({ isReverse: true }), 9, '2026-12-26'), false)
  assert.equal(isBehind(goal({ isReverse: true }), null, '2026-12-26'), true)

  const books = goal({ frequency: 'ANNUAL', targetValue: 12 })
  assert.equal(isBehind(books, 5, '2026-07-20'), true)
  assert.equal(isBehind(books, 6, '2026-07-20'), false)
})

test('reminders go out on the promised days', () => {
  const weekly = goal({ frequency: 'WEEKLY' })
  assert.equal(reminderWindow(weekly, 1, '2026-12-23'), null)
  assert.equal(reminderWindow(weekly, 1, '2026-12-24'), '2026-12-24')
  assert.equal(reminderWindow(weekly, 3, '2026-12-24'), null)
  assert.equal(reminderWindow(weekly, 1, '2026-12-25'), null)

  const monthly = goal({ frequency: 'MONTHLY' })
  assert.equal(reminderWindow(monthly, 1, '2026-12-25'), '2026-12-25')
  assert.equal(reminderWindow(monthly, 1, '2026-12-26'), null)

  const books = goal({ frequency: 'ANNUAL', targetValue: 12 })
  assert.equal(reminderWindow(books, 1, '2026-08-01'), '2026-08-01')
  assert.equal(reminderWindow(books, 1, '2026-08-02'), null)

  const cycle = goal({
    frequency: 'CUSTOM',
    cycleLength: 8,
    cycleUnit: 'days',
  })
  assert.equal(reminderWindow(cycle, 1, '2026-01-20'), null)
  assert.equal(reminderWindow(cycle, 1, '2026-01-21'), '2026-01-21')
  assert.equal(reminderWindow(cycle, 1, '2026-01-22'), '2026-01-21')

  assert.equal(
    reminderWindow(goal({ frequency: 'ONE_TIME' }), null, '2026-12-26'),
    null,
  )
})

test('goals go quiet after their end date', () => {
  const ended = goal({ endDate: new Date('2026-12-25T00:00:00Z') })
  assert.equal(reminderWindow(ended, 0, '2026-12-25'), '2026-12-25')
  assert.equal(reminderWindow(ended, 0, '2026-12-26'), null)
  assert.equal(needsAttention(ended, 0, '2026-12-26'), false)
  assert.equal(isForToday(ended, 0, '2026-12-26'), false)
})

test('today lists daily goals all day and others once they are due', () => {
  assert.equal(isForToday(goal(), 3, '2026-12-23'), true)
  const weekly = goal({ frequency: 'WEEKLY' })
  assert.equal(isForToday(weekly, 1, '2026-12-23'), false)
  assert.equal(isForToday(weekly, 1, '2026-12-24'), true)
  assert.equal(isForToday(weekly, 3, '2026-12-24'), false)
})
