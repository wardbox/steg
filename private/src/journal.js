// What the journal can do: keep entries, index them, and answer questions about them.
import { readNotes } from './import.js'
import { buildSearch, pieceText } from './search.js'
import { ask } from './ask.js'
import { openStore } from './store.js'

const expected = message =>
  Object.assign(new Error(message), { expected: true })
const DAY = /^\d{4}-\d{2}-\d{2}$/
const MAX_TEXT = 100_000

const check = ({ day, text }) => {
  if (
    typeof day !== 'string' ||
    !DAY.test(day) ||
    Number.isNaN(Date.parse(day))
  )
    throw expected('That date isn’t right.')
  if (typeof text !== 'string' || !text.trim())
    throw expected('The entry is empty.')
  if (text.length > MAX_TEXT)
    throw expected('That entry is too long. Split it in two.')
  return { day, text: text.trim() }
}

export function createJournal({ file, models }) {
  const store = openStore(file)
  let status = { model: 'loading' }
  let loaded = null
  let search = null
  let searchVersion = -1
  let indexing = null
  let queue = Promise.resolve()

  const index = () => {
    indexing ??= (async () => {
      const { embed } = await models
      for (let entry; (entry = store.nextToIndex()); ) {
        const pieces = pieceText(entry.text)
        const vectors = []
        for (let i = 0; i < pieces.length; i += 16)
          vectors.push(...(await embed(pieces.slice(i, i + 16))))
        store.saveIndex(
          entry,
          pieces.map((text, i) => ({ text, vector: vectors[i] })),
        )
      }
    })()
      .catch(error => console.error('Could not index entries:', error.message))
      .finally(() => (indexing = null))
    return indexing
  }

  models.then(
    async value => {
      loaded = value
      status = { model: 'ready' }
      await index()
    },
    error => {
      status = { model: 'failed', error: error.message }
    },
  )

  const found = entry => {
    if (!entry) throw expected('That entry isn’t here any more.')
    return entry
  }

  return {
    state: () => ({ ...status, waiting: store.waiting() }),
    list: before => store.list(before),
    get: id => found(store.get(id)),
    add(body) {
      const [id] = store.add([check(body)])
      if (!id) throw expected('That entry is already here.')
      void index()
      return { id }
    },
    importFile({ name, text, day }) {
      if (typeof name !== 'string' || typeof text !== 'string')
        throw expected('That file wasn’t readable.')
      let notes
      try {
        notes = readNotes(
          name,
          text,
          DAY.test(day) ? day : new Date().toISOString().slice(0, 10),
        )
      } catch (error) {
        throw expected(error.message)
      }
      const added = store.add(notes.map(check)).length
      void index()
      return { added, same: notes.length - added }
    },
    update(id, body) {
      if (!store.update(id, check(body)))
        throw expected('That entry isn’t here any more.')
      void index()
      return { id }
    },
    remove(id) {
      if (!store.remove(id)) throw expected('That entry isn’t here any more.')
      return { id }
    },
    async *ask(question, today, signal) {
      if (typeof question !== 'string' || !question.trim())
        throw expected('Type a question first.')
      if (!loaded)
        throw expected(
          status.error ?? 'Still getting ready. Try again in a moment.',
        )
      // One question at a time: the model has one train of thought.
      const before = queue
      let release
      queue = new Promise(resolve => (release = resolve))
      try {
        await before
        if (searchVersion !== store.version || !search) {
          searchVersion = store.version
          search = buildSearch(store.pieces())
        }
        yield* ask({
          question: question.trim().slice(0, 400),
          today,
          search,
          models: loaded,
          signal,
        })
      } finally {
        release()
      }
    },
    idle: () => indexing,
    close: () => store.close(),
  }
}
