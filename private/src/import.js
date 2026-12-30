// Turns exported notes into dated entries.
const MONTHS =
  'january february march april may june july august september october november december'.split(
    ' ',
  )
const pad = n => String(n).padStart(2, '0')

const real = (year, month, day) => {
  const date = new Date(Date.UTC(year, month - 1, day))
  return year > 1900 &&
    year < 2200 &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? `${year}-${pad(month)}-${pad(day)}`
    : null
}

/** The date written in a file name or heading: 2024-03-09, 20240309, 9 March 2024 or March 9, 2024. */
export function findDay(text) {
  const iso = text.match(/(?<!\d)(\d{4})([-_./ ]?)(\d{2})\2(\d{2})(?!\d)/)
  if (iso) return real(+iso[1], +iso[3], +iso[4])
  const names = MONTHS.map(m => `${m.slice(0, 3)}(?:${m.slice(3)})?`)
    .concat('sept')
    .join('|')
  const month = name =>
    MONTHS.findIndex(m => m.startsWith(name.slice(0, 3).toLowerCase())) + 1
  const dayFirst = text.match(
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${names})\\.?,? (\\d{4})\\b`,
      'i',
    ),
  )
  if (dayFirst) return real(+dayFirst[3], month(dayFirst[2]), +dayFirst[1])
  const monthFirst = text.match(
    new RegExp(
      `\\b(${names})\\.? (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})\\b`,
      'i',
    ),
  )
  if (monthFirst)
    return real(+monthFirst[3], month(monthFirst[1]), +monthFirst[2])
  return null
}

const localDay = (iso, timeZone) => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'UTC',
    }).format(new Date(iso))
  } catch {
    return String(iso).slice(0, 10)
  }
}

function dayOne(text) {
  const { entries } = JSON.parse(text)
  if (!Array.isArray(entries)) throw new Error()
  return entries
    .filter(entry => entry.text?.trim() && entry.creationDate)
    .map(entry => ({
      day: localDay(entry.creationDate, entry.timeZone),
      text: entry.text
        .replace(/!\[[^\]]*\]\(dayone-moment:[^)]*\)/g, '')
        .replace(/\\([.!()\-+#*_[\]])/g, '$1')
        .trim(),
    }))
    .filter(entry => entry.text)
}

/** One file becomes one entry, or several when it has a dated heading for each day. */
export function readNotes(name, text, fileDay) {
  if (/\.json$/i.test(name)) {
    try {
      return dayOne(text)
    } catch {
      throw new Error(`${name} isn’t a Day One export.`)
    }
  }
  let body = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  let written = null
  const front = body.match(/^---\n([\s\S]*?)\n---\n/)
  if (front) {
    body = body.slice(front[0].length)
    written = findDay(front[1].match(/^(?:date|created).*$/im)?.[0] ?? '')
  }
  const parts = []
  let part = { day: null, lines: [] }
  for (const line of body.split('\n')) {
    const short = line.length < 60 && line.replace(/^#+\s*/, '').trim()
    const day =
      short &&
      (/^#/.test(line) ||
        /^\W*(\d{4}-\d\d-\d\d|\w+,? \w+ \d|\w+ \d{1,2}|\d{1,2} \w+)/.test(
          short,
        ))
        ? findDay(short)
        : null
    if (day) {
      parts.push(part)
      // A heading that is more than a date keeps its words.
      part = {
        day,
        lines: /[a-z]{4,}/i.test(
          short
            .replace(/\w*day|\d|of/gi, '')
            .replace(new RegExp(MONTHS.join('|'), 'gi'), ''),
        )
          ? [short]
          : [],
      }
    } else part.lines.push(line)
  }
  parts.push(part)
  const nameDay = findDay(name)
  return (
    parts
      .map(({ day, lines }) => ({
        day: day ?? written ?? nameDay ?? fileDay,
        text: lines.join('\n').trim(),
      }))
      // A title above the first day isn't an entry.
      .filter(
        ({ text }) => text && (parts.length === 1 || !/^#[^\n]*$/.test(text)),
      )
  )
}
