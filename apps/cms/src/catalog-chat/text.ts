/** Reading names as suppliers write them: letter case, look-alike letters and punctuation do not matter. */
// Letters that look the same in Cyrillic and Latin: suppliers mix them ("АL-03").
const TWINS: Record<string, string> = { а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i' };
export function twins(text: string) { return text.replace(/[авеёкмнорстухі]/g, (letter) => TWINS[letter]); }

const cache = new Map<string, string[]>();
export function tokens(text: string | undefined): string[] {
  const known = cache.get(text ?? '');
  if (known) return known;
  if (cache.size > 50_000) cache.clear();
  const words = twins((text ?? '').toLowerCase().replace(/['’ʼ`"«»]/g, '').replace(/\+/g, ' plus ')).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  cache.set(text ?? '', words);
  return words;
}
export const same = (a: string[], b: string[]) => a.length > 0 && (a.join('') === b.join('') || [...new Set(a)].sort().join(' ') === [...new Set(b)].sort().join(' '));
export const id = (text: string | undefined) => tokens(text).join('');
export const brandWords = (brand: string) => { const words = tokens(brand); return [...words, ...[2, 3].map((n) => words.slice(0, n).map((word) => word[0]).join(''))].filter((word) => word.length > 1); };
export const sameBrand = (a: string, b: string) => { const x = tokens(a), y = tokens(b); return x.length > 0 && y.length > 0 && (same(x, y) || x.every((word) => brandWords(b).includes(word)) || y.every((word) => brandWords(a).includes(word))); };
export const brandMatch = (a: string, b: string) => same(tokens(a), tokens(b)) || (sameBrand(a, b) && tokens(a).length === tokens(b).length);
/** "1 234,50 грн" → "1234.5"; null when it is not a price above zero. */
export function price(value: string | undefined): string | null {
  const text = (value ?? '').replace(/[\s\u00a0\u202f]|грн\.?|₴/gi, '').replace(',', '.');
  return /^\d{1,7}(\.\d{1,2})?$/.test(text) && Number(text) > 0 ? String(Number(text)) : null;
}
