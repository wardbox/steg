import { type SendReminders } from 'wasp/server/jobs'
import { emailSender } from 'wasp/server/email'
import { config } from 'wasp/server'
import { getReminderEmailContent } from './reminder-email'
import {
  countsToday,
  isTimeZone,
  localDay,
  localTime,
  reminderWindow,
} from './schedule'

/** Emails people about goals they are behind on. Runs every five minutes. */
export const sendReminders: SendReminders<never, void> = async (
  _args,
  context,
) => {
  const reminders = await context.entities.Reminder.findMany({
    where: { enabled: true },
    include: {
      goal: {
        include: {
          user: true,
          progress: { orderBy: { date: 'desc' }, take: 1 },
        },
      },
    },
  })

  for (const { id, time, lastSentOn, goal } of reminders) {
    const { user } = goal
    const timeZone = isTimeZone(user.timeZone) ? user.timeZone : 'UTC'
    const now = new Date()
    if (localTime(now, timeZone) < localTime(time, 'UTC')) continue

    const today = localDay(now, timeZone)
    const checkIn = goal.progress.find(({ date }) =>
      countsToday(goal, localDay(date, timeZone), today),
    )
    const window = reminderWindow(goal, checkIn?.value ?? null, today)
    if (!window) continue

    // Claim this window before sending. Only one server can win the claim, so
    // nobody gets the same reminder twice.
    const claimed = await context.entities.Reminder.updateMany({
      where: {
        id,
        enabled: true,
        OR: [{ lastSentOn: null }, { lastSentOn: { lt: window } }],
      },
      data: { lastSentOn: today },
    })
    if (claimed.count === 0) continue

    try {
      await emailSender.send({
        // Same sender as the auth emails in main.wasp.
        from: { name: 'steg', email: 'hello@getsteg.app' },
        to: user.email,
        ...getReminderEmailContent({
          goal,
          value: checkIn?.value ?? 0,
          dashboardUrl: `${config.frontendUrl}/dashboard`,
        }),
      })
    } catch (error) {
      console.error(`Could not send reminder ${id}:`, error)
      // Give the claim back so the next run tries again.
      await context.entities.Reminder.updateMany({
        where: { id, lastSentOn: today },
        data: { lastSentOn },
      })
    }
  }
}
