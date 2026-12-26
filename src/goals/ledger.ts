/**
 * Changes to a goal's check-ins that can be taken back exactly.
 *
 * A check-in holds the running total of its period, so adding to a past day
 * also raises the later days of that period.
 */
import { type Prisma } from '@prisma/client'
import { type Goal, type GoalProgress } from 'wasp/entities'
import { countsToday, localDay, middleOf, type Day } from './schedule'

type Transaction = Prisma.TransactionClient

/** Makes changes to one person's goals wait for each other. */
export async function lockGoals(tx: Transaction, userId: string) {
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`
}

/** The check-ins of the period that holds `day`, split around that day. */
function aroundDay(
  goal: Goal,
  checkIns: GoalProgress[],
  day: Day,
  timeZone: string,
) {
  const dated = checkIns
    .map(checkIn => ({ ...checkIn, day: localDay(checkIn.date, timeZone) }))
    .sort((a, b) => a.date.getTime() - b.date.getTime())
  return {
    before: dated.filter(c => c.day < day && countsToday(goal, c.day, day)),
    // Travel between time zones can leave two on one day; the last one counts.
    onDay: dated.filter(c => c.day === day).pop(),
    after: dated.filter(c => c.day > day && countsToday(goal, day, c.day)),
  }
}

/** The period's total up to a day, or null when nothing is checked in. */
export function totalOn(
  goal: Goal,
  checkIns: GoalProgress[],
  day: Day,
  timeZone: string,
): number | null {
  const { before, onDay, after } = aroundDay(goal, checkIns, day, timeZone)
  const latest = onDay ?? before[before.length - 1]
  if (goal.type === 'YES_NO' && !latest?.value) {
    return after.some(({ value }) => value > 0) ? 1 : (latest?.value ?? null)
  }
  return latest?.value ?? null
}

/** Adds to a day and says what was really added, so it can be taken back. */
export async function addToDay(
  tx: Transaction,
  goal: Goal,
  { day, amount }: { day: Day; amount: number },
  { timeZone, now }: { timeZone: string; now: Date },
): Promise<{ amount: number; madeCheckIn: boolean }> {
  const checkIns = await tx.goalProgress.findMany({
    where: { goalId: goal.id },
  })
  const { before, onDay, after } = aroundDay(goal, checkIns, day, timeZone)
  const total = totalOn(goal, checkIns, day, timeZone) ?? 0
  const added = goal.type === 'YES_NO' ? Math.max(0, 1 - total) : amount
  const base = (onDay ?? before[before.length - 1])?.value ?? 0

  if (onDay) {
    await tx.goalProgress.update({
      where: { id: onDay.id },
      data: { value: base + added },
    })
  } else {
    const isToday = day === localDay(now, timeZone)
    await tx.goalProgress.create({
      data: {
        goalId: goal.id,
        value: base + added,
        date: isToday ? now : middleOf(day, timeZone),
      },
    })
  }
  await tx.goalProgress.updateMany({
    where: { id: { in: after.map(({ id }) => id) } },
    data: { value: { increment: added } },
  })
  return { amount: added, madeCheckIn: !onDay }
}

/** Takes back what addToDay added. */
export async function takeFromDay(
  tx: Transaction,
  goal: Goal,
  { day, amount }: { day: Day; amount: number },
  { timeZone, removeCheckIn }: { timeZone: string; removeCheckIn: boolean },
) {
  const checkIns = await tx.goalProgress.findMany({
    where: { goalId: goal.id },
  })
  const { onDay, after } = aroundDay(goal, checkIns, day, timeZone)
  for (const { id, value } of onDay ? [onDay, ...after] : after) {
    if (id === onDay?.id && removeCheckIn) {
      await tx.goalProgress.delete({ where: { id } })
    } else if (amount > 0) {
      await tx.goalProgress.update({
        where: { id },
        data: { value: Math.max(0, value - amount) },
      })
    }
  }
}
