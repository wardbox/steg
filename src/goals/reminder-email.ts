import { type Goal } from 'wasp/entities'
import { emailLayout } from '../lib/email-layout'

const PERIOD_NAMES = {
  DAILY: 'today',
  WEEKLY: 'this week',
  MONTHLY: 'this month',
  ANNUAL: 'this year',
  CUSTOM: 'this cycle',
  ONE_TIME: 'so far',
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function getReminderEmailContent({
  goal,
  value,
  dashboardUrl,
}: {
  goal: Pick<Goal, 'name' | 'type' | 'targetValue' | 'frequency'>
  value: number
  dashboardUrl: string
}) {
  const name = goal.name.replace(/\s+/g, ' ').trim()
  const period = PERIOD_NAMES[goal.frequency]
  const status =
    goal.type === 'COUNTABLE' && goal.targetValue
      ? `You're at ${value} of ${goal.targetValue} ${period}.`
      : `Nothing checked in ${period} yet.`

  return {
    subject: `steg: ${name}`,
    text: `${name}\n\n${status}\n\nCheck in, or open the goal to turn this reminder off: ${dashboardUrl}`,
    html: emailLayout({
      heading: escapeHtml(name),
      text: escapeHtml(status),
      link: { url: dashboardUrl, label: 'check in' },
      note: `You asked for this reminder. To turn it off, open the goal on <a href="${dashboardUrl}" style="color: #3f6350;">your dashboard</a>.`,
    }),
  }
}
