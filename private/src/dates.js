// Works out what "last Saturday" or "two weeks ago" means, so the model never has to.
const DAY_MS = 864e5
const DAYS = 'sunday monday tuesday wednesday thursday friday saturday'.split(
  ' ',
)
const NUMBERS =
  'zero one two three four five six seven eight nine ten eleven twelve'.split(
    ' ',
  )

export const dayNumber = day => Date.parse(`${day}T00:00:00Z`) / DAY_MS
export const toDay = number =>
  new Date(number * DAY_MS).toISOString().slice(0, 10)

export const written = (day, weekday = true) =>
  new Date(`${day}T00:00:00Z`)
    .toLocaleDateString('en-GB', {
      ...(weekday && { weekday: 'long' }),
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
    .replace(',', '')

export function howLongAgo(days) {
  if (days < 0) return 'after today'
  if (days === 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  if (days < 60) return `${days} days ago, about ${Math.round(days / 7)} weeks`
  return `${days} days ago, about ${Math.round(days / 30.44)} months`
}

const weekdayOf = number => (((number + 4) % 7) + 7) % 7
const count = word => {
  const w = word.toLowerCase()
  if (/^\d+$/.test(w)) return Number(w)
  if (/^an?$/.test(w)) return 1
  if (/^(?:a )?couple(?: of)?$/.test(w)) return 2
  if (/^(?:a )?few$/.test(w)) return 3
  return NUMBERS.indexOf(w)
}
const LENGTH = { day: 1, week: 7, month: 30.44, year: 365.25 }
const SLACK = { day: 0, week: 2, month: 10, year: 45 }

const PHRASE = new RegExp(
  [
    '\\b(?<yesterday>yesterday)\\b',
    `\\b(?:(?<about>about|around|almost|nearly|over|roughly) )?(?<n>\\d{1,3}|an?|(?:a )?couple(?: of)?|(?:a )?few|${NUMBERS.slice(1).join('|')}) (?<unit>day|week|month|year)s? ago\\b`,
    `\\b(?:last|this past) (?<weekday>${DAYS.join('|')})\\b`,
    '\\b(?<weekend>(?:last|this past) weekend)\\b',
    '\\blast (?<period>week|month|year)\\b',
    `\\b(?:(?:in|over|during|for|within) )?the (?:past|last) (?:(?<m>\\d{1,3}|couple(?: of)?|few|${NUMBERS.slice(1).join('|')}) )?(?<span>day|week|month|year)s?\\b`,
  ].join('|'),
  'gi',
)

/** Every phrase like "two weeks ago" in a text, with the days it covers as seen from `today`. */
export function findPhrases(text, today) {
  const now = dayNumber(today)
  return [...text.matchAll(PHRASE)].flatMap(match => {
    const g = match.groups
    const end = match.index + match[0].length
    const at = (from, to = from) => [{ end, from, to }]
    if (g.yesterday) return at(now - 1)
    if (g.unit) {
      const unit = g.unit.toLowerCase()
      const n = count(g.n)
      if (n < 0) return []
      const middle = now - Math.round(n * LENGTH[unit])
      const vague = /few|couple/i.test(g.n) || g.about
      const slack = SLACK[unit] || (vague ? 1 : 0)
      return at(middle - slack, Math.min(now, middle + slack))
    }
    if (g.weekday) {
      const back =
        (weekdayOf(now) - DAYS.indexOf(g.weekday.toLowerCase()) + 7) % 7
      return at(now - (back || 7))
    }
    if (g.weekend) {
      // On a Saturday or Sunday it means the weekend before this one.
      const since = (weekdayOf(now) + 1) % 7
      const saturday = now - (since < 2 ? since + 7 : since)
      return at(saturday, Math.min(now, saturday + 1))
    }
    if (g.period) {
      const [year, month] = today.split('-').map(Number)
      if (/week/i.test(g.period))
        return at(now - 7 - ((weekdayOf(now) + 6) % 7), now - 1)
      if (/month/i.test(g.period))
        return at(
          Date.UTC(year, month - 2, 1) / DAY_MS,
          Date.UTC(year, month - 1, 0) / DAY_MS,
        )
      return at(
        Date.UTC(year - 1, 0, 1) / DAY_MS,
        Date.UTC(year - 1, 11, 31) / DAY_MS,
      )
    }
    const n = g.m ? count(g.m) : 1
    return at(now - Math.round(n * LENGTH[g.span.toLowerCase()]), now)
  })
}

const range = ({ from, to }) => {
  if (from === to) return written(toDay(from))
  if (to - from <= 4)
    return `around ${written(toDay(Math.round((from + to) / 2)), false)}`
  return `${written(toDay(from), false)} to ${written(toDay(to), false)}`
}

/** "I ran last Saturday" becomes "I ran last Saturday [Saturday 7 June 2025]". */
export function explainDates(text, today) {
  let result = ''
  let position = 0
  for (const phrase of findPhrases(text, today)) {
    result += `${text.slice(position, phrase.end)} [${range(phrase)}]`
    position = phrase.end
  }
  return result + text.slice(position)
}
