import assert from 'node:assert/strict'
import { request } from 'node:http'
import { after, before, test } from 'node:test'
import { createJournal } from '../src/journal.js'
import { createApp } from '../src/server.js'

const models = Promise.resolve({
  embed: async texts => texts.map(() => new Float32Array([1, 0])),
  rank: async (_, texts) => texts.map(() => 0),
  async *read() {
    yield 'Notes:\n- 9 March 2024: walked with Ana\nAnswer: On 9 March.'
  },
})
let journal, server, port
before(async () => {
  journal = createJournal({ file: ':memory:', models })
  server = createApp(journal)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  port = server.address().port
})
after(() => {
  server.close()
  journal.close()
})

const call = (method, path, body, headers = {}) =>
  new Promise((resolve, reject) => {
    const origin = `http://localhost:${port}`
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method,
        path,
        headers: {
          host: `localhost:${port}`,
          origin,
          'content-type': 'application/json',
          ...headers,
        },
      },
      async res => {
        let text = ''
        for await (const chunk of res) text += chunk
        resolve({ status: res.statusCode, text, json: () => JSON.parse(text) })
      },
    )
    req.on('error', reject)
    req.end(body && JSON.stringify(body))
  })

test('write, ask, edit and delete', async () => {
  const { id } = (
    await call('POST', '/api/entries', {
      day: '2024-03-09',
      text: 'Walked with Ana.',
    })
  ).json()
  await journal.idle()
  const reply = (
    await call('POST', '/api/ask', {
      question: 'When did I walk with Ana?',
      today: '2024-03-10',
    })
  ).text
    .trim()
    .split('\n')
    .map(line => JSON.parse(line))
  assert.deepEqual(reply.at(-1), {
    answer: 'On 9 March.',
    sources: [{ id, day: '2024-03-09', quote: 'Walked with Ana.' }],
    done: true,
  })

  assert.equal(
    (
      await call('PUT', `/api/entries/${id}`, {
        day: '2024-03-09',
        text: 'Walked with Ben.',
      })
    ).status,
    200,
  )
  assert.equal(
    (await call('GET', `/api/entries/${id}`)).json().text,
    'Walked with Ben.',
  )
  await journal.idle()
  assert.equal((await call('DELETE', `/api/entries/${id}`)).status, 200)
  assert.equal((await call('GET', `/api/entries/${id}`)).status, 400)
  const empty = (
    await call('POST', '/api/ask', { question: 'Who?', today: '2024-03-10' })
  ).text
  assert.match(empty, /no entries/)
})

test('the same notes added twice are kept once', async () => {
  const file = { name: '2024-05-01.md', text: 'Rain.', day: '2026-01-01' }
  assert.deepEqual((await call('POST', '/api/import', file)).json(), {
    added: 1,
    same: 0,
  })
  assert.deepEqual((await call('POST', '/api/import', file)).json(), {
    added: 0,
    same: 1,
  })
})

test('other websites can’t read or change the journal', async () => {
  assert.equal(
    (await call('GET', '/api/entries', undefined, { host: 'evil.example' }))
      .status,
    403,
  )
  assert.equal(
    (
      await call(
        'POST',
        '/api/entries',
        { day: '2024-01-01', text: 'x' },
        { origin: 'https://evil.example' },
      )
    ).status,
    403,
  )
  assert.equal(
    (
      await call(
        'POST',
        '/api/entries',
        { day: '2024-01-01', text: 'x' },
        { 'content-type': 'text/plain' },
      )
    ).status,
    415,
  )
})

test('mistakes are explained in plain words', async () => {
  assert.equal(
    (
      await call('POST', '/api/entries', { day: '2024-13-45', text: 'x' })
    ).json().error,
    'That date isn’t right.',
  )
  assert.equal(
    (
      await call('POST', '/api/entries', { day: '2024-01-01', text: ' ' })
    ).json().error,
    'The entry is empty.',
  )
  assert.equal((await call('GET', '/../package.json')).status, 404)
})
