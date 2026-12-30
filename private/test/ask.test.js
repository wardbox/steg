import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ask,
  choosePieces,
  focus,
  findSources,
  kindOf,
  findRepeats,
  missingNames,
  workOut,
  writePrompt,
} from '../src/ask.js'
import {
  buildSearch,
  fuse,
  pieceText,
  terms,
  wordSearch,
} from '../src/search.js'

const piece = (entryId, day, text) => ({
  entryId,
  day,
  text,
  vector: new Float32Array([1, 0]),
})
const journal = [
  piece(
    1,
    '2025-04-12',
    'Paid the plumber $180 for the kitchen leak. Slept badly.',
  ),
  piece(
    2,
    '2025-05-02',
    'Dad’s birthday. We drove to the lake. I gave him the wool hat.',
  ),
  piece(
    3,
    '2025-08-14',
    'Plumber came back, replaced the pipe under the sink. $420. Expensive month.',
  ),
]

test('different forms of a word match', () => {
  assert.deepEqual(terms('Swimming, swam, swims'), ['swim', 'swim', 'swim'])
  assert.deepEqual(terms('Zoë’s café'), terms('zoë’s café'))
  assert.ok(wordSearch(['I paid Ana', 'rain'])('Who did I pay?')[0] > 0)
})

test('long entries are split without losing words', () => {
  const text = Array.from(
    { length: 400 },
    (_, i) => `Sentence number ${i} is here.`,
  ).join(' ')
  const pieces = pieceText(text)
  assert.ok(pieces.length > 5 && pieces.every(p => p.length <= 1100))
  assert.equal(pieces.join(' '), text)
  assert.equal(pieceText('x'.repeat(3000)).join('').length, 3000)
})

test('being high in several rankings beats being top of one', () => {
  assert.equal(
    fuse([
      [1, 2],
      [3, 2],
    ])[0],
    2,
  )
})

test('the page is filled best first and read in date order', () => {
  assert.deepEqual(
    choosePieces(journal, [2, 0, 1], 220).map(p => p.entryId),
    [1, 3],
  )
})

test('the page says how long ago each entry was', () => {
  const { request } = writePrompt('How much?', '2025-08-15', journal)
  assert.match(request, /12 April 2025 \(125 days ago, about 4 months\)/)
  assert.match(request, /14 August 2025 \(yesterday\)/)
})

test('quotes are the person’s own words, with the amount beside them', () => {
  const reply =
    'Notes:\n- 12 April 2025: paid plumber $180 for kitchen leak\n- 14 August 2025: plumber replaced pipe, $420\nAnswer: You paid the plumber $600.'
  assert.deepEqual(
    findSources('How much did I pay the plumber?', reply, journal),
    [
      {
        id: 1,
        day: '2025-04-12',
        quote: 'Paid the plumber $180 for the kitchen leak.',
      },
      {
        id: 3,
        day: '2025-08-14',
        quote: 'Plumber came back, replaced the pipe under the sink. $420.',
      },
    ],
  )
})

test('entries that have nothing to do with the question are left out', () => {
  const reply =
    'Notes:\n- 12 April 2025: paid the plumber $180\n- 2 May 2025: gave him the wool hat\nAnswer: You gave Dad a wool hat.'
  assert.deepEqual(
    findSources('What did I give Dad for his birthday?', reply, journal).map(
      s => s.id,
    ),
    [2],
  )
})

test('an answer that isn’t in the journal has no quotes', () => {
  for (const answer of [
    'The journal does not mention Ben.',
    'Your journal doesn’t say anything about Ben; no entries include that name.',
    'There is no record of Ben.',
  ])
    assert.deepEqual(
      findSources(
        'When did Ben visit?',
        `Notes:\n- 2 May 2025: drove to the lake with Dad\nAnswer: ${answer}`,
        journal,
      ),
      [],
    )
})

test('an answer arrives in parts and ends with its quotes', async () => {
  const models = {
    embed: async texts => texts.map(() => new Float32Array([1, 0])),
    rank: async (_, texts) => texts.map(text => (/hat/.test(text) ? 1 : 0)),
    async *read() {
      yield* [
        'Notes:\n- 2 May 2025: gave him the wool hat\n',
        'Answer: A wool',
        ' hat.',
      ]
    },
  }
  const messages = []
  for await (const message of ask({
    question: 'What did I give Dad?',
    today: '2026-01-01',
    search: buildSearch(journal),
    models,
  }))
    messages.push(message)
  assert.deepEqual(messages, [
    { reading: 3 },
    { answer: 'A wool' },
    { answer: 'A wool hat.' },
    {
      answer: 'A wool hat.',
      sources: [
        { id: 2, day: '2025-05-02', quote: 'I gave him the wool hat.' },
      ],
      done: true,
    },
  ])
})

test('an answer that starts over is cut off there', async () => {
  let stopped
  const models = {
    embed: async texts => texts.map(() => new Float32Array([1, 0])),
    rank: async (_, texts) => texts.map(() => 0),
    async *read(_, { stop }) {
      const reply = 'Notes:\n- Wait, a hat\n\nAnswer: 2 hats\n\nWait, let me'
      stopped = [stop(reply.slice(0, 40)), stop(reply)]
      yield reply
    },
    async *think() {},
  }
  let last
  for await (last of ask({
    question: 'How many hats do I have?',
    today: '2026-01-01',
    search: buildSearch(journal),
    models,
  }));
  assert.equal(last.answer, '2 hats')
  assert.deepEqual(stopped, [false, true])
})

test('a count is checked against the notes before it stands', async () => {
  let page
  const models = {
    embed: async texts => texts.map(() => new Float32Array([1, 0])),
    rank: async (_, texts) => texts.map(text => (/hat/.test(text) ? 1 : 0)),
    async *read() {
      yield 'Notes:\n- 2 May 2025: gave him the wool hat\n\nAnswer: 3 hats'
    },
    async *think(request) {
      page = request.request
      yield* ['Only one was given.</', 'think>I gave **one** hat.']
    },
  }
  const messages = []
  for await (const message of ask({
    question: 'How many hats did I give Dad?',
    today: '2026-01-01',
    search: buildSearch(journal),
    models,
  }))
    messages.push(message)
  assert.match(page, /^Notes:\n- 2 May 2025: gave him the wool hat\n/)
  assert.match(page, /Question: How many hats did I give Dad\?$/)
  assert.deepEqual(messages.at(-2), { answer: '3 hats', checking: true })
  assert.equal(messages.at(-1).answer, 'I gave one hat.')
  assert.equal(messages.at(-1).sources[0].quote, 'I gave him the wool hat.')
})

test('sums and time gaps are done by code', () => {
  const dates = '- 20 March 2023: accepted\n- 27 March 2023: first session'
  assert.equal(
    workOut('How many weeks had passed when I started?', dates, '2023-04-19'),
    'Worked out: 20 March 2023 to 27 March 2023 is 7 days or 1 weeks.',
  )
  assert.equal(
    workOut(
      'How much did I spend?',
      '- car wash $15\n- ticket $1,050.50',
      '2023-04-19',
    ),
    'Worked out: $15 + $1050.5 = $1065.5.',
  )
  for (const question of [
    'What did I cook a couple of days ago?',
    'How long did the move take?',
  ])
    assert.equal(workOut(question, dates, '2023-04-19'), '')
})

test('each kind of question gets its own rule', () => {
  const kinds = {
    'Where do I keep my old sneakers?': 'changed',
    'How many eggs did you say we need?': 'said',
    'How many dinner parties have I been to?': 'list',
    'What is the order of the museums I visited?': 'order',
    'How many weeks passed before I started?': 'gap',
    'Any tips for getting around Tokyo?': 'advice',
  }
  for (const [question, kind] of Object.entries(kinds))
    assert.equal(kindOf(question), kind, question)
})

test('notes are put in date order, by the day things happened', () => {
  const notes = [
    'Notes:',
    '- Saturday 1 April 2023 (39 days ago): used the coupon',
    '- Saturday 15 April 2023: signed up',
    '- Thursday 20 April 2023: got the gift card last week [Monday 10 April 2023]',
  ].join('\n')
  assert.equal(
    workOut('What is the order of these events?', notes, '2023-05-10'),
    'Worked out: earliest to latest: (1) 1 April 2023, used the coupon; (2) 10 April 2023, got the gift card last week [Monday 10 April 2023]; (3) 15 April 2023, signed up.',
  )
  assert.match(
    workOut(
      'How many days ago did I sign up?',
      notes.split('\n')[2],
      '2023-05-10',
    ),
    /is 25 days/,
  )
})

test('the sentences that matter are marked, and short entries stay whole', async () => {
  const pieces = [
    {
      entryId: 1,
      day: '2025-01-01',
      text: 'Rain all day. I bought a gown. It was $800. Soup for tea.',
    },
    {
      entryId: 2,
      day: '2025-01-02',
      text: 'A long walk. Later, by the way, I bought boots.',
    },
  ]
  const rank = async (_, texts) =>
    texts.map(text => (/\$800/.test(text) ? 3 : /boots/.test(text) ? 2 : 0))
  const chosen = await focus('What did I buy?', pieces, [1, 0], rank, {
    focused: 60,
    marks: 2,
  })
  assert.deepEqual(
    chosen.map(({ entryId, shown }) => [entryId, shown]),
    [[1, 'Rain all day. I bought a gown. >>It was $800.<< Soup for tea.']],
  )
  assert.equal(chosen[0].text, pieces[0].text)
})

test('a date a note names is the day it happened', () => {
  assert.equal(
    workOut(
      'Who did I meet first, Ana or Tom?',
      'Notes:\n- 23 May 2023: Met Tom on Thursday 18 May 2023\n- 23 May 2023: Met Ana around 9 May 2023\n- 1 May 2023 to 5 May 2023: Met Ola',
      '2023-05-23',
    ),
    'Worked out: earliest to latest: (1) 1 May 2023, Met Ola; (2) 9 May 2023, Met Ana around 9 May 2023; (3) 18 May 2023, Met Tom on Thursday 18 May 2023.',
  )
})

test('no time gap is guessed when a note holds two dates', () => {
  assert.equal(
    workOut(
      'How long after I was accepted did classes start?',
      'Notes:\n- 19 April 2023: applied in winter [10 February 2023], accepted in spring [20 March 2023]\n- 19 April 2023: classes started [27 March 2023]',
      '2023-04-19',
    ),
    '',
  )
})

test('names the entries never use are pointed out', () => {
  const texts = ['Moved to Harajuku in March.', 'Dr. Smith was kind.']
  const missing = question => missingNames(question, texts)
  assert.deepEqual(missing('How long have I lived in Shinjuku?'), ['Shinjuku'])
  assert.deepEqual(missing('How often do I see Dr. Johnson?'), ['Johnson'])
  assert.deepEqual(missing('Did I see Dr. Smith in Harajuku on Monday?'), [])
  assert.deepEqual(missing('When did I meet John Smith?'), [])
  assert.match(
    workOut('Is it Korea?', 'Notes:', '2025-01-01', 'changed', ['Korea']),
    /never writes the name “Korea”/,
  )
})

test('plans are left out of what happened, and a difference is not a sum', () => {
  const notes =
    'Notes:\n- 1 May 2025: planning a trip to Rome\n- 3 May 2025: day hike\n- 9 May 2025: camping'
  const worked = workOut('What is the order of my trips?', notes, '2025-06-01')
  assert.match(worked, /\(1\) 3 May 2025, day hike; \(2\) 9 May/)
  assert.equal(
    workOut(
      'How much more did I spend in Rome?',
      'Notes:\n- 1 May 2025: $300\n- 2 May 2025: $30',
      '2025-06-01',
    ),
    '',
  )
})

test('notes that say the same thing are counted once', () => {
  const notes = `Notes:
1. 26 May 2023: we covered a total of 1,200 miles on the road trip.
2. 27 May 2023: I finished the road trip journal.
3. 28 May 2023: We covered a total of 1,200 miles on that road trip.
4. 29 May 2023: we covered a total of 1,300 miles on the road trip.`
  assert.deepEqual(findRepeats(notes), [[0, 2]])
  assert.match(
    workOut('How many road trips did I take?', notes, '2023-06-01'),
    /notes 1 and 3 say the same thing, so count it once/,
  )
  assert.deepEqual(
    findRepeats(
      '- 1 May 2023: Started reading The Nightingale\n- 9 May 2023: Finished reading The Nightingale',
    ),
    [],
  )
  assert.match(
    workOut(
      'How much did I spend in total?',
      '- 1 May 2023: bike lights for $40 at the shop\n- 2 May 2023: new helmet for $120\n- 3 May 2023: got bike lights at the shop for $40',
      '2023-06-01',
    ),
    /\$40 \+ \$120 = \$160/,
  )
})

test('the largest amount is picked out', () => {
  assert.match(
    workOut(
      'Which store did I spend the most money at?',
      '- 1 May 2023: Walmart, $120\n- 2 May 2023: Thrive Market, $150',
      '2023-06-01',
    ),
    /the largest amount is in Thrive Market, \$150/,
  )
})

test('three dates give every time span between them', () => {
  assert.match(
    workOut(
      'How long after my first class did I sell a vase?',
      '- 1 May 2023: first class\n- 8 May 2023: glazed it\n- 15 May 2023: sold a vase',
      '2023-06-01',
    ),
    /1 May 2023 to 15 May 2023 is 14 days/,
  )
})
