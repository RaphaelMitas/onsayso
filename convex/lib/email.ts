import type { Infer } from 'convex/values';
import { v } from 'convex/values';
import { z } from 'zod';
import { env } from '../_generated/server';
import { oneLine } from './describe';
import { appLink } from './links';
import { callOutside } from './outside';

export const mail = v.object({
  to: v.array(v.string()),
  subject: v.string(),
  lines: v.array(v.string()),
  quote: v.optional(v.object({ label: v.string(), text: v.string() })),
  button: v.object({ label: v.string(), path: v.string() }),
});

export type Mail = Infer<typeof mail>;

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (character) => entities[character]);
}

function html({ lines, quote, button }: Mail) {
  const paragraphs = lines.map((line) => `<p>${escapeHtml(line)}</p>`);
  const quoted = quote
    ? [
        `<p style="margin-bottom:4px;color:#555">${escapeHtml(quote.label)}</p>`,
        `<blockquote style="margin:0 0 16px;padding-left:12px;border-left:3px solid #ccc;white-space:pre-wrap">${escapeHtml(quote.text)}</blockquote>`,
      ]
    : [];
  const link = `<p><a href="${escapeHtml(appLink(button.path))}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#111;color:#fff;text-decoration:none">${escapeHtml(button.label)}</a></p>`;
  const style = 'font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#111';
  return `<div style="${style}">${[...paragraphs, ...quoted, link].join('')}</div>`;
}

export const sendsMail = () => Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);

export async function sendMails(mails: Mail[]) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return;
  for (const each of mails) {
    const body = {
      from: env.EMAIL_FROM,
      to: each.to,
      subject: oneLine(each.subject),
      html: html(each),
    };
    const reply = await callOutside(
      new URL('https://api.resend.com/emails'),
      {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      z.object({ id: z.string() }),
    );
    if (!reply.ok) console.error(`Resend did not take an email (status ${reply.status}).`);
  }
}
