import { type Goal, type GoalProgress, type Reminder } from 'wasp/entities'
import {
  type CreateGoal,
  type DeleteGoal,
  type GetGoals,
  type SetReminder,
  type UpdateGoalProgress,
} from 'wasp/server/operations'
import { HttpError } from 'wasp/server'
import { countsToday, isTimeZone, localDay } from './schedule'

const MS_PER_HOUR = 60 * 60 * 1000

type WithTimeZone = {
  /** The person's IANA time zone, sent by their browser. */
  timeZone?: string
}

export type GoalWithProgress = Goal & {
  /** The latest check-in of the current period, or empty. */
  progress: GoalProgress[]
  reminder: Reminder | null
}

function resolveTimeZone(
  sent: string | undefined,
  user: { timeZone: string | null },
): string {
  if (isTimeZone(sent)) return sent
  return isTimeZone(user.timeZone) ? user.timeZone : 'UTC'
}

/** Reminders run without a browser, so they use the last zone we were sent. */
async function rememberTimeZone(
  sent: string | undefined,
  user: { id: string; timeZone: string | null },
  User: {
    update: (args: {
      where: { id: string }
      data: { timeZone: string }
    }) => Promise<unknown>
  },
) {
  if (isTimeZone(sent) && sent !== user.timeZone) {
    await User.update({ where: { id: user.id }, data: { timeZone: sent } })
  }
}

/**
 * Arguments come straight from the browser. Prisma reads an object in place of
 * an id as a filter, and { not: '' } would match everyone's goals.
 */
function requireId(id: unknown) {
  if (typeof id !== 'string') {
    throw new HttpError(400, 'Goal id must be text')
  }
}

/** Turns 'HH:MM' into the time of day stored on a reminder. */
function parseReminderTime(time: string): Date {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new HttpError(400, 'Reminder time must look like 09:30')
  }
  return new Date(`1970-01-01T${time}:00.000Z`)
}

export const getGoals: GetGoals<
  WithTimeZone | undefined,
  GoalWithProgress[]
> = async (args, context) => {
  if (!context.user) {
    throw new HttpError(401, 'You must be logged in to view goals')
  }

  const timeZone = resolveTimeZone(args?.timeZone, context.user)
  const today = localDay(new Date(), timeZone)

  const goals = await context.entities.Goal.findMany({
    where: { userId: context.user.id },
    include: {
      progress: { orderBy: { date: 'desc' }, take: 1 },
      reminder: true,
    },
    orderBy: [{ endDate: 'asc' }, { name: 'asc' }],
  })

  return goals.map(goal => ({
    ...goal,
    progress: goal.progress.filter(({ date }) =>
      countsToday(goal, localDay(date, timeZone), today),
    ),
  }))
}

type CreateGoalInput = WithTimeZone &
  Pick<Goal, 'name' | 'type' | 'category' | 'frequency' | 'startDate'> & {
    cycleLength?: number
    cycleUnit?: 'days' | 'weeks' | 'months'
    targetValue: number | null
    isReverse: boolean
    endDate?: Date
    /** 'HH:MM' in the person's time zone, or null for no emails. */
    reminderTime?: string | null
  }

export const createGoal: CreateGoal<CreateGoalInput, Goal> = async (
  args,
  context,
) => {
  if (!context.user) {
    throw new HttpError(401, 'You must be logged in to create goals')
  }

  // One-time goals have no period to fall behind in.
  const reminder =
    args.reminderTime && args.frequency !== 'ONE_TIME'
      ? { create: { time: parseReminderTime(args.reminderTime) } }
      : undefined

  await rememberTimeZone(args.timeZone, context.user, context.entities.User)

  return context.entities.Goal.create({
    data: {
      name: args.name,
      type: args.type,
      category: args.category,
      frequency: args.frequency,
      cycleLength: args.cycleLength,
      cycleUnit: args.cycleUnit,
      startDate: args.startDate,
      targetValue: args.targetValue,
      isReverse: args.isReverse,
      endDate: args.endDate,
      userId: context.user.id,
      reminder,
    },
  })
}

type UpdateGoalProgressInput = WithTimeZone & {
  goalId: string
  /** The running total for the current period, or 0/1 for yes/no goals. */
  value: number
}

export const updateGoalProgress: UpdateGoalProgress<
  UpdateGoalProgressInput,
  GoalProgress
> = async ({ goalId, value, timeZone: sentTimeZone }, context) => {
  if (!context.user) {
    throw new HttpError(401, 'You must be logged in to update goals')
  }
  if (!Number.isInteger(value) || value < 0) {
    throw new HttpError(400, 'Enter a whole number, 0 or more')
  }

  requireId(goalId)
  const goal = await context.entities.Goal.findFirst({
    where: { id: goalId, userId: context.user.id },
  })
  if (!goal) {
    throw new HttpError(404, 'Goal not found')
  }

  await rememberTimeZone(sentTimeZone, context.user, context.entities.User)

  // Each day keeps its own row, so a new check-in never replaces an older day.
  const timeZone = resolveTimeZone(sentTimeZone, context.user)
  const now = new Date()
  const latest = await context.entities.GoalProgress.findFirst({
    where: {
      goalId,
      date: { gte: new Date(now.getTime() - 48 * MS_PER_HOUR) },
    },
    orderBy: { date: 'desc' },
  })

  if (latest && localDay(latest.date, timeZone) === localDay(now, timeZone)) {
    return context.entities.GoalProgress.update({
      where: { id: latest.id },
      data: { value, date: now },
    })
  }
  return context.entities.GoalProgress.create({
    data: { goalId, value, date: now },
  })
}

type SetReminderInput = WithTimeZone & {
  goalId: string
  /** 'HH:MM' in the person's time zone, or null to turn emails off. */
  time: string | null
}

export const setReminder: SetReminder<SetReminderInput, void> = async (
  { goalId, time, timeZone },
  context,
) => {
  if (!context.user) {
    throw new HttpError(401, 'You must be logged in to change reminders')
  }

  requireId(goalId)
  const goal = await context.entities.Goal.findFirst({
    where: { id: goalId, userId: context.user.id },
  })
  if (!goal) {
    throw new HttpError(404, 'Goal not found')
  }

  if (time === null) {
    // Keep the row: it remembers when the last email went out.
    await context.entities.Reminder.updateMany({
      where: { goalId },
      data: { enabled: false },
    })
    return
  }
  if (goal.frequency === 'ONE_TIME') {
    throw new HttpError(400, 'One-time goals have no reminders')
  }

  const data = { time: parseReminderTime(time), enabled: true }
  await rememberTimeZone(timeZone, context.user, context.entities.User)
  await context.entities.Reminder.upsert({
    where: { goalId },
    update: data,
    create: { goalId, ...data },
  })
}

export const deleteGoal: DeleteGoal<{ id: string }, void> = async (
  { id },
  context,
) => {
  if (!context.user) {
    throw new HttpError(401, 'You must be logged in to delete goals')
  }

  requireId(id)
  const { count } = await context.entities.Goal.deleteMany({
    where: { id, userId: context.user.id },
  })
  if (count === 0) {
    throw new HttpError(404, 'Goal not found')
  }
}
