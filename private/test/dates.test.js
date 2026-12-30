import assert from 'node:assert/strict'
import { test } from 'node:test'
import { explainDates } from '../src/dates.js'

// 11 June 2025 is a Wednesday.
const cases = {
  'saw her yesterday': 'yesterday [Tuesday 10 June 2025]',
  'ran last Saturday': 'last Saturday [Saturday 7 June 2025]',
  'ran last Wednesday': 'last Wednesday [Wednesday 4 June 2025]',
  '5 days ago I ran': '5 days ago [Friday 6 June 2025] I ran',
  'two weeks ago': 'two weeks ago [around 28 May 2025]',
  'about a month ago': 'a month ago [2 May 2025 to 22 May 2025]',
  'moved last month': 'last month [1 May 2025 to 31 May 2025]',
  'last weekend': 'last weekend [around 8 June 2025]',
  'last week': 'last week [2 June 2025 to 10 June 2025]',
  'in the past month': 'past month [12 May 2025 to 11 June 2025]',
  'in mid-February': 'mid-February [11 February 2025 to 20 February 2025]',
  'the last time I ran': 'the last time I ran',
  'long ago': 'long ago',
}
for (const [text, expected] of Object.entries(cases))
  test(text, () => {
    const result = explainDates(text, '2025-06-11')
    assert.ok(result.includes(expected), result)
  })

test('last weekend, said on a Sunday, is the one before', () => {
  assert.match(explainDates('last weekend', '2025-06-15'), /around 8 June 2025/)
})

test('dates without a year get the nearest one', () => {
  assert.equal(
    explainDates('since 3/27, not 2/10, and December 30th', '2023-01-19'),
    'since 3/27 [Monday 27 March 2023], not 2/10, and December 30th [Friday 30 December 2022]',
  )
  assert.equal(
    explainDates('May 5, 2020 at May 5:30', '2023-01-19'),
    'May 5, 2020 at May 5:30',
  )
})

test('3/8 is a date only after a word like "on", and only when one reading is recent', () => {
  assert.equal(
    explainDates('bought on the 3/8, used 3/8 cup', '2023-03-29'),
    'bought on the 3/8 [Wednesday 8 March 2023], used 3/8 cup',
  )
  assert.equal(explainDates('bought on 5/6', '2023-05-20'), 'bought on 5/6')
})
