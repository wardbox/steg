// Answers one question: find the pieces, read them, answer, and show the words behind the answer.
import { terms } from './search.js'

const DAY_MS = 864e5
const READ_CHARS = 5000
const MAX_TOKENS = 420

const dayNumber = day => Date.parse(`${day}T00:00:00Z`) / DAY_MS
const written = day =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

function howLongAgo(days) {
  if (days < 0) return 'after today'
  if (days === 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  if (days < 60) return `${days} days ago, about ${Math.round(days / 7)} weeks`
  return `${days} days ago, about ${Math.round(days / 30.44)} months`
}

const INSTRUCTIONS = `You answer a person's question using only excerpts from their own journal. "Me" is the person asking. Each excerpt is headed by its date and how long ago it was.
How to work:
- First write "Notes:" with one short line per excerpt that matters: its date and the exact fact. Skip the rest.
- If something changed over time, the latest date wins.
- For how many, how much or how long: list every separate item with its date in the notes, leave out duplicates and things only planned, then add up. For time between events, use the "days ago" numbers and subtract.
- For advice or suggestions: use what the journal says this person likes, owns, does or has tried, and name it.
- If the excerpts do not contain what is asked, or the question assumes something the journal doesn't say (a different person, place or thing), say that the journal doesn't mention it and what it does mention instead.
- Then write "Answer:" and the answer in one or two sentences.`

/** Takes the best pieces until the page is full, then puts them back in date order. */
export function choosePieces(pieces, ranked, limit = READ_CHARS) {
  const chosen = []
  let used = 0
  for (const i of ranked) {
    const size = pieces[i].text.length + 30
    if (used + size > limit) continue
    chosen.push(i)
    used += size
  }
  return chosen.sort((a, b) => a - b).map(i => pieces[i])
}

export function writePrompt(question, today, chosen) {
  let page = ''
  let entryId = null
  for (const piece of chosen) {
    if (piece.entryId !== entryId) {
      entryId = piece.entryId
      page += `${page && '\n'}## ${written(piece.day)} (${howLongAgo(dayNumber(today) - dayNumber(piece.day))})\n`
    }
    page += `Me: ${piece.text}\n`
  }
  const request = `Excerpts from my journal, oldest first:\n\n${page}\nToday is ${written(today)}.\nQuestion: ${question}`
  return { instructions: INSTRUCTIONS, request }
}

const sentences = text =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean)

const MISSING =
  /\b(?:no|not|never|none|nothing|nobody|\w+n[o’']t)\b.{0,60}\b(?:mention|say|record|contain|include|entr|information|note)|\b(?:no|not any) (?:mention|record|entr|information|note)/i

/** Up to three neighbouring sentences, so "Replaced the pipe. $420." stays together. */
function passages(text) {
  const parts = sentences(text)
  return parts.flatMap((_, i) =>
    [1, 2, 3]
      .filter(n => i + n <= parts.length)
      .map(n => parts.slice(i, i + n)),
  )
}

/**
 * The person's own words behind the answer. The model's notes only point at them:
 * every quote is copied from the entry by code, so it can't be made up.
 */
export function findSources(question, reply, chosen) {
  const [notes, answer = ''] = reply.split(/^\W*Answer:?\W*/im)
  if (MISSING.test(answer)) return []
  const lines = notes
    .split('\n')
    .filter(line => /^\s*(?:[-*•]|\d+\.)/.test(line))
  const subject = new Set(terms(`${question} ${answer}`))
  const sources = new Map()
  for (const line of lines.length ? lines : [answer]) {
    const wanted = new Set(terms(line))
    let best = null
    for (const piece of chosen) {
      const dated =
        line.includes(piece.day) ||
        line.includes(written(piece.day).replace(/^\w+,? /, ''))
      for (const passage of passages(piece.text)) {
        const words = new Set(passage.flatMap(terms))
        const shared = [...wanted].filter(word => words.has(word))
        // Extra sentences must earn their place with more of the note's words.
        const score =
          shared.length / Math.sqrt(words.size + 4) -
          0.1 * passage.length +
          (dated ? 0.5 : 0)
        if (shared.length >= 2 && (!best || score > best.score))
          best = { piece, passage, shared, score }
      }
    }
    // The model sometimes notes entries that have nothing to do with the question.
    if (!best || !best.shared.some(word => subject.has(word))) continue
    const { piece, passage } = best
    const start = piece.text.indexOf(passage[0])
    const last = passage.at(-1)
    const quote = piece.text
      .slice(start, piece.text.indexOf(last, start) + last.length)
      .replace(/\s+/g, ' ')
    sources.set(`${piece.entryId} ${quote}`, {
      id: piece.entryId,
      day: piece.day,
      quote,
    })
  }
  return [...sources.values()]
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
    .slice(0, 12)
}

const split = reply => reply.split(/^\W*Answer:?\W*/im)[1]?.trim()

export async function* ask({ question, today, search, models, signal }) {
  const ranked = await search.find(question, models)
  if (!ranked.length) {
    yield {
      answer: 'There are no entries to look through yet.',
      sources: [],
      done: true,
    }
    return
  }
  const chosen = choosePieces(search.pieces, ranked)
  yield { reading: new Set(chosen.map(piece => piece.entryId)).size }

  let reply = ''
  for await (const text of models.read(writePrompt(question, today, chosen), {
    maxTokens: MAX_TOKENS,
    signal,
  })) {
    reply += text
    const answer = split(reply)
    if (answer) yield { answer }
  }
  if (signal?.aborted) return
  yield {
    answer:
      split(reply) ||
      reply.replace(/^\W*Notes:?\W*/i, '').trim() ||
      'Your journal doesn’t say.',
    sources: findSources(question, reply, chosen),
    done: true,
  }
}
