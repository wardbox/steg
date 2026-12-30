// Finds the pieces of the journal most likely to answer a question.
const MAX_PIECE = 1100
const CANDIDATES = 60

/** Splits an entry into pieces of up to 1,100 characters, at paragraph and sentence ends. */
export function pieceText(entry) {
  const text = entry.trim()
  if (text.length <= MAX_PIECE) return text ? [text] : []
  const pieces = []
  let current = ''
  const push = () => {
    if (current.trim()) pieces.push(current.trim())
    current = ''
  }
  for (const part of text.split(/(?<=\n)|(?<=[.!?])\s+(?=[A-Z0-9"*-])/)) {
    if (current.length + 1 + part.length > MAX_PIECE) push()
    if (part.length > MAX_PIECE) {
      for (let i = 0; i < part.length; i += MAX_PIECE) {
        push()
        current = part.slice(i, i + MAX_PIECE)
      }
    } else current += (current && !current.endsWith('\n') ? ' ' : '') + part
  }
  push()
  return pieces
}

const SKIP = new Set(
  'a an the of to in on at for and or but is are was were be been am do did does have has had i me my you your it its this that these those with from as by about what which who when where how many much long old would could can should will we our they them their he she his her if so not no any some there then than just also into out up'.split(
    ' ',
  ),
)
const IRREGULAR = {
  bought: 'buy',
  went: 'go',
  gone: 'go',
  took: 'take',
  taken: 'take',
  made: 'make',
  got: 'get',
  began: 'begin',
  begun: 'begin',
  ate: 'eat',
  eaten: 'eat',
  ran: 'run',
  saw: 'see',
  seen: 'see',
  met: 'meet',
  gave: 'give',
  given: 'give',
  spent: 'spend',
  paid: 'pay',
  sold: 'sell',
  found: 'find',
  flew: 'fly',
  drove: 'drive',
  wrote: 'write',
  written: 'write',
  left: 'leave',
  lost: 'lose',
  felt: 'feel',
  thought: 'think',
  children: 'child',
  people: 'person',
  brought: 'bring',
  built: 'build',
  wore: 'wear',
  won: 'win',
  grew: 'grow',
  slept: 'sleep',
  swam: 'swim',
  chose: 'choose',
  caught: 'catch',
  taught: 'teach',
}

function stem(word) {
  if (Object.hasOwn(IRREGULAR, word)) return IRREGULAR[word]
  if (word.length < 4) return word
  const short = word
    .replace(/'s$/, '')
    .replace(/ies$/, 'y')
    .replace(/(ss|sh|ch|x)es$/, '$1')
    .replace(/([^su])s$/, '$1')
    .replace(/(.{3,})(ing|ed)$/, (_, base) =>
      /(.)\1$/.test(base) && !/(ll|ss|zz)$/.test(base)
        ? base.slice(0, -1)
        : base,
    )
  return short.length > 3 ? short.replace(/e$/, '') : short
}

/** The words worth matching, in their simplest form: "swimming" and "swam" both become "swim". */
export const terms = text =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+(?:'[a-z]+)?/gu) ?? [])
    .filter(word => !SKIP.has(word))
    .map(stem)

/** Scores every text by the question's words it holds, rare words counting most (BM25). */
export function wordSearch(texts) {
  const found = new Map()
  const lengths = texts.map((text, i) => {
    const counts = new Map()
    const words = terms(text)
    for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1)
    for (const [word, count] of counts) {
      if (!found.has(word)) found.set(word, [])
      found.get(word).push([i, count])
    }
    return words.length
  })
  const average = lengths.reduce((a, b) => a + b, 0) / texts.length || 1
  return question => {
    const scores = new Float32Array(texts.length)
    for (const word of new Set(terms(question))) {
      const places = found.get(word)
      if (!places) continue
      const rarity = Math.log(
        1 + (texts.length - places.length + 0.5) / (places.length + 0.5),
      )
      for (const [i, count] of places)
        scores[i] +=
          (rarity * count * 2.2) /
          (count + 1.2 * (0.25 + (0.75 * lengths[i]) / average))
    }
    return scores
  }
}

/** Joins several rankings into one: a piece near the top of any of them does well. */
export function fuse(rankings, softness = 60) {
  const scores = new Map()
  for (const ranking of rankings)
    ranking.forEach((i, place) =>
      scores.set(i, (scores.get(i) ?? 0) + 1 / (softness + place)),
    )
  return [...scores].sort((a, b) => b[1] - a[1]).map(([i]) => i)
}

/** pieces: [{ entryId, day, text, vector }], oldest first. */
export function buildSearch(pieces) {
  const byWords = wordSearch(pieces.map(({ text }) => text))
  const best = (scores, least = -Infinity) =>
    pieces
      .map((_, i) => i)
      .filter(i => scores[i] > least)
      .sort((a, b) => scores[b] - scores[a])
      .slice(0, CANDIDATES)

  return {
    pieces,
    /** The pieces to read, best first, as positions in `pieces`. `when` is the days the question is about, if it says. */
    async find(question, { embed, rank }, when) {
      if (!pieces.length) return []
      const [meaning] = await embed([question], true)
      const likeness = pieces.map(({ vector }) => {
        let sum = 0
        for (let i = 0; i < vector.length; i++) sum += vector[i] * meaning[i]
        return sum
      })
      const wording = byWords(question)
      const rankings = [best(wording, 0), best(likeness)]
      // In a conversation, what the person said themselves matters most.
      if (pieces.some(({ who }) => who && who !== 'Me')) {
        const own = scores =>
          scores.map((score, i) => (pieces[i].who === 'Me' ? score : -1))
        rankings.push(best(own(wording), 0), best(own(likeness)))
      }
      const candidates = fuse(rankings).slice(0, CANDIDATES)
      const inTime = i =>
        when && pieces[i].day >= when.from && pieces[i].day <= when.to
      if (when) {
        const known = new Set(candidates)
        candidates.push(
          ...best(
            likeness.map((score, i) => (inTime(i) ? score : -1)),
            0,
          )
            .filter(i => !known.has(i))
            .slice(0, 15),
        )
      }
      const scores = await rank(
        question,
        candidates.map(i => pieces[i].text),
      )
      const ranked = candidates
        .map((i, j) => [i, scores[j]])
        .sort((a, b) => b[1] - a[1])
        .map(([i]) => i)
      return fuse(
        [
          ranked,
          ranked,
          candidates.slice(0, CANDIDATES),
          ranked.filter(inTime),
        ],
        20,
      )
    },
  }
}
