// The private journal: a small web server that only this computer can reach.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createJournal } from './journal.js'
import { loadModels } from './models.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const FILES = {
  '/': ['public/index.html', 'text/html; charset=utf-8'],
  '/app.css': ['public/app.css', 'text/css; charset=utf-8'],
  '/app.js': ['public/app.js', 'text/javascript; charset=utf-8'],
  '/favicon.ico': ['public/favicon.ico', 'image/x-icon'],
  '/stegosaurus.webp': ['public/stegosaurus.webp', 'image/webp'],
  '/font.woff2': [
    'node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2',
    'font/woff2',
  ],
}
const MAX_BODY = 200 * 1024 * 1024

class BadRequest extends Error {}

async function readBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY)
      throw new BadRequest('That file is too big. The limit is 200 MB.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new BadRequest('That request wasn’t readable.')
  }
}

export function createApp(journal) {
  return createServer(async (request, response) => {
    const send = (status, body) => {
      response.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      })
      response.end(JSON.stringify(body))
    }
    try {
      // Only pages this server sent may talk to it: no other website, and no name pointed at this computer.
      const host = request.headers.host ?? ''
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host))
        return send(403, { error: 'Not allowed.' })
      const { origin } = request.headers
      if (origin && origin !== `http://${host}`)
        return send(403, { error: 'Not allowed.' })
      response.setHeader(
        'content-security-policy',
        "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      )
      response.setHeader('x-content-type-options', 'nosniff')
      response.setHeader('referrer-policy', 'no-referrer')

      const url = new URL(request.url, 'http://localhost')
      const { method } = request
      const route = `${method} ${url.pathname}`
      if (method === 'GET' && FILES[url.pathname]) {
        const [file, type] = FILES[url.pathname]
        const body = await readFile(join(root, file))
        response.writeHead(200, {
          'content-type': type,
          'cache-control': 'no-cache',
        })
        return response.end(body)
      }
      if (
        method !== 'GET' &&
        method !== 'DELETE' &&
        !/^application\/json/.test(request.headers['content-type'] ?? '')
      )
        return send(415, { error: 'Not allowed.' })
      // A plain link or image on another site can send a GET, so nothing is changed by one.
      if (method === 'DELETE' && !origin)
        return send(403, { error: 'Not allowed.' })

      if (route === 'GET /api/state') return send(200, journal.state())
      if (route === 'GET /api/entries') {
        const day = url.searchParams.get('before')
        return send(
          200,
          journal.list(
            day ? { day, id: Number(url.searchParams.get('id')) } : undefined,
          ),
        )
      }
      if (route === 'POST /api/entries')
        return send(200, journal.add(await readBody(request)))
      if (route === 'POST /api/import')
        return send(200, journal.importFile(await readBody(request)))
      if (route === 'POST /api/ask') {
        const { question, today } = await readBody(request)
        const stop = new AbortController()
        response.on('close', () => stop.abort())
        const messages = journal.ask(question, today, stop.signal)
        const first = await messages.next()
        response.writeHead(200, {
          'content-type': 'application/x-ndjson; charset=utf-8',
          'cache-control': 'no-store',
        })
        if (!first.done) response.write(JSON.stringify(first.value) + '\n')
        try {
          for await (const message of messages)
            response.write(JSON.stringify(message) + '\n')
        } catch (error) {
          if (!stop.signal.aborted) {
            console.error(error)
            response.write(
              JSON.stringify({ error: 'That didn’t work. Please try again.' }) +
                '\n',
            )
          }
        }
        return response.end()
      }
      const entry = url.pathname.match(/^\/api\/entries\/(\d+)$/)
      if (entry) {
        const id = Number(entry[1])
        if (method === 'GET') return send(200, journal.get(id))
        if (method === 'PUT')
          return send(200, journal.update(id, await readBody(request)))
        if (method === 'DELETE') return send(200, journal.remove(id))
      }
      send(404, { error: 'Not found.' })
    } catch (error) {
      const expected = error instanceof BadRequest || error.expected
      if (!expected) console.error(error)
      if (response.headersSent) return response.end()
      send(expected ? 400 : 500, {
        error: expected ? error.message : 'That didn’t work. Please try again.',
      })
    }
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const home = process.env.STEG_HOME ?? join(homedir(), '.steg')
  const port = Number(process.env.PORT ?? 4117)
  const journal = createJournal({
    file: join(home, 'journal.db'),
    models: loadModels(join(home, 'models')),
  })
  createApp(journal).listen(port, '127.0.0.1', () =>
    console.log(`Your journal is at http://localhost:${port}`),
  )
}
