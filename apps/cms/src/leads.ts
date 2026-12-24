/**
 * Requests from the site: free measurement, call back, consultation (pop-up offer, header, product page, cart).
 * Saved to "Заявки" and sent to the manager Telegram chat (when the bot is configured).
 */
import { ensure } from './checkout/domain';
import { api, enabled } from './checkout/telegram';

export const KINDS: Record<string, string> = {
  measure: '📐 Безкоштовний замір дверей',
  callback: '📞 Передзвонити',
  consultation: '💬 Консультація',
};

const optional = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** +380XXXXXXXXX from what a person types: "067 123 45 67", "+38 (067) 123-45-67", "380671234567". */
export function normalizePhone(value: unknown) {
  const digits = typeof value === 'string' ? value.replace(/\D/g, '') : '';
  const local = digits.startsWith('380') ? digits.slice(3) : digits.startsWith('80') ? digits.slice(2) : digits.startsWith('0') ? digits.slice(1) : digits;
  return /^\d{9}$/.test(local) ? `+380${local}` : '';
}

export function parseLead(input: any) {
  ensure(input && typeof input === 'object', 'Порожня заявка');
  const kind = typeof input.kind === 'string' && KINDS[input.kind] ? input.kind : 'callback';
  const phone = normalizePhone(input.phone);
  ensure(phone, 'Перевірте номер телефону');
  return {
    kind, phone,
    name: optional(input.name, 80),
    comment: optional(input.comment, 1000),
    productName: optional(input.productName, 200),
    page: optional(input.page, 300),
    source: optional(input.source, 40),
  };
}

const esc = (value: unknown) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function leadText(lead: any) {
  const site = (process.env.WEB_PUBLIC_URL || '').replace(/\/$/, '');
  const lines = [`<b>${esc(KINDS[lead.kind] || lead.kind)}</b>`, '', `👤 ${esc(lead.name || 'без імені')}`, `📞 ${esc(lead.phone)}`];
  if (lead.productName) lines.push(`🛒 ${esc(lead.productName)}`);
  if (lead.comment) lines.push(`💬 ${esc(lead.comment)}`);
  if (lead.page) lines.push(`🔗 ${esc(site && lead.page.startsWith('/') ? site + lead.page : lead.page)}`);
  const admin = process.env.PUBLIC_URL && lead.documentId
    ? `${process.env.PUBLIC_URL.replace(/\/$/, '')}/admin/content-manager/collection-types/api::lead.lead/${lead.documentId}` : '';
  if (admin) lines.push('', `<a href="${esc(admin)}">Відкрити в адмінці</a>`);
  return lines.join('\n').slice(0, 4000);
}

/** Saves the request; the same phone, kind and comment within 10 minutes (a double click, a repeated form) is not saved twice. */
export async function submitLead(strapi: any, input: any) {
  const data = parseLead(input);
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const recent = await strapi.db.query('api::lead.lead').findOne({where: {phone: data.phone, kind: data.kind, comment: data.comment, createdAt: {$gt: since}}});
  if (recent) return {ok: true};
  const lead = await strapi.documents('api::lead.lead').create({data: {...data, leadStatus: 'new'}});
  if (enabled()) {
    // A Telegram outage must not lose the request: it is already saved.
    await api('sendMessage', {chat_id: process.env.TELEGRAM_CHAT_ID, text: leadText(lead), parse_mode: 'HTML', disable_web_page_preview: true})
      .catch((error: Error) => strapi.log.warn(`Telegram lead notification failed: ${error.message}`));
  }
  return {ok: true};
}
