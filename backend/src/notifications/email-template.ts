// E-mail de notification mis en forme (HTML, styles en ligne pour les messageries) avec sa version texte.
export interface NotificationEmailContent {
  firstName: string;
  title: string;
  body: string;
  url: string | null;
  unsubscribe: { label: string; url: string } | null;
}

const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const COLORS = {
  brand: '#0f766e',
  text: '#1f2937',
  muted: '#6b7280',
  border: '#e5e7eb',
  page: '#f5f5f4',
} as const;

export function renderNotificationEmail(content: NotificationEmailContent) {
  const { firstName, title, body, url, unsubscribe } = content;
  const text = [
    `Bonjour ${firstName},`,
    body,
    ...(url ? [`Ouvrir sur Dohoun : ${url}`] : []),
    'L’équipe Dohoun',
    ...(unsubscribe ? [`${unsubscribe.label} : ${unsubscribe.url}`] : []),
  ].join('\n\n');

  const button = url
    ? `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:${COLORS.brand};color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">Ouvrir sur Dohoun</a></p>`
    : '';
  const footer = unsubscribe
    ? `<p style="margin:16px 0 0;font-size:12px;color:${COLORS.muted}"><a href="${escapeHtml(unsubscribe.url)}" style="color:${COLORS.muted}">${escapeHtml(unsubscribe.label)}</a></p>`
    : '';
  const html = `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:${COLORS.page};font-family:Arial,Helvetica,sans-serif;color:${COLORS.text}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.page}"><tr><td align="center" style="padding:24px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${COLORS.border};border-radius:12px">
<tr><td style="padding:20px 24px;border-bottom:1px solid ${COLORS.border};font-size:20px;font-weight:700;color:${COLORS.brand}">Dohoun</td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.5">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3">${escapeHtml(title)}</h1>
<p style="margin:0 0 12px">Bonjour ${escapeHtml(firstName)},</p>
<p style="margin:0">${escapeHtml(body)}</p>
${button}
<p style="margin:0;color:${COLORS.muted}">L’équipe Dohoun</p>
${footer}
</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
  return { subject: title, text, html };
}
