import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findDay, readNotes } from '../src/import.js'

test('finds the day in names and headings', () => {
  assert.equal(findDay('2024-03-09.md'), '2024-03-09')
  assert.equal(findDay('20240309 walk.txt'), '2024-03-09')
  assert.equal(findDay('Saturday, 9 March 2024'), '2024-03-09')
  assert.equal(findDay('Sept 3rd, 2023'), '2023-09-03')
  assert.equal(findDay('2024-02-31'), null)
  assert.equal(findDay('call 2024 times'), null)
})

test('a dated file is one entry', () => {
  assert.deepEqual(
    readNotes('2024-03-09.md', 'Saw Ana.\n\nRain.', '2026-01-01'),
    [{ day: '2024-03-09', text: 'Saw Ana.\n\nRain.' }],
  )
})

test('one long file with a heading per day is many entries', () => {
  const text =
    '# 2023\n\n## 2023-01-05\nSwam.\n\n## 7 January 2023\nCooked for Ana.\nShe liked it.\n'
  assert.deepEqual(readNotes('diary.md', text, '2026-01-01'), [
    { day: '2023-01-05', text: 'Swam.' },
    { day: '2023-01-07', text: 'Cooked for Ana.\nShe liked it.' },
  ])
})

test('a sentence that mentions a date does not split an entry', () => {
  const text = 'Booked flights for 12 May 2024 with Ana.\nThen slept.'
  assert.equal(readNotes('2024-03-09.md', text, '2026-01-01').length, 1)
})

test('front matter gives the date and stays out of the entry', () => {
  assert.deepEqual(
    readNotes(
      'walk.md',
      '---\ntitle: x\ndate: 2022-07-01\n---\nLong walk.',
      '2026-01-01',
    ),
    [{ day: '2022-07-01', text: 'Long walk.' }],
  )
})

test('a Day One export keeps the day where it was written', () => {
  const file = JSON.stringify({
    entries: [
      {
        creationDate: '2024-03-10T02:00:00Z',
        timeZone: 'America/New_York',
        text: 'Late night\\. ![](dayone-moment://A1)',
      },
      { creationDate: '2024-03-11T02:00:00Z' },
    ],
  })
  assert.deepEqual(readNotes('Journal.json', file, '2026-01-01'), [
    { day: '2024-03-09', text: 'Late night.' },
  ])
})

test('other JSON is refused in plain words', () => {
  assert.throws(
    () => readNotes('x.json', '{"a":1}', '2026-01-01'),
    /isn’t a Day One export/,
  )
})
