import { isTimeZone } from './schedule'

export function resolveTimeZone(
  sent: string | undefined,
  user: { timeZone: string | null },
): string {
  if (isTimeZone(sent)) return sent
  return isTimeZone(user.timeZone) ? user.timeZone : 'UTC'
}

/** Reminders run without a browser, so they use the last zone we were sent. */
export async function rememberTimeZone(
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
