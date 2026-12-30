import assert from 'node:assert/strict'
import { test } from 'node:test'
import { finishSum } from '../src/sums.js'

test('a sum is finished when the model reaches the equals sign', () => {
  for (const [sum, result] of [
    ['Answer: 1,456 + 542 =', '1,998'],
    ['The bowl and the cup were $15 + $5 + $10 + $20 =', '$50'],
    ['(75 + 78 + 55 + 58 + 32) / 5 =', '59.6'],
    ['(30 - 24) / 30 * 100 =', '20'],
    ['It cost $300 - $30 =', '$270'],
    ['On 3 May I read 440 pages + 416 pages =', '856'],
    ['2 x 3 =', '6'],
    ['15 + 5 = 20 + 10 =', '30'],
    ['12.5 hours + 2 hours =', '14.5'],
    ['9 years - 4 years and 3 months =', '4 years 9 months'],
    ['1 hour 4 minutes - 34 minutes =', '30 minutes'],
    ['24 - 30 =', '-6'],
    ['$5 (cup) + $10 (chews, 2 packs) =', '$15'],
  ])
    assert.equal(finishSum(sum), result, sum)
})

test('the days between two dates are counted', () => {
  assert.equal(
    finishSum('19 January 2023 to 10 April 2023 ='),
    '81 days or 11.6 weeks or 2.7 months',
  )
  assert.equal(
    finishSum('- [Monday 20 March 2023] to [Monday 27 March 2023] ='),
    '7 days or 1 weeks',
  )
})

test('anything that isn’t a sum is left alone', () => {
  for (const text of [
    'I paid $15 + $5',
    'happiness =',
    '5 =',
    'a room of 12 people =',
    '8 / 0 =',
    '3 + =',
    'cups, some + 5 + 10 =',
    '2 months + 3 days =',
    'x = ',
  ])
    assert.equal(finishSum(text), '', text)
})
