import { createHash } from 'node:crypto';
import { planAccessories, type AccessoryAnswer, type AccessoryPlan, type SiteAccessory } from './accessories';
import { CATEGORIES } from './categories';
import { filterValues, yes, type Rule } from './filters';
import { alike, brandWords, id, price, same, sameBrand, similar, spelledAlike, tokens, twins } from './text';
import { emptyProposal, type NewCategory, type NewGroup, type Proposal, type SiteStructure } from './structure';

export { CATEGORIES };

/**
 * Rows of a supplier catalog, as Claude read them, against what is on the site. The server decides what is the same
 * product, so a chat cannot make a copy: a row is a price of something that exists, something new, or — when names are
 * only similar — a question for the person. Pure functions, tests/catalog-chat.test.cjs.
 */
export const FIELDS = ['product', 'color', 'sku', 'price', 'brand', 'category', 'type', 'glass', 'edge', 'side', 'width', 'height', 'construction',
  'thickness', 'class', 'board', 'pack', 'bevel', 'water', 'roll', 'roll_length', 'photo', 'accessory'] as const;
export type Row = { n: number } & Partial<Record<(typeof FIELDS)[number], string>>;
export type SiteRow = {
  key: string; productId: string; product: string; brand: string; category: string; active: boolean; price: string; type: string; color: string;
  glass: string; edge: string; side: string; width: string; height: string; sku: string; code: string; roll: string; board: string;
  /** `active` is what a buyer sees: the variation and its product are both on. */
  productActive?: boolean; hasPhoto?: boolean;
};
/** Answers of the person: a catalog product is this site product (or new), a row is these site rows, new or skipped. */
export type Decisions = { products: Record<string, string>; rows: Record<string, string[] | 'new' | 'skip'>; details?: Record<string, Known>;
  /** Goods of the site the person refused to reprice, and the ones to hide or to show again. */
  keep?: string[]; hide?: string[]; show?: string[]; accessories?: Record<string, AccessoryAnswer>;
  /** New categories and filters, and which goods get them. */
  structure?: Proposal };
/** An answer (a name on the site or «new») and how to show it to people. */
export type Known = { answer: string; text: string };
/** What was agreed about a supplier earlier: the next catalog does not ask again. */
export type Memory = { brand: string; price?: string; skip: { product: string; reason: string }[]; products: Record<string, Known>; details: Record<string, Known>; accessories?: Record<string, AccessoryAnswer> };
export type Change = { key: string; productId: string; name: string; from: string; to: string; n: number };
export type Goods = { key: string; productId: string; product: string; brand: string; name: string; price: string };
export type NewRow = Row & { productId?: string; productName: string; categorySlug?: string };
export type Plan = {
  changes: Change[]; same: number; skipped: number; big: number;
  /** New goods with a photo are created; the ones without wait in the list. */
  fresh: NewRow[]; waiting: NewRow[];
  /** The model is on the site, but its colour, glass or edge is called otherwise: one question for all such rows. */
  askDetails: { id: string; field: string; value: string; products: string[]; rows: number; price: string; options: { value: string; price: string }[]; keys: Record<string, string> }[];
  skippedBy: { product: string; reason: string; rows: number }[];
  /** Products of the catalog that only resemble ones on the site. */
  askProducts: { product: string; brand: string; rows: number; similar: string[] }[];
  askRows: { n: number; name: string; price: string; reason: string; similar: { key: string; name: string; price: string }[] }[];
  errors: { n: number; text: string }[]; untouched: { count: number; names: string[]; goods: Goods[] }; digest: string;
  hide: Goods[]; show: Goods[];
  /** Rows that wait for an answer; they may also be refused without one. */
  unanswered: { n: number; name: string }[];
  /** In the catalog and on the site, but hidden there: priced, not shown until asked. */
  hidden: Goods[];
  /** Goods the person refused; rows sent twice with one price. */
  kept: number; repeated: number;
  /** Earlier answers this plan relies on. */
  remembered: { text: string; rows: number }[];
  accessories: AccessoryPlan;
  /** What looks wrong in the catalog as a whole, in words for the person. */
  warnings: string[];
  structure: StructurePlan;
};
/** What the site gets that it has never had. */
export type StructurePlan = {
  categories: NewCategory[]; groups: NewGroup[]; rules: Rule[];
  /** New values of filters, with how many models get them. */
  values: { group: string; groupName: string; name: string; models: number }[];
  /** Filters for models already on the site. */
  links: { productId: string; product: string; group: string; groupName: string; value: string }[];
  /** New goods the filter of their category will miss: no rule knows these words. */
  missing: { group: string; groupName: string; field: string; value: string; models: string[]; rows: number }[];
  /** New names of coverings, colours, glass, edges and sides, created with the goods. */
  names: { field: string; value: string; covering?: string; rows: number }[];
};

/** The shop stopped selling these; a catalog must not bring them back. */
const BANNED = /кроноспан|kronospan/i;
/** A rise or a fall to be confirmed separately. */
const BIG = { up: 0.3, down: 0.15 };

const GENERIC = new Set(['ламінат', 'лінолеум', 'ковролін', 'килимове', 'покриття', 'вініл', 'вінілова', 'підлога', 'колекція', 'серія', 'двері', 'міжкімнатні', 'вхідні', 'полотно', 'laminate', 'collection'].map((word) => twins(word)));
const without = (words: string[], drop: Iterable<string>) => { const set = new Set(drop), rest = words.filter((word) => !set.has(word)); return rest.length ? rest : words; };
const numbers = (text: string | undefined) => (text ?? '').match(/\d+(?:[.,]\d+)?/g)?.map((value) => Number(value.replace(',', '.'))) ?? [];
const wordsOf = new Map<string, string[]>();
const productWords = (name: string, brand: string) => {
  const key = `${brand}\n${name}`;
  let words = wordsOf.get(key);
  if (!words) { if (wordsOf.size > 50_000) wordsOf.clear(); words = without(tokens(name), [...brandWords(brand), ...GENERIC]); wordsOf.set(key, words); }
  return words;
};

const describe = (row: Row) => [row.brand, row.product, row.color, row.glass, row.width && row.height ? `${row.width}×${row.height}` : row.width, row.roll && `рулон ${row.roll} м`].filter(Boolean).join(' · ');
export const siteName = (row: SiteRow) => [row.product, row.color, row.glass, row.edge, row.side, row.width && row.height ? `${row.width}×${row.height}` : row.width, row.roll && `рулон ${row.roll} м`, row.sku].filter(Boolean).join(' · ');

/** What tells two variations of one colour apart: compared only when the catalog gives it and the site has it. */
const DETAILS: [keyof Row & keyof SiteRow, (a: string, b: string) => boolean][] = [
  ['type', (a, b) => same(tokens(a), tokens(b))], ['glass', (a, b) => same(tokens(a), tokens(b))], ['edge', (a, b) => same(tokens(a), tokens(b))], ['side', (a, b) => same(tokens(a), tokens(b))],
  ['width', (a, b) => Number(a) === Number(b)], ['height', (a, b) => Number(a) === Number(b)],
  ['roll', (a, b) => numbers(a).some((value) => numbers(b).includes(value))],
  ['board', (a, b) => numbers(a).slice(0, 3).join() === numbers(b).slice(0, 3).join()],
];

const NAMED = { color: 'колір', type: 'покриття', glass: 'скло', edge: 'кромка', side: 'відкривання' } as const;
export const brandKey = (brand: string, site: SiteRow[]) => id((site.find((row) => same(tokens(row.brand), tokens(brand))) ?? site.find((row) => sameBrand(row.brand, brand)))?.brand ?? brand);
const range = (rows: SiteRow[]) => { const all = rows.map((row) => Number(row.price)), [low, high] = [Math.min(...all), Math.max(...all)]; return low === high ? `${low}` : `${low}–${high}`; };

/** `onlyNew`: prices of this catalog are already written, an old catalog must not bring them back over later edits. */
export function planCatalog(allRows: Row[], site: SiteRow[], decisions: Decisions = { products: {}, rows: {} }, memories: Record<string, Memory> = {}, onlyNew = false, siteAccessories: SiteAccessory[] = [], structure?: SiteStructure): Plan {
  const rows = allRows.filter((row) => !row.accessory);
  const byKey = new Map(site.map((row) => [row.key, row]));
  const plan: Plan = { changes: [], same: 0, skipped: 0, fresh: [], waiting: [], big: 0, askDetails: [], skippedBy: [], askProducts: [], askRows: [], errors: [], untouched: { count: 0, names: [], goods: [] }, digest: '',
    hide: [], show: [], unanswered: [], hidden: [], kept: 0, repeated: 0, remembered: [], warnings: [],
    accessories: { changes: [], same: 0, kept: 0, ask: [], missing: [], errors: [], untouched: 0, unanswered: [] },
    structure: { categories: [], groups: [], rules: [], values: [], links: [], missing: [], names: [] } };
  const proposal = decisions.structure ?? emptyProposal(), newNames = new Map<string, StructurePlan['names'][number]>(), nearNames = new Map<string, string[]>();
  let colors: string[] | undefined;
  const allColors = () => (colors ??= [...new Set(Object.values(structure?.names.color ?? {}).flat())]);
  const placeOf = (text?: string) => CATEGORIES[text ?? '']?.slug ?? [...structure?.categories ?? [], ...proposal.categories].find((item) => item.parent && (item.slug === text?.trim() || same(tokens(item.name), tokens(text))))?.slug;
  const asked = new Map<string, Plan['askProducts'][number]>(), wanted = new Map<string, { to: string; n: number }>(), freshKeys = new Map<string, { to: string; n: number }>(), conflicts = new Set<string>(), used = new Map<string, number>(), wide = new Map<string, Set<string>>(), newBrands = new Set<string>(), brands = new Set<string>();
  const brandCache = new Map<string, SiteRow[]>(), familyCache = new Map<string, SiteRow[]>(), nearCache = new Map<string, string[]>();
  // "City Line" is not "City Line Express": a brand of exactly this name wins over a similar one.
  const ofBrand = (brand: string) => {
    if (!brandCache.has(brand)) { const exact = site.filter((row) => same(tokens(row.brand), tokens(brand))); brandCache.set(brand, exact.length ? exact : site.filter((row) => sameBrand(row.brand, brand))); }
    return brandCache.get(brand)!;
  };

  for (const row of rows) {
    const fail = (text: string) => plan.errors.push({ n: row.n, text: `${describe(row) || 'порожній рядок'}: ${text}` });
    const wait = () => plan.unanswered.push({ n: row.n, name: describe(row) });
    const ask = (reason: string, options: SiteRow[]) => wait() && plan.askRows.push({ n: row.n, name: describe(row), price: row.price ?? '', reason,
      similar: options.slice(0, 6).map((item) => ({ key: item.key, name: siteName(item), price: item.price })) });
    const decided = decisions.rows[row.n];
    if (decided === 'skip') { plan.skipped += 1; continue; }
    if (BANNED.test(`${row.brand} ${row.product}`)) { fail('Kronospan більше не продається'); continue; }
    const to = price(row.price);
    if (!to) { fail(row.price ? `«${row.price}» не схоже на ціну` : 'немає ціни'); continue; }
    if (!row.brand || !row.product) { fail('немає бренду або назви'); continue; }
    const known = ofBrand(row.brand);
    known.forEach((item) => brands.add(item.brand));
    if (!known.length) newBrands.add(row.brand);
    const recall = (answer?: Known) => { if (answer) used.set(answer.text, (used.get(answer.text) ?? 0) + 1); return answer?.answer; };
    const memory = memories[id(known[0]?.brand ?? row.brand)];
    const rule = decided ? undefined : memory?.skip.find((item) => { const words = tokens(item.product), own = tokens(row.product); return words.length > 0 && words.every((word) => own.includes(word)); });
    if (rule) {
      const seen = plan.skippedBy.find((item) => item.product === rule.product);
      if (seen) seen.rows += 1; else plan.skippedBy.push({ ...rule, rows: 1 });
      plan.skipped += 1;
      continue;
    }

    const setPrice = (hits: SiteRow[]) => {
      for (const hit of hits) {
        const earlier = wanted.get(hit.key);
        // Two prices for one thing: which is right is not ours to guess, so neither is written.
        if (earlier && earlier.to !== to) { fail(`для «${siteName(hit)}» у каталозі дві ціни: ${earlier.to} і ${to}, не записується жодна`); conflicts.add(hit.key); } else wanted.set(hit.key, { to, n: row.n });
      }
      for (const [field, name] of Object.entries(DIFFERS) as [keyof typeof DIFFERS, string][]) {
        if (!row[field] && new Set(hits.map((hit) => hit[field])).size > 1) wide.set(name, (wide.get(name) ?? new Set()).add(hits[0].product));
      }
    };
    if (Array.isArray(decided)) { setPrice(decided.map((key) => byKey.get(key)).filter((item): item is SiteRow => !!item)); continue; }

    // 1. The product.
    const words = productWords(row.product, row.brand), alias = decisions.products[row.product] ?? recall(memory?.products[id(row.product)]);
    const familyKey = `${row.brand}\n${row.product}`;
    if (!familyCache.has(familyKey)) familyCache.set(familyKey, known.filter((item) => (alias && alias !== 'new' ? item.product === alias : same(productWords(item.product, item.brand), words))));
    const family = familyCache.get(familyKey)!;
    const sku = id(row.sku), bySku = sku ? known.filter((item) => id(item.sku) === sku || id(item.code) === sku) : [];
    if (!family.length && alias !== 'new' && decided !== 'new') {
      // Models of the brand, compared once per catalog product, not once per row.
      if (!nearCache.has(familyKey)) nearCache.set(familyKey, [...new Map(known.map((item) => [item.product, item.brand])).entries()].filter(([product, brand]) => similar(productWords(product, brand), words)).map(([product]) => product));
      const near = [...new Set([...bySku.map((item) => item.product), ...nearCache.get(familyKey)!])];
      if (near.length) {
        const question = asked.get(row.product) ?? { product: row.product, brand: row.brand, rows: 0, similar: near.slice(0, 6) };
        question.rows += 1; asked.set(row.product, question); wait();
        continue;
      }
    }

    // 2. The colour and what tells its variations apart, in the words of the site.
    const named: Row = { ...row };
    let open = false;
    // Floors of a category made in the chat are of the covering named after it.
    const place = CATEGORIES[row.category ?? ''] ? undefined : placeOf(row.category);
    if (!named.type && place?.startsWith('pidloha')) named.type = [...structure?.categories ?? [], ...proposal.categories].find((item) => item.slug === place)?.name;
    // An earlier answer «this is the site's Графіт» holds before anything is compared: the written variant is found again.
    const nameKey = (field: string, value: string, covering: string) => [id(known[0]?.brand ?? row.brand), '*', field, id(value), field === 'color' ? id(covering) : ''].join('|');
    for (const field of ['type', 'color', 'glass', 'edge', 'side'] as const) {
      const value = named[field], answer = value && (decisions.details?.[nameKey(field, value, CATEGORIES[row.category ?? '']?.type ?? named.type ?? '')]?.answer ?? memory?.details[nameKey(field, value, CATEGORIES[row.category ?? '']?.type ?? named.type ?? '')]?.answer);
      if (answer && answer !== 'new') named[field] = answer;
    }
    const settle = (field: keyof typeof NAMED, options: SiteRow[]) => {
      const value = row[field]!, { product } = family[0], key = [known[0].brand, product, field, value].map(id).join('|');
      const answer = decisions.details?.[key]?.answer ?? recall(memory?.details[key]);
      if (answer) { if (answer !== 'new') named[field] = answer; return; }
      open = true;
      const values = [...new Set(options.map((item) => item[field]))].sort((a, b) => Number(similar(tokens(b), tokens(value))) - Number(similar(tokens(a), tokens(value))));
      const question = createHash('sha256').update([id(row.brand), field, id(value), ...values.map(id).sort()].join('|')).digest('hex').slice(0, 8);
      let entry = plan.askDetails.find((item) => item.id === question);
      if (!entry) plan.askDetails.push(entry = { id: question, field: NAMED[field], value, products: [], rows: 0, price: to, keys: {}, options: values.slice(0, 12).map((one) => ({ value: one, price: range(options.filter((item) => item[field] === one)) })) });
      entry.rows += 1; entry.keys[product] = key;
      if (!entry.products.includes(product)) entry.products.push(product);
    };
    const narrow = (items: SiteRow[]) => DETAILS.reduce((left, [field, equal]) => (named[field] && left.some((item) => item[field]) ? left.filter((item) => !item[field] || equal(named[field]!, item[field])) : left), items);
    const colorOf = (color: string, code: string, product: string) => without(tokens(color), [...tokens(code), ...tokens(product)]);
    const ofColor = () => { const color = colorOf(named.color ?? '', row.sku ?? '', row.product!); return family.filter((item) => same(colorOf(item.color, item.sku, item.product), color)); };
    const inFamily = bySku.filter((item) => family.includes(item));
    let colored = inFamily.length ? inFamily : row.color ? ofColor() : family;
    if (decided !== 'new' && family.length) {
      if (!colored.length) {
        const color = colorOf(row.color!, row.sku ?? '', row.product), near = family.filter((item) => similar(colorOf(item.color, item.sku, item.product), color));
        if (near.length) { settle('color', near); colored = ofColor(); }
      }
      for (const field of ['type', 'glass', 'edge', 'side'] as const) {
        const own = family.filter((item) => item[field]);
        if (!row[field] || !own.length || colored.some((item) => !item[field])) continue;
        const exact = own.find((item) => same(tokens(item[field]), tokens(row[field])));
        if (exact) named[field] = exact[field]; else settle(field, own);
      }
      if (open) { wait(); continue; }
    }
    const hits = narrow(colored);
    if (hits.length && decided !== 'new') {
      if (new Set(hits.map((item) => Number(item.price))).size > 1) { ask('на сайті це кілька варіантів із різними цінами', hits); continue; }
      setPrice(hits);
      continue;
    }

    // 3. New.
    if (!row.color) { fail('немає кольору, а такого товару на сайті немає'); continue; }
    const [first] = family;
    const categorySlug = first?.category ?? placeOf(row.category);
    if (!categorySlug) { fail(`новий товар без категорії (${Object.keys(CATEGORIES).join(', ')} або категорія сайту)`); continue; }
    const floorType = CATEGORIES[row.category ?? '']?.slug === categorySlug ? CATEGORIES[row.category!].type : undefined;
    // 4. Names the site already has: the same spelled as there, a similar one is a question, the rest is new.
    if (structure) {
      const found: StructurePlan['names'] = [];
      for (const field of ['type', 'color', 'glass', 'edge', 'side'] as const) {
        const value = field === 'type' && floorType ? undefined : named[field];
        if (!value) continue;
        const covering = floorType ?? named.type ?? '', options = field === 'color' ? structure.names.color[id(covering)] ?? [] : structure.names[field];
        const exact = options.find((option) => same(tokens(option), tokens(value)));
        if (exact) { named[field] = exact; continue; }
        const key = nameKey(field, value, covering), product = first?.product ?? row.product;
        const answer = decisions.details?.[key]?.answer ?? recall(memory?.details[key]);
        if (answer && answer !== 'new') { named[field] = answer; continue; }
        const look = `${field}|${id(value)}|${id(covering)}`;
        // A colour new to its covering is compared with the colours of all the others too: «Графит» here, «Графіт» there.
        if (!nearNames.has(look)) { const own = options.filter((option) => alike(tokens(option), tokens(value))); nearNames.set(look, own.length || field !== 'color' ? own : allColors().filter((option) => spelledAlike(tokens(option), tokens(value)) && !same(tokens(option), tokens(value)))); }
        const close = answer ? [] : nearNames.get(look)!;
        if (!close.length) { found.push({ field: NAMED[field], value, ...(field === 'color' && covering ? { covering } : {}), rows: 1 }); continue; }
        open = true;
        const question = createHash('sha256').update(['*', id(row.brand), field, id(value), id(covering)].join('|')).digest('hex').slice(0, 8);
        let entry = plan.askDetails.find((item) => item.id === question);
        if (!entry) plan.askDetails.push(entry = { id: question, field: `${NAMED[field]} (нова назва)`, value, products: [], rows: 0, price: to, keys: {}, options: close.slice(0, 12).map((option) => ({ value: option, price: '' })) });
        entry.rows += 1; entry.keys[product] = key;
        if (!entry.products.includes(product)) entry.products.push(product);
      }
      if (open) { wait(); continue; }
      for (const item of found) { const key = [item.field, id(item.value), id(item.covering)].join('|'), seen = newNames.get(key); if (seen) seen.rows += 1; else newNames.set(key, item); }
    }
    const freshKey = [row.brand, row.product, named.color, ...DETAILS.map(([field]) => named[field])].map(id).join('|');
    const twin = freshKeys.get(freshKey);
    if (twin) {
      if (twin.to === to) { plan.repeated += 1; continue; }
      fail(`у каталозі двічі з різними цінами: ${twin.to} і ${to}, не записується`); conflicts.add(`row-${twin.n}`);
      continue;
    }
    freshKeys.set(freshKey, { to, n: row.n });
    // The brand as the site has it: no second «EGGER» next to «Egger».
    const brand = known[0]?.brand ?? row.brand, spelled = same(tokens(brand), tokens(row.brand)) ? brand : row.brand;
    (row.photo ? plan.fresh : plan.waiting).push({ ...named, brand, price: to, productId: first?.productId, productName: first?.product ?? newProductName({ ...row, brand: spelled }), categorySlug });
  }

  const keep = new Set(decisions.keep), goods = (row: SiteRow): Goods => ({ key: row.key, productId: row.productId, product: row.product, brand: row.brand, name: siteName(row), price: row.price });
  for (const [key, { to, n }] of wanted) {
    const hit = byKey.get(key)!;
    if (conflicts.has(key)) continue;
    if (keep.has(key)) { plan.kept += 1; continue; }
    if (!hit.active) plan.hidden.push(goods(hit));
    if (Number(hit.price) === Number(to)) plan.same += 1;
    else plan.changes.push({ key, productId: hit.productId, name: siteName(hit), from: hit.price, to, n });
  }
  plan.fresh = plan.fresh.filter((row) => !conflicts.has(`row-${row.n}`));
  plan.waiting = plan.waiting.filter((row) => !conflicts.has(`row-${row.n}`));
  plan.accessories = planAccessories(onlyNew ? [] : allRows.filter((row) => row.accessory), siteAccessories, (key, brand) => {
    const own = decisions.accessories?.[key], earlier = own ? undefined : memories[id(brand)]?.accessories?.[key];
    if (earlier) used.set(earlier.text, (used.get(earlier.text) ?? 0) + 1);
    return own ?? earlier;
  }, (n) => decisions.rows[n] === 'skip', keep);
  plan.askProducts = [...asked.values()];
  plan.remembered = [...used].map(([text, count]) => ({ text, rows: count }));
  const listed = (keys: string[] | undefined, active: boolean) => (keys ?? []).map((key) => byKey.get(key)).filter((row): row is SiteRow => !!row && row.active === active).map(goods);
  plan.hide = listed(decisions.hide, true);
  plan.show = listed(decisions.show, false);
  if (onlyNew) Object.assign(plan, { changes: [], askProducts: [], askRows: [], askDetails: [], unanswered: [], errors: [], hide: [], show: [], hidden: [] });
  plan.big = [...plan.changes, ...plan.accessories.changes].filter(isBig).length;
  const leaving = new Set(plan.hide.map((row) => row.key));
  const untouched = site.filter((row) => brands.has(row.brand) && row.active && !wanted.has(row.key) && !leaving.has(row.key));
  plan.untouched = { count: untouched.length, names: [...new Set(untouched.map((row) => row.product))].slice(0, 15), goods: untouched.map(goods) };
  plan.structure = planStructure(plan, site, proposal, structure, [...newNames.values()], onlyNew);
  plan.warnings = warnings(plan, site, { wanted, wide, newBrands, onlyNew });
  plan.digest = createHash('sha256').update(JSON.stringify([plan.changes.map(({ key, from, to }) => [key, from, to]).sort(), plan.fresh, plan.accessories.changes.map(({ key, from, to }) => [key, from, to]).sort(), plan.hide.map((row) => row.key).sort(), plan.show.map((row) => row.key).sort(), plan.structure])).digest('hex').slice(0, 16);
  return plan;
}

/** Filters the new goods get, filters the person gave to goods of the site, and what no rule covers. */
const CHECKED: Record<string, [string, Exclude<keyof Row, 'n'>][]> = {
  dveri: [['kolir', 'color'], ['sklo', 'glass'], ['kromka', 'edge'], ['pokryttia', 'type'], ['konstruktsiia', 'construction']],
  pidloha: [['klas', 'class'], ['tovshchyna', 'thickness']],
};
function planStructure(plan: Plan, site: SiteRow[], proposal: Proposal, structure: SiteStructure | undefined, names: StructurePlan['names'], written: boolean): StructurePlan {
  // Once written, categories and filters are on the site; the goods that wait for a photo still follow the rules.
  const result: StructurePlan = written ? { categories: [], groups: [], rules: [], values: [], links: [], missing: [], names } : { categories: proposal.categories, groups: proposal.groups, rules: proposal.rules, values: [], links: [], missing: [], names };
  if (!structure) return result;
  const categories = [...structure.categories, ...proposal.categories];
  const ancestors = (slug: string) => { const all: string[] = []; for (let item = categories.find((one) => one.slug === slug); item; item = categories.find((one) => one.slug === item!.parent)) all.push(item.slug); return all.length ? all : [slug]; };
  const groups = new Map(structure.groups.map((group) => [group.slug, { name: group.name, values: group.values.map((value) => value.name), categories: [...group.categories] }]));
  for (const group of proposal.groups) {
    const known = groups.get(group.slug);
    if (known) known.categories.push(...group.categories); else groups.set(group.slug, { name: group.name, values: [], categories: [...group.categories] });
  }
  const values = new Map<string, StructurePlan['values'][number] & { seen: Set<string> }>(), missing = new Map<string, StructurePlan['missing'][number]>();
  const use = (slug: string, name: string, model: string) => {
    const group = groups.get(slug);
    if (!group || group.values.some((value) => same(tokens(value), tokens(name)))) return;
    const key = `${slug}|${id(name)}`, entry = values.get(key) ?? { group: slug, groupName: group.name, name, models: 0, seen: new Set<string>() };
    if (!entry.seen.has(model)) { entry.seen.add(model); entry.models += 1; }
    values.set(key, entry);
  };
  const rules = [...structure.rules, ...proposal.rules];
  for (const row of [...plan.fresh, ...plan.waiting]) {
    const slug = row.categorySlug ?? '', places = ancestors(slug), got = filterValues(row, slug, rules);
    for (const [group, name] of got) use(group, name, row.productName);
    for (const [group, field] of CHECKED[places.at(-1) ?? ''] ?? []) {
      const own = groups.get(group), value = row[field];
      if (!own || !value || !yes(value) || !own.categories.some((one) => places.includes(one)) || got.some(([name]) => name === group)) continue;
      const key = `${group}|${id(value)}`, entry: StructurePlan['missing'][number] = missing.get(key) ?? { group, groupName: own.name, field, value, models: [], rows: 0 };
      entry.rows += 1;
      if (!entry.models.includes(row.productName)) entry.models.push(row.productName);
      missing.set(key, entry);
    }
  }
  for (const link of written ? [] : proposal.links) {
    for (const productId of new Set(site.filter((row) => row.product === link.product).map((row) => row.productId))) {
      result.links.push({ productId, product: link.product, group: link.group, groupName: groups.get(link.group)?.name ?? link.group, value: link.value });
      use(link.group, link.value, link.product);
    }
  }
  result.values = [...values.values()].map(({ seen, ...value }) => value);
  result.missing = [...missing.values()];
  return result;
}

/** Details one row may leave out while the site has several of them. */
const DIFFERS = { width: 'ширина', height: 'висота', edge: 'кромка', glass: 'скло', side: 'відкривання', roll: 'ширина рулону' } as const;
const some = (names: Iterable<string>, limit = 6) => { const all = [...new Set(names)]; return `${all.slice(0, limit).join(', ')}${all.length > limit ? ` та ще ${all.length - limit}` : ''}`; };

/** Mistakes no single row shows: a wrong column, an old or partial price list, a price per pack instead of m². */
function warnings(plan: Plan, site: SiteRow[], { wanted, wide, newBrands, onlyNew }: { wanted: Map<string, { to: string }>; wide: Map<string, Set<string>>; newBrands: Set<string>; onlyNew: boolean }): string[] {
  const found: string[] = [], fresh = [...plan.fresh, ...plan.waiting];
  if (!onlyNew) {
    for (const [title, changes, equal] of [['', plan.changes, plan.same], ['Комплектація: ', plan.accessories.changes, plan.accessories.same]] as const) {
    const shifts = [...changes.filter((row) => Number(row.from) > 0).map((row) => Number(row.to) / Number(row.from) - 1), ...Array(equal).fill(0)].sort((a, b) => a - b);
    const middle = shifts[Math.floor(shifts.length / 2)] ?? 0, signed = `${middle > 0 ? '+' : ''}${Math.round(middle * 100)}%`;
    if (shifts.length >= 10 && Math.abs(middle) >= 0.03) {
      if (shifts.filter((shift) => Math.abs(shift - middle) <= 0.01).length / shifts.length >= 0.8) found.push(`${title}Майже всі ціни відрізняються на той самий відсоток (${signed}). Так буває, коли взято дилерську колонку замість роздрібної або не додано націнку.`);
      else if (Math.abs(middle) >= 0.08 && shifts.filter((shift) => Math.sign(shift) === Math.sign(middle)).length / shifts.length >= 0.8) found.push(`${title}Майже всі ціни змінюються в один бік, зазвичай на ${signed}. Перевірте, чи це та колонка й чи прайс новий.`);
    }
    }
    const priced = new Set(site.filter((row) => wanted.has(row.key)).map((row) => row.productId)), left = plan.untouched.goods.filter((row) => priced.has(row.productId));
    if (left.length) found.push(`У моделях із каталогу ${left.length} варіантів лишаться зі старою ціною, бо їх у ньому немає: ${some(left.map((row) => row.product))}. Їх могли зняти з виробництва.`);
    for (const [name, products] of wide) found.push(`Одна ціна стане для всіх варіантів, де різниться ${name}: ${some(products)}. Перевірте, чи немає в прайсі доплати за це.`);
    const doors = new Set(site.filter((row) => row.category.startsWith('dveri')).map((row) => row.key));
    if (plan.accessories.untouched) found.push(`Комплектації цього бренду, якої немає в каталозі або яка чекає на відповідь: ${plan.accessories.untouched}. Вона лишиться за старою ціною.`);
    else if (!plan.accessories.changes.length && !plan.accessories.same && plan.changes.some((row) => doors.has(row.key))) found.push('Ціни на коробки, лиштву й добори в каталозі не передано: вони лишаться старими. Перевірте, чи є вони в прайсі.');
    if (plan.hidden.length) found.push(`Є в каталозі, але приховані на сайті (${plan.hidden.length}): ${some(plan.hidden.map((row) => row.product))}. Самі вони не з'являться.`);
    if (newBrands.size) found.push(`Бренду ще немає на сайті: ${some(newBrands)}. Перевірте написання, інакше з'явиться другий такий самий.`);
    const cents = plan.changes.filter((row) => !Number.isInteger(Number(row.to))).length;
    if (cents) found.push(`Цін із копійками: ${cents}. На сайті ціни в цілих гривнях.`);
  }
  // The lowest and the highest price of the model, or of the category for a new model.
  const now = new Map(plan.changes.map((row) => [row.key, Number(row.to)])), byProduct = new Map<string, [number, number]>(), byCategory = new Map<string, [number, number]>();
  for (const row of site) {
    const value = now.get(row.key) ?? Number(row.price);
    if (row.active && value > 0) for (const [map, key] of [[byProduct, row.productId], [byCategory, row.category]] as const) { const range = map.get(key); if (range) { range[0] = Math.min(range[0], value); range[1] = Math.max(range[1], value); } else map.set(key, [value, value]); }
  }
  const odd = fresh.filter((row) => {
    const range = byProduct.get(row.productId ?? '') ?? byCategory.get(row.categorySlug ?? CATEGORIES[row.category ?? '']?.slug ?? '');
    return !!range && (Number(row.price) < range[0] * 0.6 || Number(row.price) > range[1] * 1.6);
  });
  if (odd.length) found.push(`Нові товари з ціною, не схожою на сусідні (${odd.length}): ${some(odd.map((row) => `${row.productName} ${row.color} — ${row.price}`), 4)}. Перевірте одиницю: м², пачка, полотно чи комплект.`);
  if (plan.structure.categories.length) found.push(`Нові категорії (${some(plan.structure.categories.map((item) => item.name))}) не з'являться в меню шапки самі: його налаштовують в адмінці.`);
  if (plan.structure.missing.length) found.push(`Нові товари без значення у фільтрі: ${some(plan.structure.missing.map((item) => `«${item.groupName}» для «${item.value}»`), 4)}. Їх не знайдуть цим фільтром, доки не скажете, куди їх віднести.`);
  const photos = new Map<string, Set<string>>();
  for (const row of plan.fresh) photos.set(row.photo!, (photos.get(row.photo!) ?? new Set()).add(`${row.productName} ${row.color}`));
  const shared = [...photos.values()].filter((names) => names.size > 1);
  if (shared.length) found.push(`Одне фото на різні товари чи кольори: ${some(shared.flatMap((names) => [...names]))}.`);
  const closed = new Set(site.filter((row) => row.productActive === false).map((row) => row.productId)), back = fresh.filter((row) => closed.has(row.productId ?? ''));
  if (back.length) found.push(`Нові варіанти належать до прихованих моделей: ${some(back.map((row) => row.productName))}. Модель знову з'явиться на сайті, але лише з новими варіантами.`);
  return found;
}

export type Wish = { brand?: string; product?: string; color?: string; glass?: string };
/** Goods of the site by the words of a person; an exact name wins over a longer one ("Classic" is not "Classic Aqua"). */
export function findGoods(site: SiteRow[], wish: Wish): SiteRow[] {
  const part = (rows: SiteRow[], field: 'product' | 'color' | 'glass', text?: string) => {
    const words = tokens(text);
    if (!words.length) return rows;
    const own = (row: SiteRow) => (field === 'product' ? productWords(row.product, row.brand) : tokens(row[field])), wanted = field === 'product' && wish.brand ? productWords(text!, wish.brand) : words;
    const exact = rows.filter((row) => same(own(row), wanted));
    return exact.length ? exact : rows.filter((row) => words.every((word) => tokens(row[field]).includes(word)));
  };
  const branded = wish.brand ? site.filter((row) => same(tokens(row.brand), tokens(wish.brand))) : site;
  return part(part(part(branded.length ? branded : site.filter((row) => sameBrand(row.brand, wish.brand!)), 'product', wish.product), 'color', wish.color), 'glass', wish.glass);
}

export type Choice = { what?: 'prices' | 'new' | 'hide' | 'accessories' | 'all'; product?: string; color?: string; row?: number };
/** The person takes some goods of a plan and refuses others: «skip» these, «only» these, «include» back. Changes `decisions`, returns how many goods it touched. */
export function choose(plan: Plan, rows: Row[], site: SiteRow[], decisions: Decisions, choices: Choice[], answer: 'skip' | 'only' | 'include', accessories: SiteAccessory[] = []): number {
  const fits = (choice: Choice, name: string, n?: number) => (choice.row !== undefined ? choice.row === n : tokens(`${choice.product ?? ''} ${choice.color ?? ''}`).every((word) => tokens(name).includes(word)));
  const of = (kind: Choice['what']) => choices.filter((choice) => !choice.what || choice.what === 'all' || choice.what === kind);
  const keep = new Set(decisions.keep), hide = new Set(decisions.hide), show = new Set(decisions.show);
  let touched = 0;
  const each = <T,>(kind: Choice['what'], list: T[], name: (item: T) => string, n: (item: T) => number | undefined, refuse: (item: T) => void) => {
    const mine = of(kind);
    if (!mine.length) return;
    const chosen = list.filter((item) => mine.some((choice) => fits(choice, name(item), n(item))));
    touched += chosen.length;
    // «only» with a name nobody has must not refuse everything.
    for (const item of answer === 'skip' ? chosen : chosen.length ? list.filter((one) => !chosen.includes(one)) : []) refuse(item);
  };
  if (answer === 'include') {
    const names = new Map(site.map((row) => [row.key, `${row.brand} ${siteName(row)}`]));
    const extra = new Map(accessories.map((row) => [row.key, `${row.brand} ${row.kind} ${row.name}`]));
    for (const key of [...keep]) if (extra.has(key) && of('accessories').some((choice) => fits(choice, extra.get(key)!))) { keep.delete(key); touched += 1; }
    for (const key of [...keep]) if (names.has(key) && of('prices').some((choice) => fits(choice, names.get(key) ?? ''))) { keep.delete(key); touched += 1; }
    for (const row of rows) if (decisions.rows[row.n] === 'skip' && of(row.accessory ? 'accessories' : 'new').some((choice) => fits(choice, `${row.accessory ?? ''} ${describe(row)}`, row.n))) { delete decisions.rows[row.n]; touched += 1; }
  } else {
    each('prices', plan.changes, (item) => item.name, (item) => item.n, (item) => keep.add(item.key));
    each('accessories', plan.accessories.changes, (item) => item.name, (item) => item.n, (item) => keep.add(item.key));
    if (answer === 'skip') each('accessories', plan.accessories.unanswered, (item) => item.name, (item) => item.n, (item) => { decisions.rows[item.n] = 'skip'; });
    each('new', [...plan.fresh, ...plan.waiting], (item) => `${item.productName} ${describe(item)}`, (item) => item.n, (item) => { decisions.rows[item.n] = 'skip'; });
    if (answer === 'skip') for (const kind of ['prices', 'new'] as const) each(kind, plan.unanswered.filter((item) => decisions.rows[item.n] !== 'skip'), (item) => item.name, (item) => item.n, (item) => { decisions.rows[item.n] = 'skip'; });
    each('hide', [...plan.hide, ...plan.show], (item) => item.name, () => undefined, (item) => { hide.delete(item.key); show.delete(item.key); });
  }
  Object.assign(decisions, { keep: [...keep], hide: [...hide], show: [...show] });
  return touched;
}

export const isBig = ({ from, to }: { from: string; to: string }) => !(Number(from) > 0) || Number(to) / Number(from) - 1 > BIG.up || 1 - Number(to) / Number(from) > BIG.down;

/** "Ковролін AW Sunset", "Egger Classic": floors are named with the type and the brand, doors by the model alone. */
function newProductName(row: Row) {
  const category = CATEGORIES[row.category ?? ''];
  if (!category?.type) return row.product!.trim();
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
