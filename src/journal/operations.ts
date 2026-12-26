import { type Prisma } from '@prisma/client'
import { type Goal, type GoalUpdate, type Note, type User } from 'wasp/entities'
import { HttpError, prisma } from 'wasp/server'
import {
  type CreateNote,
  type DeleteNote,
  type GetNotes,
  type ReadNote,
  type SetGoalUpdate,
  type UpdateNote,
} from 'wasp/server/operations'
import { addToDay, lockGoals, takeFromDay, totalOn } from '../goals/ledger'
import { rememberTimeZone, resolveTimeZone } from '../goals/time-zone'
import { getPeriod, localDay, localTime } from '../goals/schedule'
import { MAX_ENTRY_LENGTH } from './limits'
import { readEntry } from './reader'

/** Each reading costs money, so one account can't run up the bill. */
const READINGS_PER_DAY = 40

export type JournalUpdate = GoalUpdate & {
  goal: Pick<Goal, 'name' | 'type' | 'category'>
}
export type JournalEntry = Note & { goalUpdates: JournalUpdate[] }

function requireUser(user: User | null | undefined): asserts user is User {
  if (!user) throw new HttpError(401, 'You must be logged in')
}

/** Prisma would read an object in place of an id as a filter. */
function requireId(id: unknown) {
  if (typeof id !== 'string') throw new HttpError(400, 'Id must be text')
}

function requireContent(content: unknown): asserts content is string {
  if (typeof content !== 'string' || !content.trim()) {
    throw new HttpError(400, 'An entry cannot be empty')
  }
  if (content.length > MAX_ENTRY_LENGTH) {
    throw new HttpError(400, `An entry can have ${MAX_ENTRY_LENGTH} characters`)
  }
}

export const getNotes: GetNotes<void, JournalEntry[]> = async (
  _args,
  context,
) => {
  requireUser(context.user)
  return context.entities.Note.findMany({
    where: { userId: context.user.id },
    include: {
      goalUpdates: {
        include: {
          goal: { select: { name: true, type: true, category: true } },
        },
        orderBy: [{ day: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
      },
    },
    orderBy: { createdAt: 'desc' },
  })
}

export const createNote: CreateNote<Pick<Note, 'content'>, Note> = async (
  { content },
  context,
) => {
  requireUser(context.user)
  requireContent(content)
  return context.entities.Note.create({
    data: { content, userId: context.user.id },
  })
}

export const updateNote: UpdateNote<
  { id: string; content: string },
  Note
> = async ({ id, content }, context) => {
  requireUser(context.user)
  requireId(id)
  requireContent(content)

  const note = await context.entities.Note.findFirst({
    where: { id, userId: context.user.id },
  })
  if (!note) throw new HttpError(404, 'Entry not found')
  if (note.content === content) return note

  // The goal updates stay until the new text has been read.
  return context.entities.Note.update({
    where: { id },
    data: { content, readAt: null },
  })
}

/** Goals keep the progress an entry gave them. */
export const deleteNote: DeleteNote<{ id: string }, void> = async (
  { id },
  context,
) => {
  requireUser(context.user)
  requireId(id)
  const { count } = await context.entities.Note.deleteMany({
    where: { id, userId: context.user.id },
  })
  if (count === 0) throw new HttpError(404, 'Entry not found')
}

type UpdateWithGoal = GoalUpdate & { goal: Goal }

async function apply(
  tx: Prisma.TransactionClient,
  update: UpdateWithGoal,
  timeZone: string,
) {
  const result = await addToDay(tx, update.goal, update, {
    timeZone,
    now: new Date(),
  })
  await tx.goalUpdate.update({
    where: { id: update.id },
    data: { status: 'APPLIED', ...result },
  })
}

async function takeBack(
  tx: Prisma.TransactionClient,
  update: UpdateWithGoal,
  timeZone: string,
) {
  // The day's check-in goes too, if entries made it and none still needs it.
  const sameDay = { goalId: update.goalId, day: update.day }
  const others = await tx.goalUpdate.count({
    where: { ...sameDay, status: 'APPLIED', id: { not: update.id } },
  })
  const removeCheckIn = others === 0 && update.madeCheckIn
  await takeFromDay(tx, update.goal, update, { timeZone, removeCheckIn })
  if (!removeCheckIn && update.madeCheckIn) {
    // Hand the check-in on, so it goes when the last of them is undone.
    const heir = await tx.goalUpdate.findFirst({
      where: { ...sameDay, status: 'APPLIED', id: { not: update.id } },
    })
    if (heir) {
      await tx.goalUpdate.update({
        where: { id: heir.id },
        data: { madeCheckIn: true },
      })
    }
  }
}

/** Counts every call to Claude, so rereading one entry hits the limit too. */
async function countReading(userId: string, User: typeof prisma.user) {
  const readingDay = new Date().toISOString().slice(0, 10)
  await User.updateMany({
    where: {
      id: userId,
      OR: [{ readingDay: null }, { readingDay: { not: readingDay } }],
    },
    data: { readingDay, readings: 0 },
  })
  const { count } = await User.updateMany({
    where: { id: userId, readings: { lt: READINGS_PER_DAY } },
    data: { readings: { increment: 1 } },
  })
  if (count === 0) {
    throw new HttpError(
      429,
      'Your entry is saved. Claude has read enough for today, so try again tomorrow.',
    )
  }
}

type ReadNoteInput = { id: string; timeZone?: string }

/** Reads an entry and updates the goals it mentions. */
export const readNote: ReadNote<ReadNoteInput, void> = async (
  { id, timeZone: sentTimeZone },
  context,
) => {
  const { user, entities } = context
  requireUser(user)
  requireId(id)

  const note = await entities.Note.findFirst({
    where: { id, userId: user.id },
  })
  if (!note) throw new HttpError(404, 'Entry not found')
  if (note.readAt) return

  await rememberTimeZone(sentTimeZone, user, entities.User)
  const timeZone = resolveTimeZone(sentTimeZone, user)
  const today = localDay(note.createdAt, timeZone)

  const goals = await entities.Goal.findMany({
    where: { userId: user.id },
    include: {
      progress: true,
      goalUpdates: { where: { status: 'APPLIED' } },
    },
    orderBy: { createdAt: 'asc' },
  })

  // Ignore what an earlier version of this entry did: it is about to go.
  const totalWithoutThis = (goal: (typeof goals)[number], day: string) => {
    const total = totalOn(goal, goal.progress, day, timeZone)
    if (total === null) return null
    const start = getPeriod(goal, day)?.start
    const own = goal.goalUpdates
      .filter(
        update =>
          update.noteId === id &&
          (goal.type === 'YES_NO' || update.day <= day) &&
          getPeriod(goal, update.day)?.start === start,
      )
      .reduce((sum, { amount }) => sum + amount, 0)
    return Math.max(0, total - own)
  }

  if (goals.length > 0) await countReading(user.id, entities.User)
  const changes =
    goals.length === 0
      ? []
      : await readEntry({
          entry: note.content,
          today,
          time: localTime(note.createdAt, timeZone),
          goals,
          totalOn: (goal, day) =>
            totalWithoutThis(goals.find(({ id }) => id === goal.id)!, day),
          recorded: goals
            .flatMap(({ goalUpdates }) => goalUpdates)
            .filter(update => update.noteId !== id && update.day <= today)
            .sort((a, b) => (a.day < b.day ? 1 : -1))
            .slice(0, 30),
        })

  await prisma.$transaction(async tx => {
    await lockGoals(tx, user.id)

    // Only save the reading if the entry hasn't been changed or read since.
    const claimed = await tx.note.updateMany({
      where: { id, content: note.content, readAt: null },
      data: { readAt: new Date() },
    })
    if (claimed.count === 0) return

    const earlier = await tx.goalUpdate.findMany({
      where: { noteId: id },
      include: { goal: true },
    })
    for (const update of earlier) {
      if (update.status === 'APPLIED') await takeBack(tx, update, timeZone)
      if (update.status === 'APPLIED' || update.status === 'SUGGESTED') {
        await tx.goalUpdate.delete({ where: { id: update.id } })
      }
    }

    for (const { sure, ...change } of changes) {
      // They already undid this or set the total themselves.
      const decided = earlier.some(
        ({ status, goalId, day }) =>
          (status === 'UNDONE' || status === 'REPLACED') &&
          goalId === change.goalId &&
          day === change.day,
      )
      const goal = await tx.goal.findUnique({ where: { id: change.goalId } })
      if (decided || !goal) continue
      const update = await tx.goalUpdate.create({
        data: { ...change, noteId: id, status: 'SUGGESTED' },
      })
      if (sure) await apply(tx, { ...update, goal }, timeZone)
    }
  })
}

type SetGoalUpdateInput = { id: string; on: boolean; timeZone?: string }

/** Accepts, turns down, undoes or redoes one update from an entry. */
export const setGoalUpdate: SetGoalUpdate<SetGoalUpdateInput, void> = async (
  { id, on, timeZone: sentTimeZone },
  context,
) => {
  const { user } = context
  requireUser(user)
  requireId(id)
  const timeZone = resolveTimeZone(sentTimeZone, user)

  await prisma.$transaction(async tx => {
    await lockGoals(tx, user.id)
    const update = await tx.goalUpdate.findFirst({
      where: { id, note: { userId: user.id }, goal: { userId: user.id } },
      include: { goal: true },
    })
    if (!update) throw new HttpError(404, 'Update not found')
    if (update.status === 'REPLACED') {
      throw new HttpError(409, 'You have set this total by hand since')
    }
    if (on && update.status !== 'APPLIED') {
      await apply(tx, update, timeZone)
    } else if (!on && update.status !== 'UNDONE') {
      if (update.status === 'APPLIED') await takeBack(tx, update, timeZone)
      await tx.goalUpdate.update({
        where: { id },
        data: { status: 'UNDONE', madeCheckIn: false },
      })
    }
  })
}
