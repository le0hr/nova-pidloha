import { createHash } from 'node:crypto';

/**
 * Rows of a supplier catalog, as Claude read them, against what is on the site. The server decides what is the same
 * product, so a chat cannot make a copy: a row is a price of something that exists, something new, or — when names are
 * only similar — a question for the person. Pure functions, tests/catalog-chat.test.cjs.
 */
export const FIELDS = ['product', 'color', 'sku', 'price', 'brand', 'category', 'type', 'glass', 'edge', 'side', 'width', 'height', 'construction',
  'thickness', 'class', 'board', 'pack', 'bevel', 'water', 'roll', 'roll_length', 'photo'] as const;
export type Row = { n: number } & Partial<Record<(typeof FIELDS)[number], string>>;
export type SiteRow = {
  key: string; productId: string; product: string; brand: string; category: string; active: boolean; price: string; type: string; color: string;
  glass: string; edge: string; side: string; width: string; height: string; sku: string; code: string; roll: string; board: string;
};
/** Answers of the person: a catalog product is this site product (or new), a row is these site rows, new or skipped. */
export type Decisions = { products: Record<string, string>; rows: Record<string, string[] | 'new' | 'skip'> };
export type Change = { key: string; productId: string; name: string; from: string; to: string; n: number };
export type NewRow = Row & { productId?: string; productName: string };
export type Plan = {
  changes: Change[]; same: number; skipped: number; fresh: NewRow[]; big: number;
  /** Products of the catalog that only resemble ones on the site. */
  askProducts: { product: string; brand: string; rows: number; similar: string[] }[];
  askRows: { n: number; name: string; price: string; reason: string; similar: { key: string; name: string; price: string }[] }[];
  errors: { n: number; text: string }[]; untouched: { count: number; names: string[] }; digest: string;
};

/** Where new goods go; floors: `type` is the first choice on the product page, `filter` a value of the category filter. */
export const CATEGORIES: Record<string, { slug: string; name: string; type?: string; prefix?: string; filter?: [string, string] }> = {
  laminate: { slug: 'pidloha-laminat', name: 'Ламінат', type: 'Ламінат' },
  'vinyl-spc': { slug: 'pidloha-vinilova-pidloha', name: 'Вінілова підлога', type: 'Замкова SPC', filter: ['typ-vinilu', 'Замкова SPC'] },
  'vinyl-lvt': { slug: 'pidloha-vinilova-pidloha', name: 'Вінілова підлога', type: 'Клейова LVT', filter: ['typ-vinilu', 'Клейова LVT'] },
  linoleum: { slug: 'pidloha-linoleum', name: 'Лінолеум', type: 'Лінолеум', prefix: 'Лінолеум' },
  carpet: { slug: 'pidloha-kovrolin', name: 'Ковролін', type: 'Ковролін', prefix: 'Ковролін' },
  interior: { slug: 'dveri-mizhkimnatni', name: 'Міжкімнатні двері' },
  'entrance-apartment': { slug: 'dveri-vhidni', name: 'Вхідні двері', filter: ['typ-dverei', 'Квартирні'] },
  'entrance-street': { slug: 'dveri-vhidni', name: 'Вхідні двері', filter: ['typ-dverei', 'Вуличні'] },
};
/** The shop stopped selling these; a catalog must not bring them back. */
const BANNED = /кроноспан|kronospan/i;
const BIG = 0.3;

// Letters that look the same in Cyrillic and Latin: suppliers mix them ("АL-03").
const TWINS: Record<string, string> = { а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i' };
const GENERIC = new Set(['ламінат', 'лінолеум', 'ковролін', 'килимове', 'покриття', 'вініл', 'вінілова', 'підлога', 'колекція', 'серія', 'двері', 'міжкімнатні', 'вхідні', 'полотно', 'laminate', 'collection'].map((word) => twins(word)));
function twins(text: string) { return text.replace(/[авеёкмнорстухі]/g, (letter) => TWINS[letter]); }

const cache = new Map<string, string[]>();
export function tokens(text: string | undefined): string[] {
  const known = cache.get(text ?? '');
  if (known) return known;
  if (cache.size > 50_000) cache.clear();
  const words = twins((text ?? '').toLowerCase().replace(/['’ʼ`"«»]/g, '').replace(/\+/g, ' plus ')).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  cache.set(text ?? '', words);
  return words;
}
const without = (words: string[], drop: Iterable<string>) => { const set = new Set(drop), rest = words.filter((word) => !set.has(word)); return rest.length ? rest : words; };
const same = (a: string[], b: string[]) => a.length > 0 && (a.join('') === b.join('') || [...new Set(a)].sort().join(' ') === [...new Set(b)].sort().join(' '));
/** Close enough to ask: more than half of the words are common, or one name is a part of the other. */
function similar(a: string[], b: string[]) {
  const x = new Set(a), y = new Set(b), common = [...x].filter((word) => y.has(word)).length;
  return common > 0 && (common / (x.size + y.size - common) > 0.5 || common === Math.min(x.size, y.size));
}
const id = (text: string | undefined) => tokens(text).join('');
const numbers = (text: string | undefined) => (text ?? '').match(/\d+(?:[.,]\d+)?/g)?.map((value) => Number(value.replace(',', '.'))) ?? [];
const brandWords = (brand: string) => { const words = tokens(brand); return [...words, ...[2, 3].map((n) => words.slice(0, n).map((word) => word[0]).join(''))].filter((word) => word.length > 1); };
const sameBrand = (a: string, b: string) => { const x = tokens(a), y = tokens(b); return x.length > 0 && y.length > 0 && (same(x, y) || x.every((word) => brandWords(b).includes(word)) || y.every((word) => brandWords(a).includes(word))); };
const productWords = (name: string, brand: string) => without(tokens(name), [...brandWords(brand), ...GENERIC]);

/** "1 234,50 грн" → "1234.5"; null when it is not a price above zero. */
export function price(value: string | undefined): string | null {
  const text = (value ?? '').replace(/[\s\u00a0\u202f]|грн\.?|₴/gi, '').replace(',', '.');
  return /^\d{1,7}(\.\d{1,2})?$/.test(text) && Number(text) > 0 ? String(Number(text)) : null;
}

const describe = (row: Row) => [row.brand, row.product, row.color, row.glass, row.width && row.height ? `${row.width}×${row.height}` : row.width, row.roll && `рулон ${row.roll} м`].filter(Boolean).join(' · ');
export const siteName = (row: SiteRow) => [row.product, row.color, row.glass, row.edge, row.side, row.width && row.height ? `${row.width}×${row.height}` : row.width, row.roll && `рулон ${row.roll} м`, row.sku].filter(Boolean).join(' · ');

/** What tells two variations of one colour apart: compared only when the catalog gives it and the site has it. */
const DETAILS: [keyof Row & keyof SiteRow, (a: string, b: string) => boolean][] = [
  ['type', (a, b) => same(tokens(a), tokens(b))], ['glass', (a, b) => same(tokens(a), tokens(b))], ['edge', (a, b) => same(tokens(a), tokens(b))], ['side', (a, b) => same(tokens(a), tokens(b))],
  ['width', (a, b) => Number(a) === Number(b)], ['height', (a, b) => Number(a) === Number(b)],
  ['roll', (a, b) => numbers(a).some((value) => numbers(b).includes(value))],
  ['board', (a, b) => numbers(a).slice(0, 3).join() === numbers(b).slice(0, 3).join()],
];

export function planCatalog(rows: Row[], site: SiteRow[], decisions: Decisions = { products: {}, rows: {} }): Plan {
  const byKey = new Map(site.map((row) => [row.key, row]));
  const plan: Plan = { changes: [], same: 0, skipped: 0, fresh: [], big: 0, askProducts: [], askRows: [], errors: [], untouched: { count: 0, names: [] }, digest: '' };
  const asked = new Map<string, Plan['askProducts'][number]>(), wanted = new Map<string, { to: string; n: number }>(), freshKeys = new Set<string>(), brands = new Set<string>();
  const brandCache = new Map<string, SiteRow[]>(), familyCache = new Map<string, SiteRow[]>();
  // "City Line" is not "City Line Express": a brand of exactly this name wins over a similar one.
  const ofBrand = (brand: string) => {
    if (!brandCache.has(brand)) { const exact = site.filter((row) => same(tokens(row.brand), tokens(brand))); brandCache.set(brand, exact.length ? exact : site.filter((row) => sameBrand(row.brand, brand))); }
    return brandCache.get(brand)!;
  };

  for (const row of rows) {
    const fail = (text: string) => plan.errors.push({ n: row.n, text: `${describe(row) || 'порожній рядок'}: ${text}` });
    const ask = (reason: string, options: SiteRow[]) => plan.askRows.push({ n: row.n, name: describe(row), price: row.price ?? '', reason,
      similar: options.slice(0, 6).map((item) => ({ key: item.key, name: siteName(item), price: item.price })) });
    const decided = decisions.rows[row.n];
    if (decided === 'skip') { plan.skipped += 1; continue; }
    if (BANNED.test(`${row.brand} ${row.product}`)) { fail('Kronospan більше не продається'); continue; }
    const to = price(row.price);
    if (!to) { fail(row.price ? `«${row.price}» не схоже на ціну` : 'немає ціни'); continue; }
    if (!row.brand || !row.product) { fail('немає бренду або назви'); continue; }
    const known = ofBrand(row.brand);
    known.forEach((item) => brands.add(item.brand));

    const setPrice = (hits: SiteRow[]) => {
      for (const hit of hits) {
        const earlier = wanted.get(hit.key);
        if (earlier && earlier.to !== to) { fail(`для «${siteName(hit)}» у каталозі дві ціни: ${earlier.to} (рядок ${earlier.n}) і ${to}`); continue; }
        if (earlier) continue;
        wanted.set(hit.key, { to, n: row.n });
        if (Number(hit.price) === Number(to)) plan.same += 1;
        else plan.changes.push({ key: hit.key, productId: hit.productId, name: siteName(hit), from: hit.price, to, n: row.n });
      }
    };
    if (Array.isArray(decided)) { setPrice(decided.map((key) => byKey.get(key)).filter((item): item is SiteRow => !!item)); continue; }

    // 1. The product.
    const words = productWords(row.product, row.brand), alias = decisions.products[row.product];
    const familyKey = `${row.brand}\n${row.product}`;
    if (!familyCache.has(familyKey)) familyCache.set(familyKey, known.filter((item) => (alias && alias !== 'new' ? item.product === alias : same(productWords(item.product, item.brand), words))));
    const family = familyCache.get(familyKey)!;
    const sku = id(row.sku), bySku = sku ? known.filter((item) => id(item.sku) === sku || id(item.code) === sku) : [];
    if (!family.length && alias !== 'new' && decided !== 'new') {
      const near = [...new Set([...bySku, ...known.filter((item) => similar(productWords(item.product, item.brand), words))].map((item) => item.product))];
      if (near.length) {
        const question = asked.get(row.product) ?? { product: row.product, brand: row.brand, rows: 0, similar: near.slice(0, 6) };
        question.rows += 1; asked.set(row.product, question);
        continue;
      }
    }

    // 2. The colour and what tells its variations apart.
    const narrow = (items: SiteRow[]) => DETAILS.reduce((left, [field, equal]) => (row[field] && left.some((item) => item[field]) ? left.filter((item) => !item[field] || equal(row[field]!, item[field])) : left), items);
    const colorOf = (color: string, code: string, product: string) => without(tokens(color), [...tokens(code), ...tokens(product)]);
    const color = colorOf(row.color ?? '', row.sku ?? '', row.product);
    const inFamily = bySku.filter((item) => family.includes(item));
    const colored = inFamily.length ? inFamily : row.color ? family.filter((item) => same(colorOf(item.color, item.sku, item.product), color)) : family;
    const hits = narrow(colored);
    if (hits.length && decided !== 'new') {
      if (new Set(hits.map((item) => Number(item.price))).size > 1) { ask('на сайті це кілька варіантів із різними цінами', hits); continue; }
      setPrice(hits);
      continue;
    }

    // 3. New.
    if (!row.color) { fail('немає кольору, а такого товару на сайті немає'); continue; }
    if (decided !== 'new' && !colored.length) {
      const near = family.filter((item) => similar(colorOf(item.color, item.sku, item.product), color));
      if (near.length) { ask('на сайті є схожий колір', near); continue; }
    }
    const [first] = family;
    if (!first && !CATEGORIES[row.category ?? '']) { fail(`новий товар без категорії (${Object.keys(CATEGORIES).join(', ')})`); continue; }
    const freshKey = [row.brand, row.product, row.color, ...DETAILS.map(([field]) => row[field])].map(id).join('|');
    if (freshKeys.has(freshKey)) { fail('цей рядок у каталозі повторюється'); continue; }
    freshKeys.add(freshKey);
    // The brand as the site has it: no second «EGGER» next to «Egger».
    const brand = known[0]?.brand ?? row.brand, spelled = same(tokens(brand), tokens(row.brand)) ? brand : row.brand;
    plan.fresh.push({ ...row, brand, price: to, productId: first?.productId, productName: first?.product ?? newProductName({ ...row, brand: spelled }) });
  }

  plan.askProducts = [...asked.values()];
  plan.big = plan.changes.filter(isBig).length;
  const untouched = site.filter((row) => brands.has(row.brand) && row.active && !wanted.has(row.key));
  plan.untouched = { count: untouched.length, names: [...new Set(untouched.map((row) => row.product))].slice(0, 15) };
  plan.digest = createHash('sha256').update(JSON.stringify([plan.changes.map(({ key, from, to }) => [key, from, to]).sort(), plan.fresh])).digest('hex').slice(0, 16);
  return plan;
}

export const isBig = ({ from, to }: { from: string; to: string }) => !(Number(from) > 0) || Math.abs(Number(to) / Number(from) - 1) > BIG;

/** "Ковролін AW Sunset", "Egger Classic": floors are named with the type and the brand, doors by the model alone. */
function newProductName(row: Row) {
  const category = CATEGORIES[row.category!];
  if (!category.type) return row.product!.trim();
  const branded = tokens(row.product).some((word) => brandWords(row.brand!).includes(word)) ? row.product! : `${row.brand} ${row.product}`;
  return (category.prefix && !tokens(branded).includes(tokens(category.prefix)[0]) ? `${category.prefix} ${branded}` : branded).trim();
}

/** CSV (";", "," or tab) with a header of FIELDS → rows; `defaults` fill empty cells. */
export function readRows(csv: string, defaults: Record<string, string>, from: number): Row[] {
  const table = parseCsv(csv), header = (table.shift() ?? []).map((name) => name.trim().toLowerCase());
  const unknown = header.filter((name) => !(FIELDS as readonly string[]).includes(name));
  if (!header.includes('price') || !header.includes('product') || unknown.length) {
    throw new Error(`Перший рядок — назви колонок із переліку: ${FIELDS.join(', ')}; обов'язкові product і price.${unknown.length ? ` Невідомі: ${unknown.join(', ')}` : ''}`);
  }
  return table.map((cells, index) => {
    const row: Row = { n: from + index };
    for (const field of FIELDS) { const value = (cells[header.indexOf(field)] ?? '').trim() || (defaults[field] ?? '').trim(); if (value) row[field] = value.slice(0, 500); }
    return row;
  });
}

function parseCsv(text: string): string[][] {
  const header = text.trimStart().split(/\r?\n/, 1)[0];
  const separator = [';', '\t', ','].reduce((best, next) => (header.split(next).length > header.split(best).length ? next : best));
  const rows: string[][] = [];
  let row: string[] = [], value = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) { if (char !== '"') value += char; else if (text[i + 1] === '"') { value += '"'; i += 1; } else quoted = false; }
    else if (char === '"' && !value.trim()) { quoted = true; value = ''; }
    else if (char === separator) { row.push(value); value = ''; }
    else if (char === '\n') { rows.push([...row, value]); row = []; value = ''; }
    else if (char !== '\r') value += char;
  }
  rows.push([...row, value]);
  return rows.filter((cells) => cells.some((cell) => cell.trim()));
}
