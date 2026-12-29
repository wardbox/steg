// Answers one question: find the pieces, read them, answer, and show the words behind the answer.
import {
  dayNumber,
  explainDates,
  findPhrases,
  howLongAgo,
  timeBetween,
  toDay,
  written,
} from './dates.js'
import { terms } from './search.js'

const READ_CHARS = 5000
const MAX_NOTES = 260
const MAX_TOKENS = 400

const INSTRUCTIONS = `You answer a person's question using only excerpts from their own journal. "Me" is the person asking. Each excerpt is headed by its date and how long ago it was. Dates in [square brackets] have been worked out for you and are correct.

First write "Notes:". Under it, one short line for each excerpt that helps answer this question: the date it happened, then the exact fact. Leave out everything else. If nothing helps, write "- nothing".
Then write "Answer:" and the answer in one or two sentences.

How to answer:
- When something changed, the newest entry is the truth. Give that one answer; never say the entries conflict.
- How many or how much: put each separate item on its own line, numbered. Leave out repeats, other people's things, and things only planned or considered. The answer is the last number, or the sum.
- First, last, or in what order: write the date each thing happened, not the date it was mentioned, then put them in date order. An earlier date comes first.
- Time between two events: write both dates, then subtract.
- Work it out when the entries give you the parts, such as an age, a total or a difference.
- Suggestions: build them on what this person already owns, likes, does or has tried, and name those things.
- If the journal never mentions the person, place or thing asked about, say the journal doesn't mention it, and what it does mention that is close.`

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
  const days = dayNumber(today)
  let page = ''
  let entryId = null
  for (const { entryId: id, day, who = 'Me', text } of chosen) {
    if (id !== entryId) {
      entryId = id
      page += `${page && '\n'}## ${written(day)} (${howLongAgo(days - dayNumber(day))})\n`
    }
    page += `${who}: ${explainDates(text, day)}\n`
  }
  return {
    instructions: INSTRUCTIONS,
    request: `Excerpts from my journal, oldest first:\n\n${page}\nToday is ${written(today)}.\nQuestion: ${explainDates(question, today)}`,
  }
}

/** The reply is notes, sometimes a line of sums, then the answer. */
function splitReply(reply) {
  const parts = reply.split(/^\W*Answer:[ \t]*/im)
  const answer = parts.length > 1 ? parts.at(-1).trim() : ''
  return {
    notes: parts[0].replace(/^Worked out:.*$/m, ''),
    answer: answer.startsWith('Worked out:') ? '' : answer,
  }
}

const money = text => [...text.matchAll(/([$£€])\s?(\d[\d,]*(?:\.\d+)?)/g)]

/** Sums and time gaps from the model's notes, done by code because small models get them wrong. */
export function workOut(question, notes, today) {
  const results = []
  if (
    /\bhow (?:long|many (?:days|weeks|months|years))\b/i.test(question) &&
    /\b(?:between|pass|passed|before|after|ago|since|when|been|from|until|had)\b/i.test(
      question,
    )
  ) {
    const upToNow =
      /\bago\b|\bsince\b|\bhave (?:I|we) been\b/i.test(question) &&
      !/\bwhen\b/i.test(question)
    results.push(...timeBetween(notes, upToNow && today))
  }
  if (
    /\btotal\b|\baltogether\b|\bcombined\b|\bin all\b|\bhow much\b.*\b(?:spen[dt]|raise|earn|cost|pa(?:y|id))/i.test(
      question,
    )
  ) {
    const lines = notes
      .split('\n')
      .map(money)
      .filter(found => found.length)
    if (lines.length > 1 && lines.every(found => found.length === 1)) {
      const amounts = lines.map(([[, sign, amount]]) => ({
        sign,
        amount: Number(amount.replaceAll(',', '')),
      }))
      const { sign } = amounts[0]
      if (amounts.every(a => a.sign === sign)) {
        const sum = amounts.reduce((total, a) => total + a.amount, 0)
        results.push(
          `${amounts.map(a => sign + a.amount).join(' + ')} = ${sign}${+sum.toFixed(2)}`,
        )
      }
    }
  }
  return results.length ? `Worked out: ${results.join('; ')}.` : ''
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
  const { notes, answer } = splitReply(reply)
  if (MISSING.test(answer)) return []
  const lines = notes
    .replace(/^\W*Notes:?/i, '')
    .split('\n')
    .filter(line => line.trim())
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

export async function* ask({ question, today, search, models, signal }) {
  const [when] = findPhrases(question, today)
  const ranked = await search.find(
    question,
    models,
    when && { from: toDay(when.from - 1), to: toDay(when.to + 1) },
  )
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
    maxNotes: MAX_NOTES,
    workOut: notes => workOut(question, notes, today),
    signal,
  })) {
    reply += text
    const { answer } = splitReply(reply)
    if (answer) yield { answer }
  }
  if (signal?.aborted) return
  yield {
    answer:
      splitReply(reply).answer ||
      reply.replace(/^\W*Notes:?\W*/i, '').trim() ||
      'Your journal doesn’t say.',
    sources: findSources(question, reply, chosen),
    done: true,
  }
}
