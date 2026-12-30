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

const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' ',
  )
const MONTH = MONTHS.map(m => `${m.slice(0, 3)}(?:${m.slice(3)})?`).join('|')
const monthNumber = name =>
  MONTHS.findIndex(m => m.startsWith(name.slice(0, 3)))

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

const SHORT_DATE = new RegExp(
  `\\b(?<month>${MONTH})\\.? (?<day>\\d{1,2})(?:st|nd|rd|th)?\\b(?!,? \\d{4}|:|\\d)|\\b(?<day2>\\d{1,2})(?:st|nd|rd|th)? (?:of )?(?<month2>${MONTH})\\b(?!,? \\d{4})|(?<![\\d/$.])(?<a>\\d{1,2})/(?<b>\\d{1,2})(?![\\d/])`,
  'g',
)

/** Dates written without a year, such as "March 20th" or "3/27", in whichever year is nearest. */
function findShortDates(text, today) {
  const now = dayNumber(today)
  const year = Number(today.slice(0, 4))
  return [...text.matchAll(SHORT_DATE)].flatMap(match => {
    const g = match.groups
    let readings = [
      [monthNumber(g.month ?? g.month2 ?? '?'), Number(g.day ?? g.day2)],
    ]
    if (g.a) {
      const [a, b] = [Number(g.a), Number(g.b)]
      readings = [
        [a - 1, b],
        [b - 1, a],
      ].filter(([month]) => month < 12)
      // "3/8" could be two days, or not a day at all. It has to follow a word like "on".
      if (
        readings.length > 1 &&
        !/\b(?:on|since|by|from|until|till|before|after)(?: the)? $/i.test(
          text.slice(0, match.index),
        )
      )
        return []
    }
    const distance = day => Math.abs(day - now)
    const choices = readings
      .map(
        ([month, day]) =>
          [year - 1, year, year + 1]
            .map(y => new Date(Date.UTC(y, month, day)))
            .filter(date => month >= 0 && date.getUTCMonth() === month)
            .map(date => date / DAY_MS)
            .sort((x, y) => distance(x) - distance(y))[0],
      )
      .filter(day => day !== undefined)
      .sort((x, y) => distance(x) - distance(y))
    // Of two possible days, one has to be recent and the other far off.
    if (
      choices.length > 1 &&
      choices[0] !== choices[1] &&
      (distance(choices[0]) > 45 || distance(choices[1]) < 90)
    )
      return []
    if (!choices.length) return []
    return [
      { end: match.index + match[0].length, from: choices[0], to: choices[0] },
    ]
  })
}

const PART = { early: [1, 10], mid: [11, 20], late: [21, 31] }
const PART_OF_MONTH = new RegExp(
  `\\b(?<part>early|mid|late)[- ](?<month>${MONTH})\\b(?!,? \\d{4})`,
  'gi',
)

/** "mid-February", in whichever year is nearest. */
function findPartsOfMonths(text, today) {
  const now = dayNumber(today)
  const year = Number(today.slice(0, 4))
  return [...text.matchAll(PART_OF_MONTH)].map(match => {
    const { part, month } = match.groups
    const name = month[0].toUpperCase() + month.slice(1).toLowerCase()
    const [first, last] = PART[part.toLowerCase()]
    const [from] = [year - 1, year, year + 1]
      .map(y => Date.UTC(y, monthNumber(name), first) / DAY_MS)
      .sort((x, y) => Math.abs(x - now) - Math.abs(y - now))
    const monthEnd =
      Date.UTC(Number(toDay(from).slice(0, 4)), monthNumber(name) + 1, 0) /
      DAY_MS
    return {
      end: match.index + match[0].length,
      from,
      to: Math.min(from + last - first, monthEnd),
    }
  })
}

/** "I ran last Saturday" becomes "I ran last Saturday [Saturday 7 June 2025]". */
export function explainDates(text, today) {
  let result = ''
  let position = 0
  const found = [
    ...findPhrases(text, today),
    ...findShortDates(text, today),
    ...findPartsOfMonths(text, today),
  ]
  for (const phrase of found.sort((a, b) => a.end - b.end)) {
    result += `${text.slice(position, phrase.end)} [${range(phrase)}]`
    position = phrase.end
  }
  return result + text.slice(position)
}

const FULL_DATE = new RegExp(`\\b(\\d{1,2}) (${MONTH}) (\\d{4})\\b`, 'g')

const daysIn = text =>
  [...text.matchAll(FULL_DATE)].map(
    ([, day, month, year]) =>
      Date.UTC(+year, monthNumber(month), +day) / DAY_MS,
  )

/** "20 March 2023" as a day number, or null when it isn't a date. */
export const readDate = text => daysIn(text)[0] ?? null

/**
 * The dated lines of some notes. `entry` is the day a line was written about;
 * `event` is the day it happened, when the line gives a date for that.
 */
export function datedLines(notes) {
  return notes.split('\n').flatMap(line => {
    const [entry] = daysIn(line)
    if (entry === undefined) return []
    const fact = line
      .replace(/^[\s\-*•]*(?:\d+[.)]\s+)?/, '')
      .replace(
        /^\[?(?:\w+day,? )?\d{1,2} \w+ \d{4}(?: to (?:\w+day,? )?\d{1,2} \w+ \d{4})?\]?(?: \([^)]*\))?\s*[:,=-]?\s*/,
        '',
      )
      .trim()
    const brackets = line.match(/\[[^\]]*\d{4}[^\]]*\]/g) ?? []
    // Without brackets, "Met Ana on 18 May 2023" still says which day it was.
    const told = brackets.length ? [] : daysIn(fact)
    const event =
      daysIn(brackets[0] ?? '')[0] ?? (told.length === 1 ? told[0] : entry)
    return [{ entry, event, fact, several: brackets.length > 1 }]
  })
}

/** "20 March 2023 to 27 March 2023 is 7 days or 1 weeks" */
export function gap(from, to) {
  const n = to - from
  const longer = [
    n >= 7 && `${+(n / 7).toFixed(1)} weeks`,
    n >= 28 && `${+(n / 30.44).toFixed(1)} months`,
    n >= 330 && `${+(n / 365.25).toFixed(1)} years`,
  ].filter(Boolean)
  return `${written(toDay(from), false)} to ${written(toDay(to), false)} is ${[`${n} days`, ...longer].join(' or ')}`
}
