import { createHash } from 'node:crypto';
import type { Change, Row } from './match';
import { brandMatch, id, price, same, tokens } from './text';

/**
 * Prices of frames, casings, extension boards and the like. On the site each colour is a record of its own and the whole
 * description is its name; a price list has one line for many colours. Names of both are read the same way, records that
 * differ only in covering and colour make a line, and a row is matched to a line: by size, mounting, wing, leaf, unit and words.
 */
export type SiteAccessory = { key: string; brand: string; kind: string; name: string; price: string };
export type AccessoryAnswer = { lines: string[]; all?: boolean; text: string };
type Parsed = { sizes: string; mount: string; wing: string; leaf: string; unit: string; sale: boolean; words: string[]; coating: string; color: string; label: string };
type Item = SiteAccessory & Parsed & { line: string };
export type Line = { line: string; label: string; price: string; colors: number };
export type AccessoryPlan = {
  changes: (Change & { label: string; coating: string; color: string })[]; same: number; kept: number;
  /** One question per description in the catalog. «prices»: the line is clear, but its colours cost differently now. */
  ask: { id: string; key: string; brand: string; name: string; kind: string; price: string; reason: 'line' | 'prices'; rows: number; options: Line[] }[];
  /** In the catalog, not on the site: accessories are never created here. */
  missing: { n: number; name: string; price: string; reason: string }[];
  errors: { n: number; text: string }[]; untouched: number; unanswered: { n: number; name: string }[];
};

const COATINGS: Record<string, string> = { pvc: 'PVC', пвх: 'PVC', pp: 'PP', пп: 'PP', 'pp elbegy': 'PP', sincrolam: 'Sincrolam', сінкролам: 'Sincrolam', 'super pet': 'Super PET', superpet: 'Super PET', екошпон: 'Екошпон',
  'еко-touch': 'Еко-touch', 'eco-touch': 'Еко-touch', фарба: 'Фарба', 'шпон + фарба': 'Шпон + фарба', 'шпон+фарба': 'Шпон + фарба' };
const coatingOf = (text = '') => COATINGS[text.trim().toLowerCase().replace(/\s+/g, ' ')] ?? '';
/** Words that say nothing about which position it is. */
const EMPTY = new Set(['з', 'із', 'зі', 'для', 'до', 'мм', 'м', 'шт', 'комплект', 'plus', 'і', 'та', 'дверна', 'дверної', 'дверей', 'крило', 'крилом', 'полотна', 'підлоговий', 'універсальна', 'pl', 'в', 'на'].flatMap((word) => tokens(word)));
const KINDS: Record<string, string> = { наличник: 'Лиштва', лиштви: 'Лиштва', добір: 'Добірна дошка', добори: 'Добірна дошка', 'дверна коробка': 'Коробка', 'притворна рейка': 'Притворна планка', плінтуси: 'Плінтус', обшивка: 'Комплект обшивки' };
const stem = (word: string) => word.slice(0, 5);

export function parse(name: string, kind: string): Parsed {
  const segments = name.split(/,\s+/), at = segments.findIndex((part) => coatingOf(part));
  const head = (at < 0 ? segments : segments.slice(0, at)).join(', '), text = name.toLowerCase().replace(/(\d)\s*[хx*×]\s*(?=\d)/g, '$1x');
  // After the unit come notes («Доступна після розпродажу коробок 80х40»): their sizes are not ours.
  const own = head.toLowerCase().replace(/(\d)\s*[хx*×]\s*(?=\d)/g, '$1x').replace(/(\d\s*(?:шт|комплект)).*$/, '$1');
  const mounts = [[/телескоп/, 'телескоп'], [/прибивн/, 'прибивний'], [/звичайн/, 'звичайний']] as const, skip = new Set(tokens(kind).map(stem));
  const words = own.replace(/\d+(x\d+)+/g, ' ').replace(/крило\s*\d+(\s*\/\s*\d+)?/g, ' ').replace(/до полотна\s*\d+/g, ' ').replace(/\d+([.,]\d+)?\s*(шт|комплект|м\b)[^,]*/g, ' ').replace(/телескоп\S*|прибивн\S*|звичайн\S*/g, ' ');
  return {
    sizes: (own.match(/\d+(?:x\d+)+/g) ?? []).join('+'), mount: mounts.find(([rule]) => rule.test(own))?.[1] ?? '', wing: own.match(/крило\s*(\d+(?:\s*\/\s*\d+)?)/)?.[1].replace(/\s/g, '') ?? '',
    leaf: own.match(/до полотна\s*(\d+)/)?.[1] ?? '', unit: /комплект\s*\(|2[.,]5\s*шт|\d\s*комплект/.test(text) ? 'комплект' : /\d\s*шт/.test(text) ? 'шт' : '', sale: /розпродаж(?!у)/.test(text),
    words: [...new Set(tokens(words).filter((word) => !EMPTY.has(word) && !skip.has(stem(word))).map(stem))].sort(),
    coating: at < 0 ? '' : coatingOf(segments[at]), color: at < 0 ? '' : (segments[at + 1] ?? '').replace(/\.$/, ''),
    label: (at < 0 ? segments : [...segments.slice(0, at), ...segments.slice(at + 2)]).join(', '),
  };
}
const short = (...parts: string[]) => createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 10);
const range = (rows: { price: string }[]) => { const all = rows.map((row) => Number(row.price)), low = Math.min(...all), high = Math.max(...all); return low === high ? `${low}` : `${low}–${high}`; };

export function read(site: SiteAccessory[]): Item[] {
  return site.map((row) => {
    const own = parse(row.name, row.kind);
    return { ...row, ...own, line: short(id(row.brand), id(row.kind), own.sizes, own.mount, own.wing, own.leaf, own.unit === 'комплект' ? 'set' : '', own.sale ? 'sale' : '', own.words.join(' ')) };
  });
}
const linesOf = (items: Item[]): Line[] => {
  const lines = new Map<string, Item[]>();
  for (const item of items) { const list = lines.get(item.line); if (list) list.push(item); else lines.set(item.line, [item]); }
  return [...lines.entries()].map(([line, rows]) => ({ line, label: rows[0].label, price: range(rows), colors: rows.length }));
};
/** Positions of a brand as a price list has them, with prices by covering. */
export function lines(site: SiteAccessory[], brand: string, kind?: string) {
  const items = read(site).filter((item) => brandMatch(item.brand, brand) && (!kind || same(tokens(item.kind), tokens(kindOf(kind)))));
  return linesOf(items).map((line) => ({ ...line, coverings: [...new Set(items.filter((item) => item.line === line.line).map((item) => item.coating || '—'))].map((coating) => ({ covering: coating, price: range(items.filter((item) => item.line === line.line && (item.coating || '—') === coating)) })) }));
}
const kindOf = (kind: string) => KINDS[kind.trim().toLowerCase()] ?? kind.trim();

export function planAccessories(rows: Row[], site: SiteAccessory[], decided: (key: string, brand: string) => AccessoryAnswer | undefined, isSkipped: (n: number) => boolean, keep: Set<string>): AccessoryPlan {
  const plan: AccessoryPlan = { changes: [], same: 0, kept: 0, ask: [], missing: [], errors: [], untouched: 0, unanswered: [] };
  const all = read(site), wanted = new Map<string, { to: string; n: number }>(), conflicts = new Set<string>(), brands = new Set<string>();
  for (const row of rows) {
    if (isSkipped(row.n)) continue;
    const name = [row.product, row.type, row.color].filter(Boolean).join(', '), to = price(row.price);
    if (!to || !row.brand || !row.product) { plan.errors.push({ n: row.n, text: `${name || 'порожній рядок'}: ${to ? 'немає бренду або назви' : 'немає ціни'}` }); continue; }
    const kind = kindOf(row.accessory!), ofBrand = all.filter((item) => brandMatch(item.brand, row.brand!)), ofKind = ofBrand.filter((item) => same(tokens(item.kind), tokens(kind)));
    if (!ofKind.length) { plan.missing.push({ n: row.n, name, price: to, reason: `на сайті немає виду «${kind}» у цього бренду` }); continue; }
    brands.add(ofBrand[0].brand);

    // 1. The line. Only what the row says is compared; anything left unclear is a question, not a guess.
    const own = parse(row.product, kind), key = [id(ofBrand[0].brand), id(kind), own.sizes, own.mount, own.wing, own.leaf, own.unit, own.words.join(' ')].join('|');
    const answer = decided(key, ofBrand[0].brand);
    let pool = ofKind;
    if (answer) pool = ofKind.filter((item) => answer.lines.includes(item.line));
    else {
      if (own.sizes) pool = pool.filter((item) => fitsSize(own.sizes, item.sizes));
      if (own.unit) pool = pool.filter((item) => (item.unit === 'комплект') === (own.unit === 'комплект'));
      for (const field of ['mount', 'wing', 'leaf'] as const) if (own[field]) { const exact = pool.filter((item) => item[field] === own[field]); pool = exact.length ? exact : pool.filter((item) => !item[field]); }
      const exact = pool.filter((item) => item.words.join() === own.words.join());
      if (exact.length) pool = exact;
    }
    if (!pool.length) { plan.missing.push({ n: row.n, name, price: to, reason: answer ? 'за вашою відповіддю, такої позиції немає' : 'немає такого розміру або виконання' }); continue; }

    // 2. Covering and colours.
    const coating = coatingOf(row.type), ofCoating = row.type ? pool.filter((item) => (coating ? item.coating === coating : same(tokens(item.coating), tokens(row.type)))) : pool;
    if (!ofCoating.length) { plan.missing.push({ n: row.n, name, price: to, reason: `немає покриття «${row.type}»` }); continue; }
    const colors = (row.color ?? '').split('|').map((color) => color.trim()).filter(Boolean), unknown = colors.filter((color) => !ofCoating.some((item) => same(tokens(item.color), tokens(color))));
    if (unknown.length) plan.missing.push({ n: row.n, name: [row.product, row.type, unknown.join(', ')].filter(Boolean).join(', '), price: to, reason: 'немає такого кольору' });
    const hits = colors.length ? ofCoating.filter((item) => colors.some((color) => same(tokens(item.color), tokens(color)))) : ofCoating;
    if (!hits.length) continue;

    // A colour on sale keeps its price unless the catalog names it.
    const regular = ofCoating.filter((item) => !item.sale || own.sale || (colors.length > 0 && hits.includes(item))), choice = regular.length ? regular : ofCoating, chosen = colors.length ? hits : hits.filter((item) => choice.includes(item));
    const options = linesOf(answer ? chosen : choice), prices = new Set(chosen.map((item) => Number(item.price)));
    // Sizes alone are not enough: a frame of one size is made of wood, MDF or a sandwich. A sale price is not overwritten unasked.
    const words = new Set(own.words), clearance = !own.sale && choice.every((item) => item.sale), clear = !!answer || (!clearance && options.length === 1 && (choice[0].words.every((word) => words.has(word)) || own.words.every((word) => choice[0].words.includes(word))) && (own.sizes !== '' || choice[0].sizes === ''));
    const reason = !clear ? 'line' : !colors.length && prices.size > 1 && !answer?.all ? 'prices' : null;
    if (reason) {
      const question = short(reason, key, ...options.map((line) => line.line).sort());
      const entry = plan.ask.find((item) => item.id === question);
      if (entry) entry.rows += 1; else plan.ask.push({ id: question, key, brand: ofBrand[0].brand, name: row.product, kind, price: to, reason, rows: 1, options: options.slice(0, 12) });
      plan.unanswered.push({ n: row.n, name: `${kind} ${name}` });
      continue;
    }
    for (const hit of chosen) {
      const earlier = wanted.get(hit.key);
      if (earlier && earlier.to !== to) { conflicts.add(hit.key); plan.errors.push({ n: row.n, text: `для «${hit.name}» у каталозі дві ціни: ${earlier.to} і ${to}, не записується жодна` }); } else wanted.set(hit.key, { to, n: row.n });
    }
  }
  for (const item of all) {
    const want = wanted.get(item.key);
    if (!want) { if (brands.has(item.brand)) plan.untouched += 1; continue; }
    if (conflicts.has(item.key)) continue;
    if (keep.has(item.key)) { plan.kept += 1; continue; }
    if (Number(item.price) === Number(want.to)) plan.same += 1;
    else plan.changes.push({ key: item.key, productId: '', name: item.name, from: item.price, to: want.to, n: want.n, label: item.label, coating: item.coating, color: item.color });
  }
  return plan;
}
/** "70x10" fits "70x10x2150": a price list often leaves the length out. */
const fitsSize = (asked: string, has: string) => asked === has || (!asked.includes('+') && has.split('+').some((size) => `${size}x`.startsWith(`${asked}x`)));
