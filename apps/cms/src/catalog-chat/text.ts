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

/** Close enough to ask: more than half of the words are common, or one name is a part of the other. */
export function similar(a: string[], b: string[]) {
  const x = new Set(a), y = new Set(b), common = [...x].filter((word) => y.has(word)).length;
  return common > 0 && (common / (x.size + y.size - common) > 0.5 || common === Math.min(x.size, y.size));
}

// Russian and Ukrainian spellings of one word, word endings and one typo: «Графит» ~ «Графіт», «Сіра» ~ «Сірий».
const LOOSE: Record<string, string> = { и: 'i', ы: 'i', ї: 'i', й: 'i', є: 'e', э: 'e', ґ: 'г', ь: '', ъ: '' };
const loose = (word: string) => word.replace(/[иыїйєэґьъ]/g, (letter) => LOOSE[letter]).replace(/(.)\1+/g, '$1');
const stem = (word: string) => { const root = word.replace(/(oгo|oмy|iмi|ii|ia|ie|oi|oю|iв|aм|ax|a|я|i|e|o|y|ю)$/, ''); return root.length >= 3 ? root : word; };
function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const alikeWord = (a: string, b: string) => {
  // Article numbers differ by one digit on purpose.
  if (a === b || /\d/.test(a + b)) return a === b;
  const x = loose(a), y = loose(b), shortest = Math.min(x.length, y.length);
  return x === y || (shortest > 3 && stem(x) === stem(y)) || (shortest >= 5 && Math.abs(x.length - y.length) <= 2 && distance(x, y) <= (shortest >= 8 ? 2 : 1));
};
/** `similar`, with words compared loosely. */
export function alike(a: string[], b: string[]) {
  const x = [...new Set(a)], y = [...new Set(b)], left = [...y];
  let common = 0;
  for (const word of x) { const at = left.findIndex((other) => alikeWord(word, other)); if (at >= 0) { common += 1; left.splice(at, 1); } }
  return common > 0 && (common / (x.length + y.length - common) > 0.5 || common === Math.min(x.length, y.length));
}
/** The same words spelled otherwise: «Графит» and «Графіт», not «Дуб» and «Дуб Бостон». */
export function spelledAlike(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  const left = [...b];
  return a.every((word) => { const at = left.findIndex((other) => alikeWord(word, other)); return at >= 0 && !!left.splice(at, 1); });
}
