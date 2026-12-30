// A calculator for the model: it writes a sum out as far as "=", and code fills in the result.
import { gap, readDate } from './dates.js'

// Lengths of time, in minutes up to weeks and in months after that. The two don't mix exactly.
const MINUTES = { minute: 1, hour: 60, day: 1440, week: 10080 }
const MONTHS = { month: 1, year: 12 }
const UNIT = /^(minute|min|hour|hr|day|week|month|year)s?\b/i

const TOKEN =
  /\s*(?:(?<sign>[$£€¥])?\s?(?<number>\d[\d,]*(?:\.\d+)?)(?:[ -]?(?<word>(?!x )\p{L}[\p{L}’'-]*(?: (?!x )\p{L}[\p{L}’'-]*){0,3}))?|(?<op>[-+*/×÷−–()]|x(?= )))/uy

const plain = n => +n.toFixed(2)
const plural = (n, unit) =>
  `${n.toLocaleString('en-US')} ${unit}${n === 1 ? '' : 's'}`

function tokens(text) {
  const found = []
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < text.length) {
    if (!text.slice(TOKEN.lastIndex).trim()) break
    const match = TOKEN.exec(text)
    if (!match) return null
    const { sign, number, word, op } = match.groups
    if (op) {
      found.push({
        op: { '×': '*', x: '*', '÷': '/', '−': '-', '–': '-' }[op] ?? op,
      })
      continue
    }
    const unit = word?.match(UNIT)?.[1].toLowerCase()
    const name = { min: 'minute', hr: 'hour' }[unit] ?? unit
    const value = Number(number.replaceAll(',', ''))
    const last = found.at(-1)
    // "1 hour 4 minutes" and "4 years and 3 months" are each one length of time.
    if (name && last?.units && !last.op) {
      last.units.push([value, name])
      continue
    }
    found.push({ value, sign, units: name && [[value, name]] })
  }
  return found
}

/** Works out "(75 + 32) / 2", minding brackets and what comes first. Anything unexpected gives null. */
function evaluate(list) {
  let at = 0
  const item = () => {
    const token = list[at++]
    if (token?.op === '(') {
      const inside = sum()
      return list[at++]?.op === ')' ? inside : NaN
    }
    return token && !token.op ? token.value : NaN
  }
  const product = () => {
    let total = item()
    while (['*', '/'].includes(list[at]?.op))
      total = list[at++].op === '*' ? total * item() : total / item()
    return total
  }
  const sum = () => {
    let total = product()
    while (['+', '-'].includes(list[at]?.op))
      total = list[at++].op === '+' ? total + product() : total - product()
    return total
  }
  const total = sum()
  return at === list.length && Number.isFinite(total) ? total : null
}

function lengthOfTime(list, total, scale) {
  if (scale === MONTHS) {
    const months = Math.round(Math.abs(total))
    const [years, rest] = [Math.floor(months / 12), months % 12]
    return [years && plural(years, 'year'), rest && plural(rest, 'month')]
      .filter(Boolean)
      .join(' ')
  }
  // In the largest unit it was written in, with hours and minutes kept apart.
  const used = list.flatMap(({ units }) => units?.map(([, unit]) => unit) ?? [])
  const minutes = Math.abs(total)
  if (used.every(unit => unit === 'hour' || unit === 'minute')) {
    const [hours, rest] = [Math.floor(minutes / 60), plain(minutes % 60)]
    return [hours && plural(hours, 'hour'), rest && plural(rest, 'minute')]
      .filter(Boolean)
      .join(' ')
  }
  const unit = used.includes('week') && minutes >= 10080 ? 'week' : 'day'
  return plural(plain(minutes / MINUTES[unit]), unit)
}

const DATES_AT_END =
  /(\d{1,2} \p{L}+ \d{4})\]?\s*(?:to|until|[-–])\s*\[?(?:\p{L}+day,? )?(\d{1,2} \p{L}+ \d{4})\]?\s*=\s*$/u

/** The result for a text that has just reached "=", or an empty string when there is no sum there. */
export function finishSum(text) {
  if (!/=\s*$/.test(text)) return ''
  const line = text.slice(text.lastIndexOf('\n') + 1)
  const dates = line.match(DATES_AT_END)
  if (dates) {
    const [from, to] = [readDate(dates[1]), readDate(dates[2])]
    if (from === null || to === null) return ''
    return gap(Math.min(from, to), Math.max(from, to)).replace(/^.* is /, '')
  }
  // "$5 (cup) + $10 (bowl)" is the same sum without the words in brackets.
  const written = line
    .replace(/=\s*$/, '')
    .replace(/.*=/, '')
    .replace(/\((?=[^()]*\p{L}{3})[^()+*/]*\)/gu, '')
  // The words in front may hold numbers of their own, so start later until it reads as a sum.
  for (const { index } of written.matchAll(/(?<![\d.,$£€¥]\s?)[($£€¥\d]/g)) {
    // Half a sum would give a wrong result that looks right.
    if (/[-+*/×÷−–]\s*$/.test(written.slice(0, index))) return ''
    const list = tokens(written.slice(index))
    const result = list ? resultOf(list) : ''
    if (result) return result
  }
  return ''
}

function resultOf(list) {
  if (!list.some(({ op }) => '+-*/'.includes(op ?? ' '))) return ''
  const units = list.flatMap(
    ({ units }) => units?.map(([, unit]) => unit) ?? [],
  )
  const scale = [MINUTES, MONTHS].find(s => units.every(unit => unit in s))
  const mixed = new Set(units).size > 1
  const numbers = list.filter(({ op }) => !op)
  // Different lengths of time are added up as one kind, and only when every number has one.
  if (mixed) {
    if (!scale || numbers.some(({ units }) => !units)) return ''
    for (const number of numbers)
      number.value = number.units.reduce(
        (total, [n, unit]) => total + n * scale[unit],
        0,
      )
  }
  const total = evaluate(list)
  if (total === null) return ''
  if (mixed) return lengthOfTime(list, total, scale) || '0'
  const sign = numbers.find(({ sign }) => sign)?.sign ?? ''
  const amount = plain(Math.abs(total)).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })
  return `${total < 0 ? '-' : ''}${sign}${amount}`
}
