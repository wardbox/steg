import { useState } from 'react'
import { Link } from 'wasp/client/router'
import {
  createNote,
  deleteNote,
  getNotes,
  readNote,
  setGoalUpdate,
  updateNote,
  useQuery,
} from 'wasp/client/operations'
import { Button } from '../client/components/ui/button'
import { Textarea } from '../client/components/ui/textarea'
import { CATEGORY_COLORS, CategoryDot } from '../goals/components/category'
import { addDays, localDay } from '../goals/schedule'
import { useToast } from '../hooks/use-toast'
import { cn, getErrorMessage } from '../lib/utils'
import { MAX_ENTRY_LENGTH } from './limits'
import { type JournalEntry, type JournalUpdate } from './operations'

const { timeZone } = Intl.DateTimeFormat().resolvedOptions()

const primaryButton = 'h-11 rounded-none px-5 text-base'
const quietButton =
  'h-11 rounded-none px-3 text-base text-muted-foreground hover:text-foreground'

function dayName(day: string): string {
  const today = localDay(new Date(), timeZone)
  if (day === today) return 'today'
  if (day === addDays(today, -1)) return 'yesterday'
  return new Date(`${day}T00:00:00Z`)
    .toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    })
    .toLowerCase()
}

/** The entry with the words behind each update underlined in its category's color. */
function EntryText({ entry }: { entry: JournalEntry }) {
  const { content, goalUpdates } = entry
  const marks = goalUpdates
    .filter(({ status }) => status !== 'UNDONE')
    .map(({ quote, goal }) => ({
      start: quote ? content.toLowerCase().indexOf(quote.toLowerCase()) : -1,
      length: quote.length,
      category: goal.category,
    }))
    .filter(({ start }) => start >= 0)
    .sort((a, b) => a.start - b.start)

  const parts: React.ReactNode[] = []
  let position = 0
  for (const { start, length, category } of marks) {
    if (start < position) continue
    parts.push(
      content.slice(position, start),
      <span
        key={start}
        className={cn('border-b-2 pb-0.5', CATEGORY_COLORS[category].underline)}
      >
        {content.slice(start, start + length)}
      </span>,
    )
    position = start + length
  }
  parts.push(content.slice(position))
  return (
    <p className='whitespace-pre-wrap break-words text-lg leading-8'>{parts}</p>
  )
}

function UpdateRow({
  update,
  entryDay,
}: {
  update: JournalUpdate
  entryDay: string
}) {
  const { toast } = useToast()
  const [isSaving, setIsSaving] = useState(false)
  const { goal, status, amount, day } = update
  const change = goal.type === 'YES_NO' ? 'done' : `+${amount}`
  const isUndone = status === 'UNDONE'

  const set = async (on: boolean) => {
    setIsSaving(true)
    try {
      await setGoalUpdate({ id: update.id, on, timeZone })
    } catch (error) {
      toast({
        title: 'Not changed. Please try again.',
        description: getErrorMessage(error),
        variant: 'destructive',
      })
    }
    setIsSaving(false)
  }

  const button = (label: string, on: boolean) => (
    <Button
      variant='outline'
      className='h-10 rounded-none border-foreground px-4 font-normal hover:bg-foreground hover:text-background'
      disabled={isSaving}
      aria-label={`${label}: ${goal.name}`}
      onClick={() => set(on)}
    >
      {label}
    </Button>
  )

  return (
    <li className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2'>
      <div
        className={cn(
          'flex min-w-0 items-center gap-3',
          isUndone && 'opacity-50',
        )}
      >
        <CategoryDot category={goal.category} />
        <span className='min-w-0 break-words'>
          <span className='lowercase'>{goal.name}</span>{' '}
          <span
            className={cn(
              'tabular-nums text-muted-foreground',
              isUndone && 'line-through',
            )}
          >
            {change}
          </span>
          {day !== entryDay && (
            <span className='text-muted-foreground'>, {dayName(day)}</span>
          )}
        </span>
      </div>
      <div className='flex items-center gap-2'>
        {status === 'APPLIED' && button('undo', false)}
        {status === 'UNDONE' && button('add back', true)}
        {status === 'SUGGESTED' && (
          <>
            {button('add', true)}
            {button('no', false)}
          </>
        )}
        {status === 'REPLACED' && (
          <span className='text-sm text-muted-foreground'>
            you set the total since
          </span>
        )}
      </div>
    </li>
  )
}

function Entry({
  entry,
  isReading,
  onRead,
}: {
  entry: JournalEntry
  isReading: boolean
  onRead: () => void
}) {
  const { toast } = useToast()
  const [draft, setDraft] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const day = localDay(entry.createdAt, timeZone)
  const suggested = entry.goalUpdates.filter(u => u.status === 'SUGGESTED')
  const decided = entry.goalUpdates.filter(u => u.status !== 'SUGGESTED')

  const save = async () => {
    if (draft === null) return
    try {
      await updateNote({ id: entry.id, content: draft })
      setDraft(null)
      // Entries that were never sent to Claude stay that way.
      if (entry.readAt && draft !== entry.content) onRead()
    } catch (error) {
      toast({
        title: 'Not saved. Please try again.',
        description: getErrorMessage(error),
        variant: 'destructive',
      })
    }
  }

  const remove = async () => {
    try {
      await deleteNote({ id: entry.id })
    } catch (error) {
      toast({
        title: 'Not deleted. Please try again.',
        description: getErrorMessage(error),
        variant: 'destructive',
      })
    }
  }

  return (
    <li className='border-t pt-6'>
      <h2 className='text-xl'>
        {dayName(day)}{' '}
        <span className='text-base font-normal text-muted-foreground'>
          {entry.createdAt.toLocaleTimeString([], {
            hour: 'numeric',
            minute: '2-digit',
          })}
        </span>
      </h2>

      <div className='mt-3'>
        {draft === null ? (
          <EntryText entry={entry} />
        ) : (
          <Textarea
            aria-label='Edit entry'
            autoFocus
            value={draft}
            maxLength={MAX_ENTRY_LENGTH}
            onChange={event => setDraft(event.target.value)}
            className='min-h-40 rounded-none border border-foreground text-lg'
          />
        )}
      </div>

      {suggested.length > 0 && (
        <div className='mt-4 bg-secondary px-4 py-3'>
          <h3 className='text-base'>did these count?</h3>
          <ul>
            {suggested.map(update => (
              <UpdateRow key={update.id} update={update} entryDay={day} />
            ))}
          </ul>
        </div>
      )}
      {decided.length > 0 && (
        <ul className='mt-3'>
          {decided.map(update => (
            <UpdateRow key={update.id} update={update} entryDay={day} />
          ))}
        </ul>
      )}
      {isReading ? (
        <p role='status' className='mt-3 text-muted-foreground'>
          reading your entry…
        </p>
      ) : (
        entry.readAt &&
        entry.goalUpdates.length === 0 && (
          <p className='mt-3 text-muted-foreground'>no goals in this one</p>
        )
      )}

      <div className='-ml-3 mt-2 flex flex-wrap items-center'>
        {draft !== null ? (
          <>
            <Button variant='ghost' className={quietButton} onClick={save}>
              save
            </Button>
            <Button
              variant='ghost'
              className={quietButton}
              onClick={() => setDraft(null)}
            >
              cancel
            </Button>
          </>
        ) : isDeleting ? (
          <>
            <Button
              variant='ghost'
              className={cn(quietButton, 'text-destructive')}
              onClick={remove}
            >
              delete entry, keep goal progress
            </Button>
            <Button
              variant='ghost'
              className={quietButton}
              onClick={() => setIsDeleting(false)}
            >
              cancel
            </Button>
          </>
        ) : (
          <>
            {!entry.readAt && !isReading && (
              <Button variant='ghost' className={quietButton} onClick={onRead}>
                update goals
              </Button>
            )}
            <Button
              variant='ghost'
              className={quietButton}
              disabled={isReading}
              onClick={() => setDraft(entry.content)}
            >
              edit
            </Button>
            <Button
              variant='ghost'
              className={quietButton}
              disabled={isReading}
              onClick={() => setIsDeleting(true)}
            >
              delete
            </Button>
          </>
        )}
      </div>
    </li>
  )
}

export function JournalPage() {
  const { toast } = useToast()
  const { data: entries, error } = useQuery(getNotes)
  const [content, setContent] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [reading, setReading] = useState<Set<string>>(new Set())

  const read = async (id: string) => {
    setReading(ids => new Set(ids).add(id))
    try {
      await readNote({ id, timeZone })
    } catch (error) {
      toast({
        title: 'Goals not updated',
        description: getErrorMessage(error),
        variant: 'destructive',
      })
    }
    setReading(ids => new Set([...ids].filter(other => other !== id)))
  }

  const save = async (updateGoals: boolean) => {
    if (!content.trim() || isSaving) return
    setIsSaving(true)
    try {
      const { id } = await createNote({ content: content.trim() })
      setContent('')
      if (updateGoals) void read(id)
    } catch (error) {
      toast({
        title: 'Not saved. Please try again.',
        description: getErrorMessage(error),
        variant: 'destructive',
      })
    }
    setIsSaving(false)
  }

  return (
    <div className='mx-auto max-w-3xl space-y-12 px-4 py-10 sm:px-6 sm:py-14'>
      <section>
        <h1 className='text-5xl sm:text-6xl'>journal</h1>
        <form
          className='mt-8 space-y-3'
          onSubmit={event => {
            event.preventDefault()
            void save(true)
          }}
        >
          <Textarea
            aria-label='New entry'
            placeholder='What happened today?'
            value={content}
            maxLength={MAX_ENTRY_LENGTH}
            onChange={event => setContent(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                void save(true)
              }
            }}
            className='min-h-40 rounded-none border border-foreground text-lg md:text-lg'
          />
          <div className='flex flex-wrap gap-2'>
            <Button
              type='submit'
              className={primaryButton}
              disabled={isSaving || !content.trim()}
            >
              save and update goals
            </Button>
            <Button
              type='button'
              variant='ghost'
              className={quietButton}
              disabled={isSaving || !content.trim()}
              onClick={() => save(false)}
            >
              just save
            </Button>
          </div>
          <p className='text-sm text-muted-foreground'>
            To update your goals, the entry is sent to Claude, Anthropic&apos;s
            AI.{' '}
            <Link to='/privacy' className='underline'>
              How that works
            </Link>
          </p>
        </form>
      </section>

      {error ? (
        <p role='alert'>Your journal didn&apos;t load. Refresh to try again.</p>
      ) : (
        <ul className='space-y-10'>
          {entries?.map(entry => (
            <Entry
              key={entry.id}
              entry={entry}
              isReading={reading.has(entry.id)}
              onRead={() => read(entry.id)}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
