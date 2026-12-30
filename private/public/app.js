const $ = id => document.getElementById(id)
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}
const api = async (path, body, method = body ? 'POST' : 'GET') => {
  const response = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) throw new Error((await response.json()).error)
  return response
}

const pad = n => String(n).padStart(2, '0')
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const dayName = day => {
  if (day === today()) return 'today'
  const date = new Date(`${day}T00:00:00`)
  return date
    .toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      ...(date.getFullYear() !== new Date().getFullYear() && {
        year: 'numeric',
      }),
    })
    .toLowerCase()
}

const say = (text = '', isError = false) => {
  $('status').textContent = text
  $('status').classList.toggle('danger', isError)
}

/* Asking */

let asking = false
$('ask').addEventListener('submit', async event => {
  event.preventDefault()
  const question = $('question').value.trim()
  if (!question || asking) return
  asking = true
  $('ask').querySelector('button').disabled = true
  $('answer').hidden = true
  say('looking through your entries…')
  try {
    const response = await api('/api/ask', { question, today: today() })
    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += value
      const lines = buffer.split('\n')
      buffer = lines.pop()
      for (const line of lines) {
        const message = JSON.parse(line)
        if (message.error) throw new Error(message.error)
        if (message.reading)
          say(
            `reading ${message.reading} ${message.reading === 1 ? 'entry' : 'entries'}…`,
          )
        if (message.answer) showAnswer(message)
        if (message.checking) say('checking that against your notes…')
      }
    }
  } catch (error) {
    say(error.message || 'That didn’t work. Please try again.', true)
  }
  asking = false
  $('ask').querySelector('button').disabled = false
})

function showAnswer({ answer, sources, done }) {
  const list = make('ul')
  for (const { id, day, quote } of sources ?? []) {
    const link = make('a', { href: `#entry-${id}` }, dayName(day))
    link.addEventListener('click', event => {
      event.preventDefault()
      void openEntry(id)
    })
    list.append(
      make(
        'li',
        {},
        make('h3', {}, link),
        make('p', {}, make('mark', {}, quote)),
      ),
    )
  }
  $('answer').replaceChildren(make('p', {}, answer), list)
  $('answer').hidden = false
  if (done) say()
}

/* Entries */

let oldest = null
function entryRow(entry) {
  const item = make('li', { id: `entry-${entry.id}`, tabIndex: -1 })
  const show = () => {
    const row = make('div', { className: 'row' })
    const edit = make('button', { className: 'quiet', type: 'button' }, 'edit')
    const remove = make(
      'button',
      { className: 'quiet', type: 'button' },
      'delete',
    )
    edit.onclick = () => {
      const box = make('textarea', { value: entry.text })
      box.setAttribute('aria-label', 'Edit entry')
      const save = make('button', { type: 'button' }, 'save')
      const cancel = make(
        'button',
        { className: 'quiet', type: 'button' },
        'cancel',
      )
      save.onclick = async () => {
        if (!box.value.trim()) return
        try {
          await api(
            `/api/entries/${entry.id}`,
            { text: box.value, day: entry.day },
            'PUT',
          )
          entry.text = box.value.trim()
          show()
        } catch (error) {
          save.after(make('span', { className: 'danger' }, error.message))
        }
      }
      cancel.onclick = show
      item.replaceChildren(
        make('h3', {}, dayName(entry.day)),
        box,
        make('div', { className: 'row' }, save, cancel),
      )
      box.focus()
    }
    remove.onclick = () => {
      const yes = make(
        'button',
        { className: 'danger', type: 'button' },
        'delete entry',
      )
      const no = make(
        'button',
        { className: 'quiet', type: 'button' },
        'cancel',
      )
      yes.onclick = async () => {
        await api(`/api/entries/${entry.id}`, undefined, 'DELETE')
        item.remove()
      }
      no.onclick = show
      row.replaceChildren(yes, no)
      no.focus()
    }
    row.append(edit, remove)
    item.replaceChildren(
      make('h3', {}, dayName(entry.day)),
      make('p', {}, entry.text),
      row,
    )
  }
  show()
  return item
}

async function loadEntries(reset) {
  if (reset) {
    oldest = null
    $('entries').replaceChildren()
  }
  const query = oldest ? `?before=${oldest.day}&id=${oldest.id}` : ''
  const { entries, more } = await (await api(`/api/entries${query}`)).json()
  $('entries').append(...entries.map(entryRow))
  oldest = entries.at(-1) ?? oldest
  $('more').hidden = !more
  $('entries-section').hidden = !$('entries').children.length
}
$('more').onclick = () => loadEntries()

async function openEntry(id) {
  let item = $(`entry-${id}`)
  if (!item) {
    const entry = await (await api(`/api/entries/${id}`)).json()
    item = entryRow(entry)
    $('entries').prepend(item)
  }
  item.scrollIntoView({ block: 'start' })
  item.focus({ preventScroll: true })
}

$('day').value = today()
$('write').addEventListener('submit', async event => {
  event.preventDefault()
  const text = $('text').value.trim()
  if (!text) return
  try {
    await api('/api/entries', { text, day: $('day').value || today() })
    $('text').value = ''
    $('day').value = today()
    await loadEntries(true)
    void watch()
  } catch (error) {
    say(error.message, true)
  }
})
$('text').addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey))
    $('write').requestSubmit()
})
$('files').addEventListener('change', async () => {
  const files = [...$('files').files]
  $('files').value = ''
  if (!files.length) return
  say('adding your notes…')
  let added = 0
  let same = 0
  try {
    for (const file of files) {
      const body = {
        name: file.name,
        text: await file.text(),
        day: (d =>
          `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)(
          new Date(file.lastModified),
        ),
      }
      const result = await (await api('/api/import', body)).json()
      added += result.added
      same += result.same
    }
    await loadEntries(true)
    say(
      `added ${added} ${added === 1 ? 'entry' : 'entries'}${same ? `, ${same} already here` : ''}`,
    )
    setTimeout(watch, 1500)
  } catch (error) {
    say(error.message, true)
  }
})

/* Getting ready: the model loading, then new entries being indexed. */

let watching = false
async function watch() {
  if (watching) return
  watching = true
  for (;;) {
    const state = await (await api('/api/state')).json().catch(() => null)
    if (!state) break
    const ready = state.model === 'ready'
    $('ask').querySelector('button').disabled = !ready || asking
    if (!asking) {
      if (state.model === 'failed') say(state.error, true)
      else if (!ready) say('getting ready…')
      else if (state.waiting)
        say(`${state.waiting} entries still to read through`)
      else if (/ready|still to read/.test($('status').textContent)) say()
    }
    if (state.model === 'failed' || (ready && !state.waiting)) break
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  watching = false
}

void loadEntries(true)
void watch()
