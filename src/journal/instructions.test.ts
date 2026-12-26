import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  checkAnswer,
  describeEntry,
  type ReaderGoal,
  type ReaderInput,
} from './instructions'

const goal = (overrides: Partial<ReaderGoal> = {}): ReaderGoal => ({
  id: 'run',
  name: 'run',
  type: 'COUNTABLE',
  frequency: 'WEEKLY',
  cycleLength: null,
  cycleUnit: null,
  startDate: new Date('2026-01-01T00:00:00Z'),
  endDate: null,
  targetValue: 3,
  isReverse: false,
  ...overrides,
})

const input = (overrides: Partial<ReaderInput> = {}): ReaderInput => ({
  entry: 'Ran before work. Didn’t have coffee.',
  today: '2026-11-18',
  time: '21:40',
  goals: [goal()],
  totalOn: () => null,
  recorded: [],
  ...overrides,
})

const update = (overrides: object = {}) => ({
  goal: 1,
  day: '2026-11-18',
  change: 'add',
  amount: 1,
  quote: 'Ran before work',
  sure: true,
  ...overrides,
})

const check = (updates: object[], overrides: Partial<ReaderInput> = {}) =>
  checkAnswer({ updates }, input(overrides)).map(
    ({ goalId, day, amount, sure }) => [goalId, day, amount, sure],
  )

test('a clear update goes through', () => {
  assert.deepEqual(check([update()]), [['run', '2026-11-18', 1, true]])
})

test('answers that do not fit are dropped', () => {
  const bad = [
    { goal: 2 },
    { goal: 0 },
    { day: '2026-11-19' },
    { day: '2026-01-02' },
    { day: 'yesterday' },
    { amount: -1 },
    { amount: 'lots' },
    { amount: 0 },
    { quote: null },
  ]
  for (const overrides of bad) assert.deepEqual(check([update(overrides)]), [])
  assert.throws(() => checkAnswer({}, input()))
  assert.throws(() => checkAnswer(null, input()))
})

test('a quote that is not in the entry needs a tap', () => {
  assert.equal(check([update({ quote: 'Went for a run' })])[0][3], false)
  assert.equal(check([update({ quote: '' })])[0][3], false)
  assert.equal(check([update({ quote: "didn't  have coffee" })])[0][3], true)
})

test('a stated total adds only what is missing', () => {
  const total = update({ change: 'total', amount: 8 })
  assert.equal(check([total], { totalOn: () => 6 })[0][2], 2)
  assert.deepEqual(check([total], { totalOn: () => 8 }), [])
  assert.deepEqual(check([total], { totalOn: () => 9 }), [])
})

test('several on one day are added up', () => {
  assert.deepEqual(check([update(), update({ amount: 2 })]), [
    ['run', '2026-11-18', 3, true],
  ])
  assert.deepEqual(check([update({ amount: 5, sure: false }), update()]), [
    ['run', '2026-11-18', 1, true],
  ])
})

test('yes/no goals are done once per period', () => {
  const goals = [goal({ type: 'YES_NO', targetValue: null })]
  const twice = [update({ amount: 7 }), update({ day: '2026-11-16' })]
  assert.deepEqual(check(twice, { goals }), [['run', '2026-11-18', 1, true]])
  assert.deepEqual(check([update()], { goals, totalOn: () => 1 }), [])
  const lastWeek = [update(), update({ day: '2026-11-14' })]
  assert.equal(check(lastWeek, { goals }).length, 2)
})

test('none counts for goals where lower is better', () => {
  const goals = [goal({ isReverse: true })]
  assert.equal(check([update({ amount: 0 })], { goals })[0][2], 0)
})

test('goals that have ended are left alone', () => {
  const goals = [goal({ endDate: new Date('2026-11-17T00:00:00Z') })]
  const updates = [update(), update({ day: '2026-11-17' })]
  assert.deepEqual(check(updates, { goals }), [['run', '2026-11-17', 1, true]])
})

test('the message names weekdays correctly', () => {
  const message = describeEntry(input())
  assert.match(message, /^Written Wednesday 2026-11-18 at 21:40\./)
  assert.match(message, /2026-11-17 Tuesday \(yesterday\)/)
  assert.match(message, /1\. "run" \(count, target 3; every week/)
})
