const FONT = "'Schibsted Grotesk', Helvetica, Arial, sans-serif"

/** One look for every email. All values are HTML, so escape user text first. */
export function emailLayout({
  heading,
  text,
  link,
  note,
}: {
  heading: string
  text: string
  link: { url: string; label: string }
  note: string
}): string {
  return `
    <!DOCTYPE html>
    <html>
      <body style="margin: 0; padding: 32px 16px; background-color: #ffffff; font-family: ${FONT}; color: #17492f;">
        <table cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width: 600px; margin: 0 auto;">
          <tr>
            <td bgcolor="#f7b6cc" style="padding: 20px 24px; background-color: #f7b6cc; color: #17492f; font-size: 32px; line-height: 1.1; font-weight: 800; letter-spacing: -1.4px;">steg</td>
          </tr>
          <tr>
            <td style="padding: 28px 24px 32px;">
              <h1 style="margin: 0 0 8px 0; color: #17492f; font-size: 26px; line-height: 1.2; font-weight: 700; letter-spacing: -0.6px;">${heading}</h1>
              <p style="margin: 0 0 24px 0; color: #17492f; font-size: 17px; line-height: 1.5;">${text}</p>
              <a href="${link.url}" style="display: inline-block; padding: 13px 24px; background-color: #17492f; border-radius: 6px; color: #ffffff; font-size: 17px; font-weight: 700; text-decoration: none;">${link.label}</a>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; border-top: 1px solid #f3bfd1; color: #3f6350; font-size: 14px; line-height: 1.5;">${note}</td>
          </tr>
        </table>
      </body>
    </html>
  `
}
