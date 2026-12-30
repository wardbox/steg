// Answers one question: find the pieces, read them, answer, and show the words behind the answer.
import {
  datedLines,
  dayNumber,
  explainDates,
  findPhrases,
  gap,
  howLongAgo,
  toDay,
  written,
} from './dates.js'
import { terms } from './search.js'
import { finishSum } from './sums.js'

// Lists, counts and orders need every entry that might belong, so they get a longer page.
const SHORT = { chars: 5000, focused: 4000, marks: 10, notes: 260, tokens: 400 }
const LONG = { chars: 10000, focused: 7000, marks: 18, notes: 420, tokens: 620 }
// Anything longer than this is cut down to the sentences around the ones that matter.
const WHOLE = 400

const INSTRUCTIONS = `You answer a person's question using only excerpts from their own journal. "Me" is the person asking. Each excerpt is headed by its date and how long ago it was. Dates in [square brackets] have been worked out for you and are correct.

First write "Notes:". Under it, one short line for each excerpt that helps answer this question: the date it happened, then the exact fact. Leave out everything else. If nothing helps, write "- nothing".
Then write "Answer:" and the answer in one or two sentences.

How to answer:
- Work it out when the entries give you the parts, such as an age, a total or a difference. Never do a sum in your head. Start the answer by writing the sum out as far as the equals sign, such as "12 + 30 =", "(9 + 6) / 2 =" or "3 May 2021 to 20 June 2021 =". The result is filled in for you. Then answer with that result.
- A line that starts "Worked out:" was calculated for you and is correct. Use it.
- If the journal never mentions the person, place or thing asked about, say the journal doesn't mention it, and what it does mention that is close.`

// Advice has its own instructions: told to stick to the journal, small models refuse to give any.
const ADVICE = `You give a person advice, using what their own journal says about them. "Me" is the person asking. Each excerpt is headed by its date.

First write "Notes:". Under it, up to six short lines: what this person already owns, uses, likes, has done or has tried that matters for this question. Leave out everything else.
Then write "Answer:" and two or three suggestions of your own, in two to four sentences. Build each one on something from the notes and name it, for example "Since you already have a slow cooker and liked the beef stew, try...". Don't describe the journal or say what it lacks. Just give the advice.`

const MARKS =
  '- The sentences between >> and << are the likeliest to matter. Check each of them, even when it only mentions something in passing.'

// Small models copy facts well but count and add them badly, so those get a second look.
const CHECK = `You answer a person's question from notes taken out of their own journal. "I" and "me" in the notes and the question are the person asking.

Think it through briefly, one step at a time:
1. What exactly is asked for: which thing, which person, which stretch of time?
2. Go through the notes one by one. Does it belong? The same event noted twice counts once. A plan is not something that happened. If a fact changed, the newest note is right unless the question asks about before.
3. Work out the answer. Write each sum out as far as the equals sign; the result is filled in for you.

Then give the answer in one or two sentences. If the notes don't hold what is asked, say the journal doesn't mention it, and what it does mention that is close. Notes can be about something similar but different: a stay in Japan does not answer a question about Korea.`
const CHECKED = new Set(['list'])
const THOUGHTS = { maxThoughts: 600, maxTokens: 850 }

const RULES = {
  changed:
    'If something changed over time, the newest entry is the truth, even when it only says so in passing. Give that one answer. Only if the question asks how it was before, at first or previously, give the older one.',
  said: 'The question is about something written down earlier. Find the entry about exactly that subject and repeat what it says. A newer entry about something similar does not replace it.',
  list: "Go through every excerpt. Put each separate item on its own numbered line. Leave out repeats, other people's things, things of a different kind from the one asked about, and things only planned or considered. When every item is listed, the answer is the last number, or the sum. If an entry itself says how many there are so far, trust the newest such count over your own, and never add an older count to it. If one of the parts asked about is missing, say which.",
  order:
    'Go through every excerpt. For each event the question asks about, write the date it happened, not the date it was mentioned. Leave out plans that had not happened yet. Then put them in date order, earliest first.',
  gap: 'Find the date of each event the question names, and write both dates. "Today" in an entry means the date of that entry. If an entry simply says how long it took, use that.',
}

// Which of two came first needs only those two; a whole list in order needs every entry.
RULES.first = RULES.order

/** Which kind of question this is: each kind needs its own rule, and some need more to read. */
export function kindOf(question) {
  const is = pattern => pattern.test(question)
  if (
    is(
      /\b(?:previous|earlier|last) (?:conversation|chat|discussion)|\bwe (?:talked|discussed|spoke)|\byou (?:say|said|told|mentioned|suggested|recommended|gave|provided|listed)|\bremind me\b/i,
    )
  )
    return 'said'
  if (
    is(
      /\b(?:in what|what is the|what was the|in which) order\b|\border of\b|\bearliest to latest\b/i,
    )
  )
    return 'order'
  if (is(/\bfirst(?=[,?]|$)/i)) return 'first'
  if (
    is(
      /\bhow long\b|\bhow many (?:days|weeks|months|years)\b.*\b(?:between|pass\w*|before|after|ago|since|when|until)\b/i,
    )
  )
    return 'gap'
  if (
    is(
      /\bhow (?:many|much)\b|\btotal\b|\baltogether\b|\bthe most\b|\baverage\b|\b(?:all|every one) of (?:the|my)\b|\blist\b/i,
    )
  )
    return 'list'
  if (
    is(
      /\b(?:suggest\w*|recommend\w*|advice|tips?|ideas?)\b|\bshould I\b|\bwhat (?:can|could) I\b|\bany (?:thoughts|help)\b|\bdo you think\b/i,
    )
  )
    return 'advice'
  return 'changed'
}

const isLong = kind => kind === 'list' || kind === 'order'
// These are about the person's own life. Anything else in a conversation only gets in the way.
const isOwn = kind => kind !== 'said'

/**
 * Names in the question that none of the entries hold. Small models read past them:
 * asked about a stay in Korea, they answer with the one in Japan. A name of several
 * words counts as held when any of them is, as people shorten and misspell names.
 */
export function missingNames(question, texts) {
  const words = [
    ...new Set(
      texts.flatMap(text => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []),
    ),
  ]
  const names = question.matchAll(
    /(?<=[\p{L}\p{N},.’'"“(] ?)(?<!(?<!\b(?:Dr|Mr|Mrs|Ms))[.?!] )\b\p{Lu}[\p{L}\p{N}]+(?: \p{Lu}[\p{L}\p{N}]+)*/gu,
  )
  return [...names]
    .map(([name]) => name)
    .filter(name => name.split(' ').every(word => !NOT_NAMES.test(word)))
    .filter(name =>
      name.split(' ').every(word => {
        const whole = word.toLowerCase()
        const start = whole.replace(/s$/, '')
        return !words.some(
          w => w === whole || (start.length > 3 && w.startsWith(start)),
        )
      }),
    )
}
const NOT_NAMES =
  /^(?:I|Dr|Mr|Mrs|Ms|Bachelor|Master|January|February|March|April|May|June|July|August|September|October|November|December|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?)$/

/** Takes the best pieces until the page is full, then puts them back in date order. */
export function choosePieces(pieces, ranked, limit = SHORT.chars) {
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

/**
 * Fills the page with the entries whose single best sentence bears most on the question,
 * and marks those sentences. What matters is often said in passing: judged as a whole such
 * an entry looks beside the point, and small models read past the sentence that isn't.
 */
export async function focus(question, pieces, ranked, rank, size) {
  const lines = ranked.flatMap(i =>
    sentences(pieces[i].text).map((text, at, all) => ({ i, at, text, all })),
  )
  const scores = await rank(
    question,
    lines.map(({ text }) => text),
  )
  const kept = new Map()
  const marked = new Set()
  let used = 0
  const keep = ({ i, all }, at) => {
    if (!all[at]) return
    if (!kept.has(i)) {
      kept.set(i, new Map())
      used += 30
    }
    if (kept.get(i).has(at)) return
    kept.get(i).set(at, all[at])
    used += all[at].length
  }
  for (const n of lines
    .map((_, n) => n)
    .sort((a, b) => scores[b] - scores[a])) {
    if (used >= size.focused) break
    const line = lines[n]
    if (marked.size < size.marks) marked.add(`${line.i} ${line.at}`)
    if (pieces[line.i].text.length <= WHOLE)
      line.all.forEach((_, at) => keep(line, at))
    // "It was $800" means nothing without the sentence before it.
    else for (const at of [line.at, line.at - 1, line.at + 1]) keep(line, at)
  }
  return [...kept]
    .sort(([a], [b]) => a - b)
    .map(([i, found]) => {
      let shown = ''
      let last = -1
      for (const [at, text] of [...found].sort(([a], [b]) => a - b)) {
        shown += `${shown && (at === last + 1 ? ' ' : ' … ')}${marked.has(`${i} ${at}`) ? `>>${text}<<` : text}`
        last = at
      }
      return { ...pieces[i], shown }
    })
}

export function writePrompt(question, today, chosen, kind = kindOf(question)) {
  const days = dayNumber(today)
  let page = ''
  let entryId = null
  for (const { entryId: id, day, who = 'Me', text, shown = text } of chosen) {
    if (id !== entryId) {
      entryId = id
      page += `${page && '\n'}## ${written(day)} (${howLongAgo(days - dayNumber(day))})\n`
    }
    page += `${who}: ${explainDates(shown, day)}\n`
  }
  return {
    instructions:
      kind === 'advice'
        ? ADVICE
        : INSTRUCTIONS.replace(
            'How to answer:\n',
            () =>
              `How to answer:\n- ${RULES[kind]}\n${page.includes('>>') ? `${MARKS}\n` : ''}`,
          ),
    request: `Excerpts from my journal, oldest first:\n\n${page}\nToday is ${written(today)}.\nQuestion: ${explainDates(question, today)}`,
  }
}

// Small models sometimes answer and then start all over again, at length.
const SECOND_THOUGHTS =
  /(?<=\S)\s*\n\s*(?:wait|hold on|hmm|let me (?:recount|recalculate|recheck|re-|check|make sure))\b[^]*$/i

/** The reply is notes, sometimes a line of sums, then the answer. */
function splitReply(reply) {
  const parts = reply.split(/^\W*Answer:[ \t]*/im)
  const answer =
    parts.length > 1 ? parts.at(-1).replace(SECOND_THOUGHTS, '').trim() : ''
  return {
    notes: parts[0].replace(/^Worked out:.*$/m, ''),
    answer: answer.startsWith('Worked out:') ? '' : answer,
  }
}

const PLANNED =
  /\b(?:not (?:yet )?(?:taken|happened|attended|done)|not a trip|plan(?:s|ned|ning)? (?:to|a|on|for)|thinking (?:of|about)|considering|hop(?:es?|ing) to|no [\w ]{1,40} (?:mentioned|recorded|noted))\b/i

const money = text => [...text.matchAll(/([$£€])\s?(\d[\d,]*(?:\.\d+)?)/g)]

/**
 * Groups of note lines that say the same thing, by position. People mention one
 * event several times, and small models count it each time.
 */
export function findRepeats(notes) {
  const lines = notes
    .split('\n')
    .map(line => line.replace(/^[\s\-*•]*(?:\d+[.)]\s+)?/, ''))
    .filter(line => /\p{L}/u.test(line) && !/^\W*Notes:?\W*$/i.test(line))
    .map(line => {
      const fact = datedLines(line)[0]?.fact ?? line
      return {
        words: new Set(terms(fact.replace(/\[[^\]]*\]/g, ' '))),
        // "Page 200" and "page 220", or starting a book and finishing it, are two things.
        telling: [
          ...(fact.replace(/\[[^\]]*\]/g, ' ').match(/\d[\d,.:]*\d|\d/g) ?? []),
          /\bstart|\bbeg[au]n/i.test(fact),
          /\bfinish|\bend(?:ed|ing)\b/i.test(fact),
        ].join(),
      }
    })
  const groups = []
  lines.forEach((line, i) => {
    const same = groups.find(group => {
      const first = lines[group[0]]
      const shared = [...line.words].filter(w => first.words.has(w)).length
      return (
        shared > 2 &&
        line.telling === first.telling &&
        (shared >= 0.6 * new Set([...line.words, ...first.words]).size ||
          // The same number about the same thing, with different small talk around it.
          (/\d/.test(line.telling) &&
            shared > 3 &&
            shared >= 0.6 * Math.min(line.words.size, first.words.size)))
      )
    })
    if (same) same.push(i)
    else groups.push([i])
  })
  return groups.filter(group => group.length > 1)
}

const andList = items =>
  items.length > 1
    ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
    : `${items[0]}`

const short = text => (text.length > 110 ? `${text.slice(0, 110)}…` : text)

/** Sums, time gaps and date order from the model's notes, done by code because small models get them wrong. */
export function workOut(
  question,
  notes,
  today,
  kind = kindOf(question),
  missing = [],
) {
  const results = missing.map(
    name => `the person never writes the name “${name}”`,
  )
  const lines = datedLines(notes)
  const day = n => written(toDay(n), false)
  // A line with two dates in it could mean either, so the model picks.
  if (
    kind === 'gap' &&
    !lines.some(({ several }) => several) &&
    /\b(?:between|pass|passed|before|after|ago|since|when|been|from|until|had)\b/i.test(
      question,
    )
  ) {
    const events = [...new Set(lines.map(({ event }) => event))].sort(
      (a, b) => a - b,
    )
    const now = dayNumber(today)
    const upToNow =
      /\bago\b|\bsince\b|\bhave (?:I|we) been\b/i.test(question) &&
      !/\bwhen\b/i.test(question)
    if (upToNow && events.length <= 3)
      results.push(...events.filter(n => n < now).map(n => gap(n, now)))
    else if (events.length === 2 || events.length === 3)
      results.push(
        ...events.flatMap((from, i) =>
          events.slice(i + 1).map(to => gap(from, to)),
        ),
      )
  }
  if ((kind === 'order' || kind === 'first') && lines.length > 1) {
    const inOrder = lines
      .filter(({ fact }) => !PLANNED.test(fact))
      .sort((a, b) => a.event - b.event)
    if (inOrder.length > 1 && inOrder[0].event < inOrder.at(-1).event)
      results.push(
        `earliest to latest: ${inOrder.map(({ event, fact }, i) => `(${i + 1}) ${day(event)}, ${short(fact)}`).join('; ')}`,
      )
  }
  if (
    kind === 'changed' &&
    lines.length > 1 &&
    !/\b(?:previous|former|initial|original|first|before|used to|ago|last)/i.test(
      question,
    )
  ) {
    const newest = lines.reduce((a, b) => (b.entry >= a.entry ? b : a))
    if (lines.some(({ entry }) => entry < newest.entry))
      results.push(
        `the newest of these notes is ${day(newest.entry)}, ${short(newest.fact)}`,
      )
  }
  if (kind === 'list')
    for (const group of findRepeats(notes))
      results.push(
        `notes ${andList(group.map(i => i + 1))} say the same thing, so count it once`,
      )
  if (
    /\bmost (?:money|expensive)\b|\b(?:cost|spen[dt]|pa(?:y|id)) the most\b/i.test(
      question,
    )
  ) {
    const top = lines
      .map(({ fact }) => ({ fact, sums: money(fact) }))
      .filter(({ sums }) => sums.length === 1)
      .map(({ fact, sums }) => ({
        fact,
        amount: Number(sums[0][2].replaceAll(',', '')),
      }))
      .sort((a, b) => b.amount - a.amount)
    if (top.length > 1 && top[0].amount > top[1].amount)
      results.push(`the largest amount is in ${short(top[0].fact)}`)
  }
  if (
    /\btotal\b|\baltogether\b|\bcombined\b|\bin all\b|\bhow much\b.*\b(?:spen[dt]|raise|earn|cost|pa(?:y|id))/i.test(
      question,
    ) &&
    !/\b(?:more|less|cheaper|sav(?:e|ed|ing)|difference|average|left)\b/i.test(
      question,
    )
  ) {
    const again = findRepeats(notes).flatMap(group => group.slice(1))
    const found = notes
      .split('\n')
      .filter(line => /\p{L}/u.test(line) && !/^\W*Notes:?\W*$/i.test(line))
      .filter((_, i) => !again.includes(i))
      .map(money)
      .filter(sums => sums.length)
    if (found.length > 1 && found.every(sums => sums.length === 1)) {
      const amounts = found.map(([[, sign, amount]]) => ({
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
  const kind = kindOf(question)
  const size = isLong(kind) ? LONG : SHORT
  const own = ranked.filter(i => (search.pieces[i].who ?? 'Me') === 'Me')
  const useful = isOwn(kind) && own.length ? own : ranked
  // Advice draws on everything, and what was said before is wanted word for word.
  const chosen =
    kind === 'advice' || kind === 'said'
      ? choosePieces(search.pieces, useful, size.chars)
      : await focus(question, search.pieces, useful, models.rank, size)
  const missing = missingNames(
    question,
    search.pieces
      .filter(({ who }) => kind === 'said' || (who ?? 'Me') === 'Me')
      .map(({ text }) => text),
  )
  yield { reading: new Set(chosen.map(piece => piece.entryId)).size }

  let reply = ''
  for await (const text of models.read(
    writePrompt(question, today, chosen, kind),
    {
      maxTokens: size.tokens,
      maxNotes: size.notes,
      workOut: notes => workOut(question, notes, today, kind, missing),
      finishSum: kind === 'advice' ? undefined : finishSum,
      stop: soFar => SECOND_THOUGHTS.test(soFar.split('Answer:').at(-1)),
      signal,
    },
  )) {
    reply += text
    const { answer } = splitReply(reply)
    if (answer) yield { answer }
  }
  if (signal?.aborted) return
  const { notes, answer: first } = splitReply(reply)
  let answer = first || reply.replace(/^\W*Notes:?\W*/i, '').trim()

  if (CHECKED.has(kind) && first) {
    yield { answer, checking: true }
    const sums = workOut(question, notes, today, kind, missing)
    const page = {
      instructions: CHECK,
      request: `${notes.trim()}\n${sums && `${sums}\n`}\nToday is ${written(today)}.\nQuestion: ${question}`,
    }
    let thoughts = ''
    for await (const text of models.think(page, {
      ...THOUGHTS,
      finishSum,
      signal,
    }))
      thoughts += text
    if (signal?.aborted) return
    const [, checked = ''] = thoughts.split('</think>')
    answer = checked.replace(/\*\*/g, '').trim() || answer
  }
  yield {
    answer: answer || 'Your journal doesn’t say.',
    sources: findSources(question, `${notes}\nAnswer: ${answer}`, chosen),
    done: true,
  }
}
