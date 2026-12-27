import { type Goal } from 'wasp/entities'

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
    text: `${name}\n\n${status}\n\nCheck in or turn off this reminder: ${dashboardUrl}`,
    html: `
    <!DOCTYPE html>
    <html>
      <body style="margin: 0; padding: 40px 20px; background-color: #ffffff; font-family: Inter, Arial, sans-serif;">
        <table cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width: 600px; margin: 0 auto;">
          <tr>
            <td style="padding: 0 0 24px; color: #121212; font-size: 24px; letter-spacing: -0.5px;">steg</td>
          </tr>
          <tr>
            <td style="padding: 24px 0 32px; border-top: 1px solid #dddddd; border-bottom: 1px solid #dddddd;">
              <h1 style="margin: 0 0 8px 0; color: #121212; font-size: 28px; font-weight: 400; letter-spacing: -0.8px;">${escapeHtml(name)}</h1>
              <p style="margin: 0 0 24px 0; color: #121212; font-size: 16px; line-height: 1.5;">${escapeHtml(status)}</p>
              <a href="${dashboardUrl}" style="display: inline-block; padding: 12px 24px; background-color: #121212; color: #ffffff; font-size: 16px; text-decoration: none;">check in</a>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 0; color: #666666; font-size: 13px;">
              You asked for this reminder. Turn it off under &ldquo;update&rdquo; on <a href="${dashboardUrl}" style="color: #666666;">your dashboard</a>.
            </td>
          </tr>
        </table>
      </body>
    </html>
  `,
  }
}
