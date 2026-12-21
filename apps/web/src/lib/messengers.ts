/**
 * Links of the messenger buttons (CMS Global → Viber / Telegram). The manager can write a number, a nick or a ready link;
 * an empty field means the main phone of the shop. Nothing usable → no button.
 */

/** "063 630 31 31", "380636303131", "+380 63 630 31 31" → "+380636303131"; not a phone → undefined. */
export function internationalPhone(value: string): string | undefined {
  if (!/^[\d\s()+-]+$/.test(value)) return undefined;
  const digits = value.replace(/\D/g, "");
  if (/^0\d{9}$/.test(digits)) return `+38${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : undefined;
}

export function viberHref(value: string | null | undefined, phone?: string): string | undefined {
  const own = value?.trim() || phone?.trim();
  if (!own) return undefined;
  if (/^(viber:|https?:\/\/)/i.test(own)) return own;
  const number = internationalPhone(own);
  return number ? `viber://chat?number=${encodeURIComponent(number)}` : undefined;
}

export function telegramHref(value: string | null | undefined, phone?: string): string | undefined {
  const own = value?.trim() || phone?.trim();
  if (!own) return undefined;
  if (/^(tg:|https?:\/\/)/i.test(own)) return own;
  if (/^(t\.me|telegram\.me)\//i.test(own)) return `https://${own}`;
  const number = internationalPhone(own);
  if (number) return `https://t.me/${number}`;
  const nick = own.replace(/^@/, "");
  return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(nick) ? `https://t.me/${nick}` : undefined;
}
