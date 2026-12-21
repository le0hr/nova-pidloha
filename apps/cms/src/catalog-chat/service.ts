import { createHash, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { isIPv4 } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { syncPrice } from '../price';
import { lines, type SiteAccessory } from './accessories';
import { CATEGORIES, brandKey, choose, findGoods, planCatalog, readRows, type Choice, type Decisions, type Wish, type Memory, type NewRow, type Plan, type Row, type SiteRow, type StructurePlan } from './match';
import { id as plain, same, tokens } from './text';
import { filterSlug, filterValues, yes, type Rule } from './filters';
import { emptyProposal, propose, type Input, type SiteStructure } from './structure';

/**
 * Catalogs sent by Claude's chat (mcp.ts) and shown in the admin (src/admin/pages/CatalogChat.tsx). A catalog is a draft
 * until a person agrees; then prices of existing variations change and new goods are created. Goods can be
 * hidden and shown again, nothing is ever deleted.
 */
const PRODUCT = 'api::product.product';
const VARIATION = 'api::product-variation.product-variation';
const ACCESSORY = 'api::architrave-type.architrave-type';
const CATEGORY = 'api::category.category', GROUP = 'api::filter-group.filter-group', VALUE = 'api::filter-code.filter-code';
const PUBLISHED = { publishedAt: { $notNull: true } };
export const ROLES = ['strapi-super-admin', 'nova-manager'];
const MAX_ROWS = 5000;
const KEEP = 50;
const SMALL_PHOTO = 600;

export type Draft = {
  id: string; title: string; by: string; at: string; rows: Row[]; defaults: Record<string, string>; decisions: Decisions;
  status: 'draft' | 'running' | 'done' | 'failed' | 'undone'; error?: string; progress?: string;
  /** Prices are written; from now on only goods that got a photo are added. */
  priced?: boolean;
  /** What was written: enough to undo it. */
  result?: { at: string; by: string; prices: { key: string; from: string; to: string }[]; products: string[]; variations: string[]; notes: string[];
    hidden?: string[]; shown?: string[]; accessories?: { key: string; from: string; to: string }[]; productsHidden?: string[]; productsShown?: string[]; filters?: { product: string; ids: string[] }[];
    /** Categories, filters and values it created, filters it gave to goods of the site. */
    structure?: Made };
  /** Hashes of the parts already received: a repeated call must not double the rows. */
  parts?: string[];
};
type Made = { categories: string[]; groups: string[]; extended: { group: string; categories: string[] }[]; values: string[]; links: { product: string; ids: string[] }[] };
const made = (): Made => ({ categories: [], groups: [], extended: [], values: [], links: [] });
type Head = Pick<Draft, 'id' | 'title' | 'by' | 'at' | 'status'> & { rows: number; brands?: string[] };

export const personName = (user: any) => [user.firstname, user.lastname].filter(Boolean).join(' ') || user.email;

export function catalogService(strapi: any) {
  const store = (key: string) => strapi.store({ type: 'api', name: 'catalog-chat', key });
  let running: Promise<void> | null = null;
  // Read, change, save: one at a time. The chat may call several tools at once, and the later save would drop the rows of the earlier.
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <A extends unknown[], T>(work: (...args: A) => Promise<T>) => (...args: A): Promise<T> => { const next = queue.then(() => work(...args)); queue = next.catch(() => undefined); return next; };

  const heads = async (): Promise<Head[]> => (await store('drafts').get()) ?? [];
  async function save(draft: Draft) {
    await store(`draft-${draft.id}`).set({ value: draft });
    const { id, title, by, at, status } = draft, head = { id, title, by, at, status, rows: draft.rows.length, brands: [...new Set(draft.rows.map((row) => plain(row.brand)))].filter(Boolean) };
    const all = [head, ...(await heads()).filter((item) => item.id !== id)].sort((a, b) => b.at.localeCompare(a.at));
    for (const old of all.slice(KEEP)) { await store(`draft-${old.id}`).delete(); await store(`photos-${old.id}`).delete(); }
    await store('drafts').set({ value: all.slice(0, KEEP) });
  }
  async function load(id: string): Promise<Draft> {
    const draft: Draft | null = /^[a-z0-9-]{8,40}$/.test(id ?? '') ? await store(`draft-${id}`).get() : null;
    if (!draft) throw new Error('Такого каталогу немає. Почніть новий.');
    // The CMS was restarted in the middle of writing.
    if (draft.status === 'running' && !running) Object.assign(draft, { status: 'failed', error: 'Запис перервався. Перевірте каталог ще раз: уже записане вдруге не додасться.' });
    return draft;
  }

  async function site(): Promise<SiteRow[]> {
    const name = { select: ['name'] };
    const rows = await strapi.db.query(VARIATION).findMany({
      where: { publishedAt: { $notNull: true } }, orderBy: { id: 'asc' }, select: ['documentId', 'price', 'active', 'width', 'height', 'sku', 'supplier_code', 'rollWidths', 'boardSize'],
      populate: { decor: name, decor_color: name, decor_glass: name, edge: name, opening_side: name, image: { select: ['id'] }, products: { select: ['documentId', 'name', 'active'], populate: { brand: name, category: { select: ['slug'] } } } },
    });
    const text = (value: unknown) => String(value ?? '');
    return rows.filter((row: any) => row.products?.[0]).map((row: any): SiteRow => {
      const [product] = row.products;
      return { key: row.documentId, productId: product.documentId, product: product.name, brand: text(product.brand?.name), category: text(product.category?.slug), active: row.active !== false && product.active !== false, productActive: product.active !== false, hasPhoto: !!row.image,
        price: text(row.price), type: text(row.decor?.name), color: text(row.decor_color?.name), glass: text(row.decor_glass?.name), edge: text(row.edge?.name), side: text(row.opening_side?.name),
        width: text(row.width), height: text(row.height), sku: text(row.sku), code: text(row.supplier_code), roll: text(row.rollWidths), board: text(row.boardSize) };
    });
  }
  /** Accessories have no brand of their own: it comes from the doors they belong to. Joined in the database, there are about 130 thousand links. */
  async function accessories(): Promise<SiteAccessory[]> {
    const table = (uid: string) => strapi.db.metadata.get(uid), item = table(ACCESSORY), addons = table(VARIATION).attributes.addons.joinTable, products = table(VARIATION).attributes.products.joinTable, brand = table(PRODUCT).attributes.brand.joinTable;
    const rows = await strapi.db.connection(`${item.tableName} as a`).distinct({ key: 'a.document_id', name: 'a.name', kind: 'a.group', price: 'a.additional_cost', brand: 'b.name' })
      .join(`${addons.name} as l`, `l.${addons.inverseJoinColumn.name}`, 'a.id').join(`${products.name} as v`, `v.${products.joinColumn.name}`, `l.${addons.joinColumn.name}`)
      .join(`${brand.name} as pb`, `pb.${brand.joinColumn.name}`, `v.${products.inverseJoinColumn.name}`).join(`${table('api::brand.brand').tableName} as b`, 'b.id', `pb.${brand.inverseJoinColumn.name}`)
      .whereNotNull('a.published_at').whereNotNull('b.published_at').orderBy('a.document_id');
    return rows.map((row: any) => ({ key: row.key, name: row.name ?? '', kind: row.kind ?? '', price: String(Number(row.price ?? 0)), brand: row.brand ?? '' }));
  }
  const accessoriesFor = async (draft: Draft) => (draft.rows.some((row) => row.accessory) ? accessories() : []);
  const accessoryLines = async (brand: string, kind?: string) => lines(await accessories(), brand, kind);
  const memories = async (): Promise<Record<string, Memory>> => (await store('suppliers').get()) ?? {};
  const rules = async (): Promise<Rule[]> => (await store('filter-rules').get()) ?? [];
  /** Categories, filters with their values and the names goods are made of, as the site has them now. */
  async function structureOf(goods?: SiteRow[]): Promise<SiteStructure> {
    const link = strapi.db.metadata.get(PRODUCT).attributes.filter_values.joinTable, column = link.inverseJoinColumn.name;
    const counts = new Map<number, number>((await strapi.db.connection(link.name).select({ value: column }).count({ goods: '*' }).groupBy(column)).map((row: any) => [Number(row.value), Number(row.goods)]));
    const names = async (uid: string) => [...new Set<string>((await strapi.db.query(uid).findMany({ where: PUBLISHED, select: ['name'] })).map((row: any) => row.name).filter(Boolean))];
    const color: Record<string, string[]> = {};
    for (const row of await strapi.db.query('api::decor-color.decor-color').findMany({ where: PUBLISHED, select: ['name'], populate: { decor: { select: ['name'] } } })) if (row.name) (color[plain(row.decor?.name)] ??= []).push(row.name);
    return {
      categories: (await strapi.db.query(CATEGORY).findMany({ where: PUBLISHED, select: ['name', 'slug'], populate: { parent: { select: ['slug'] } } })).map((row: any) => ({ name: row.name, slug: row.slug, parent: row.parent?.slug ?? '' })),
      groups: (await strapi.db.query(GROUP).findMany({ where: PUBLISHED, select: ['name', 'slug', 'type'], populate: { categories: { select: ['slug'] }, filter_values: { select: ['id', 'name'] } } }))
        .map((row: any) => ({ name: row.name, slug: row.slug, type: row.type, categories: row.categories.map((item: any) => item.slug), values: row.filter_values.map((value: any) => ({ name: value.name, goods: counts.get(value.id) ?? 0 })) })),
      names: { type: await names('api::decor.decor'), glass: await names('api::decor-glass.decor-glass'), edge: await names('api::edge.edge'), side: await names('api::opening-side.opening-side'), color },
      rules: await rules(),
      products: [...new Set((goods ?? await site()).map((row) => row.product))],
    };
  }
  const plan = async (draft: Draft): Promise<Plan> => {
    const goods = await site(), written = draft.priced || draft.status === 'done', result = planCatalog(draft.rows, goods, draft.decisions, await memories(), written, await accessoriesFor(draft), await structureOf(goods));
    const brands = new Set(draft.rows.map((row) => plain(row.brand)));
    const later = written ? undefined : (await heads()).find((head) => head.id !== draft.id && head.status === 'done' && head.brands?.some((brand) => brands.has(brand)));
    if (later) result.warnings.push(`Цей бренд уже оновлювали каталогом «${later.title}» (${later.at.slice(0, 10)}). Переконайтеся, що новий прайс свіжіший.`);
    return result;
  };

  /** What is remembered about suppliers, as a list a person can read and cut. */
  const entries = (memory: Memory) => [
    ...(memory.price ? [{ id: 'price', text: `Ціна: ${memory.price}` }] : []),
    ...memory.skip.map((item) => ({ id: hash('skip', item.product), text: `Пропускати ${item.product}: ${item.reason}` })),
    ...(['products', 'details', 'accessories'] as const).flatMap((kind) => Object.entries(memory[kind] ?? {}).map(([key, { text }]) => ({ id: hash(kind, key), text }))),
  ];
  const suppliers = async () => Object.values(await memories()).map((memory) => ({ brand: memory.brand, entries: entries(memory) })).filter((item) => item.entries.length);
  async function recall(brand: string) {
    const memory = (await memories())[brandKey(brand, await site())];
    return { brand: memory?.brand ?? brand, entries: memory ? entries(memory) : [] };
  }
  async function remember(brand: string, input: { price?: string; skip?: { product: string; reason: string }[]; forget?: string[] }) {
    if (!plain(brand)) throw new Error('Не вказано бренд');
    const all = await memories(), key = brandKey(brand, await site());
    const memory: Memory = all[key] ?? { brand: brand.trim().slice(0, 100), skip: [], products: {}, details: {} };
    if (input.price?.trim()) memory.price = input.price.trim().slice(0, 300);
    for (const { product, reason } of input.skip ?? []) {
      if (!plain(product)) throw new Error('Не вказано, що пропускати');
      memory.skip = [...memory.skip.filter((item) => plain(item.product) !== plain(product)), { product: product.trim().slice(0, 100), reason: (reason ?? '').trim().slice(0, 200) }];
    }
    const drop = new Set(input.forget);
    if (drop.has('price')) delete memory.price;
    memory.skip = memory.skip.filter((item) => !drop.has(hash('skip', item.product)));
    for (const kind of ['products', 'details', 'accessories'] as const) (memory as Record<string, any>)[kind] = Object.fromEntries(Object.entries(memory[kind] ?? {}).filter(([name]) => !drop.has(hash(kind, name))));
    await store('suppliers').set({ value: { ...all, [key]: memory } });
    return { brand: memory.brand, entries: entries(memory) };
  }
  /** Answers of a written catalog serve the next ones; an undone catalog takes its answers back. */
  async function learn(draft: Draft, keep: boolean) {
    const all = await memories(), goods = await site();
    const put = (key: string, brand: string, kind: 'products' | 'details', name: string, answer: string, text: string) => {
      const memory = all[key] ??= { brand, skip: [], products: {}, details: {} };
      if (keep) memory[kind][name] = { answer, text }; else if (memory[kind][name]?.answer === answer) delete memory[kind][name];
    };
    for (const [product, answer] of Object.entries(draft.decisions.products)) {
      const brand = draft.rows.find((row) => row.product === product)?.brand;
      if (brand) put(brandKey(brand, goods), brand, 'products', plain(product), answer, answer === 'new' ? `«${product}» — окремий товар` : `«${product}» — це «${answer}»`);
    }
    for (const [name, { answer, text }] of Object.entries(draft.decisions.details ?? {})) {
      const key = name.split('|')[0];
      put(key, draft.rows.find((row) => row.brand && brandKey(row.brand, goods) === key)?.brand ?? key, 'details', name, answer, text);
    }
    for (const [name, answer] of Object.entries(draft.decisions.accessories ?? {})) {
      const key = name.split('|')[0], memory = all[key] ??= { brand: draft.rows.find((row) => row.brand && brandKey(row.brand, goods) === key)?.brand ?? key, skip: [], products: {}, details: {} };
      memory.accessories ??= {};
      // «One price for all colours» was said about this price list only.
      if (keep) memory.accessories[name] = { lines: answer.lines, text: answer.text }; else if (memory.accessories[name]?.text === answer.text) delete memory.accessories[name];
    }
    await store('suppliers').set({ value: all });
    // Which filter a colour or a glass belongs to holds for every brand.
    const own = draft.decisions.structure?.rules ?? [], key = (rule: Rule) => [rule.group, rule.field, plain(rule.value)].join('|');
    if (own.length) {
      const known = await rules(), mine = new Set(own.map(key));
      await store('filter-rules').set({ value: keep ? [...known.filter((rule) => !mine.has(key(rule))), ...own] : known.filter((rule) => !own.some((one) => key(one) === key(rule) && one.to === rule.to)) });
    }
  }
  const learnInTurn = inTurn(learn);

  /** Photos of goods that wait in a catalog: a link from the chat or a file uploaded in the admin. */
  async function addPhotos(id: string, photos: { rows: number[]; photo: string }[]) {
    if (running) throw new Error('Зараз записується каталог, зачекайте');
    const draft = await load(id);
    if (!['draft', 'done', 'failed'].includes(draft.status)) throw new Error('До цього каталогу фото вже не додати');
    const rows = new Map(draft.rows.map((row) => [row.n, row]));
    for (const { rows: numbers, photo: source } of photos) {
      const file = source.match(MEDIA)?.[1], none = source === 'none';
      if (none ? false : file ? !(await strapi.db.query('plugin::upload.file').findOne({ where: { id: Number(file) } }))?.mime?.startsWith('image/') : !/^https:\/\//i.test(source)) throw new Error('Потрібне посилання https на фото');
      for (const n of numbers) { const row = rows.get(n); if (!row) throw new Error(`Немає рядка ${n}`); if (none) delete row.photo; else row.photo = source.slice(0, 500); }
    }
    await save(draft);
    return draft;
  }

  async function add(by: string, input: { draft?: string; title?: string; defaults?: Record<string, string>; csv: string }) {
    const draft: Draft = input.draft ? await load(input.draft)
      : { id: randomUUID(), title: input.title?.trim().slice(0, 100) || 'Каталог', by, at: new Date().toISOString(), rows: [], defaults: {}, decisions: { products: {}, rows: {} }, status: 'draft' };
    if (draft.status !== 'draft') throw new Error('Цей каталог уже записано. Почніть новий, без draft.');
    draft.defaults = { ...draft.defaults, ...input.defaults };
    const part = hash(input.csv, JSON.stringify(input.defaults ?? {}));
    if (draft.parts?.includes(part)) return { draft, added: 0 };
    const rows = readRows(input.csv, draft.defaults, draft.rows.length + 1);
    if (!rows.length) throw new Error('Немає жодного рядка');
    for (const row of rows) if (!/^https:\/\//i.test(row.photo ?? '')) delete row.photo;
    if (draft.rows.length + rows.length > MAX_ROWS) throw new Error(`Забагато рядків: до ${MAX_ROWS} за раз. Розділіть каталог.`);
    draft.rows.push(...rows);
    draft.parts = [...draft.parts ?? [], part];
    await save(draft);
    return { draft, added: rows.length };
  }
  async function decide(id: string, products: { product: string; site: string }[], rows: { row: number; answer: string[] | 'new' | 'skip' }[], details: { question: string; answer: string; products?: string[] }[] = [], positions: { question: string; lines?: string[]; all_colors?: boolean }[] = []) {
    const draft = await load(id);
    if (draft.status !== 'draft') throw new Error('Цей каталог уже записано');
    const names = new Set((await site()).map((row) => row.product));
    for (const { product, site: name } of products) {
      if (name !== 'new' && !names.has(name)) throw new Error(`На сайті немає товару «${name}»: назва має бути точна, як у списку схожих`);
      draft.decisions.products[product] = name;
    }
    for (const { row, answer } of rows) draft.decisions.rows[row] = answer;
    const open = positions.length ? (await plan({ ...draft })).accessories.ask : [];
    for (const { question, lines: chosen, all_colors: all } of positions) {
      const found = open.find((item) => item.id === question);
      if (!found) throw new Error(`Немає питання ${question}: перевірте каталог ще раз`);
      const known = found.options.map((option) => option.line), wrong = chosen?.find((line) => !known.includes(line));
      if (wrong) throw new Error(`Позиції ${wrong} немає серед варіантів`);
      if (found.reason === 'line' && !chosen) throw new Error(`Питання ${question}: вкажіть позиції (lines) або порожній список, якщо жодна не підходить`);
      const ids = chosen ?? known;
      (draft.decisions.accessories ??= {})[found.key] = { lines: ids, ...(all ? { all: true } : {}), text: `${found.kind} «${found.name}» — ${ids.length ? found.options.filter((option) => ids.includes(option.line)).map((option) => `«${option.label}»`).join(' і ') : 'такої на сайті немає'}` };
    }
    const questions = details.length ? (await plan({ ...draft })).askDetails : [];
    for (const { question, answer, products: only } of details) {
      const found = questions.find((item) => item.id === question);
      if (!found) throw new Error(`Немає питання ${question}: перевірте каталог ще раз`);
      if (answer !== 'new' && !found.options.some((option) => option.value === answer)) throw new Error(`Відповідь «${answer}» має бути точно як у списку варіантів або «new»`);
      const wrong = only?.find((name) => !found.keys[name]);
      if (wrong) throw new Error(`Питання ${question} не про «${wrong}»`);
      for (const name of only?.length ? only : found.products) {
        (draft.decisions.details ??= {})[found.keys[name]] = { answer, text: `${name}, ${found.field}: «${found.value}» — ${answer === 'new' ? 'окремий варіант' : `це «${answer}»`}` };
      }
    }
    await save(draft);
    return draft;
  }

  const editable = async (id: string) => { const draft = await load(id); if (draft.status !== 'draft') throw new Error('Цей каталог уже записано. Почніть новий.'); return draft; };
  /** Takes some goods of the plan, refuses others. */
  async function pick(id: string, choices: Choice[], answer: 'skip' | 'only' | 'include') {
    const draft = await load(id);
    // After the prices are written the new goods still wait, and those can be refused too.
    if (!['draft', 'done'].includes(draft.status)) throw new Error('У цьому каталозі вже нічого не змінити');
    if (!choices.length || choices.some((choice) => choice.row === undefined && !tokens(`${choice.product ?? ''} ${choice.color ?? ''}`).length && !choice.what)) throw new Error('Вкажіть товар або вид змін');
    const touched = choose(await plan(draft), draft.rows, await site(), draft.decisions, choices, answer, await accessoriesFor(draft));
    if (!touched) throw new Error('Таких товарів у цьому каталозі немає, нічого не змінено');
    await save(draft);
    return { draft, touched };
  }
  /** Marks goods of the site to be hidden or shown again; the site changes only when the draft is written. */
  async function mark(by: string, input: { draft?: string; title?: string; action: 'hide' | 'show'; goods: Wish[] }) {
    const draft: Draft = input.draft ? await editable(input.draft)
      : { id: randomUUID(), title: input.title?.trim().slice(0, 100) || (input.action === 'hide' ? 'Приховати товари' : 'Показати товари'), by, at: new Date().toISOString(), rows: [], defaults: {}, decisions: { products: {}, rows: {} }, status: 'draft' };
    const goods = await site(), other = input.action === 'hide' ? 'show' : 'hide', chosen = new Set(draft.decisions[input.action]), missing: string[] = [], noPhoto: string[] = [];
    let marked = 0;
    for (const wish of input.goods) {
      const name = [wish.brand, wish.product, wish.color, wish.glass].filter(Boolean).join(' ');
      if (!tokens(wish.product).length && !(tokens(wish.brand).length && tokens(wish.color).length)) throw new Error('Вкажіть модель або бренд разом із кольором: увесь бренд одним словом не ховається');
      const found = findGoods(goods, wish), brands = [...new Set(found.map((row) => row.brand))];
      if (brands.length > 1) throw new Error(`«${name}» є в кількох брендів: ${brands.join(', ')}. Уточніть бренд.`);
      const ready = found.filter((row) => (input.action === 'hide' ? row.active : !row.active && row.hasPhoto));
      if (input.action === 'show') noPhoto.push(...found.filter((row) => !row.active && !row.hasPhoto).map((row) => `${row.product} ${row.color}`));
      if (!ready.length) missing.push(found.length ? `${name}: ${input.action === 'hide' ? 'уже приховано' : 'уже на сайті або без фото'}` : `${name}: немає на сайті`);
      ready.forEach((row) => chosen.add(row.key)); marked += ready.length;
    }
    draft.decisions[input.action] = [...chosen];
    draft.decisions[other] = (draft.decisions[other] ?? []).filter((key) => !chosen.has(key));
    if (marked) await save(draft);
    return { draft, marked, missing, noPhoto: [...new Set(noPhoto)] };
  }

  /** New categories and filters: checked against the site and kept in the draft until it is written. */
  async function shape(by: string, input: Input & { draft?: string; title?: string }) {
    const draft: Draft = input.draft ? await editable(input.draft)
      : { id: randomUUID(), title: input.title?.trim().slice(0, 100) || 'Нові фільтри й категорії', by, at: new Date().toISOString(), rows: [], defaults: {}, decisions: { products: {}, rows: {} }, status: 'draft' };
    const current = draft.rows.length ? await plan(draft) : undefined, catalog = [...new Set([...draft.rows.map((row) => row.product ?? ''), ...[...current?.fresh ?? [], ...current?.waiting ?? []].map((row) => row.productName)].filter(Boolean))];
    const proposal = draft.decisions.structure ?? emptyProposal(), before = JSON.stringify(proposal);
    const verdicts = propose(proposal, input, await structureOf(), catalog);
    draft.decisions.structure = proposal;
    if (before !== JSON.stringify(proposal) || !input.draft) await save(draft);
    return { draft, verdicts };
  }

  /** Starts writing; resolves when done or after `wait` ms, whichever is first. */
  async function start(id: string, digest: string, checked: { big?: boolean; hide?: boolean }, by: string): Promise<{ draft: Draft; work: Promise<void> }> {
    if (running) throw new Error('Зараз уже записується інший каталог, зачекайте хвилину');
    const draft = await load(id);
    if (!['draft', 'failed', 'done'].includes(draft.status)) throw new Error('Цей каталог уже записано');
    let release = () => {};
    running = new Promise((resolve) => { release = resolve; });
    try {
      const current = await plan(draft);
      if (current.digest !== digest) throw new Error('Сайт або каталог змінився після перевірки. Перевірте ще раз і покажіть користувачу.');
      const { structure } = current, shaped = structure.categories.length + structure.groups.length + structure.rules.length + structure.links.length;
      if (!current.changes.length && !current.fresh.length && !current.hide.length && !current.show.length && !current.accessories.changes.length && !shaped) throw new Error('Немає що записувати');
      if (current.hide.length && !checked.hide) throw new Error(`Буде приховано варіантів: ${current.hide.length}. Покажіть їх користувачу й підтвердьте окремо.`);
      if (current.big && !checked.big) throw new Error(`Різких змін ціни (зростання понад 30%, зниження понад 15%): ${current.big}. Покажіть їх користувачу й підтвердьте окремо.`);
      const at = new Date().toISOString(), earlier = draft.result;
      draft.priced ||= draft.status === 'done';
      draft.status = 'running'; delete draft.error;
      draft.result = { ...earlier, at, by, prices: [...earlier?.prices ?? []], products: [...earlier?.products ?? []], variations: [...earlier?.variations ?? []], notes: [] };
      await save(draft);
      const work = write(draft, current).then(() => learnInTurn(draft, true)).then(() => { draft.status = 'done'; }, (error) => {
        strapi.log.error(`Catalog ${draft.id}: ${error.stack ?? error.message}`);
        draft.status = 'failed'; draft.error = `Запис зупинився: ${error.message}. Уже записане лишилося; перевірте каталог ще раз і продовжіть.`;
      }).then(() => { delete draft.progress; return save(draft); }).finally(() => { running = null; release(); });
      return { draft, work };
    } catch (error) {
      if (draft.status !== 'running') { running = null; release(); }
      throw error;
    }
  }

  const startInTurn = inTurn(start);
  async function apply(id: string, digest: string, checked: { big?: boolean; hide?: boolean }, by: string, wait = 45_000): Promise<Draft> {
    const { draft, work } = await startInTurn(id, digest, checked, by);
    await Promise.race([work, new Promise((resolve) => setTimeout(resolve, wait).unref())]);
    return draft;
  }

  const setActive = async (uid: string, ids: string[], active: boolean) => { for (let i = 0; i < ids.length; i += 200) await strapi.db.query(uid).updateMany({ where: { documentId: { $in: ids.slice(i, i + 200) } }, data: { active } }); };
  const variationsOf = (product: string) => strapi.db.query(VARIATION).findMany({ where: { publishedAt: { $notNull: true }, products: { documentId: product } }, select: ['documentId', 'active'] });
  const productsOf = async (keys: string[]) => {
    const products = new Set<string>();
    for (let i = 0; i < keys.length; i += 200) {
      for (const row of await strapi.db.query(VARIATION).findMany({ where: { documentId: { $in: keys.slice(i, i + 200) } }, select: ['id'], populate: { products: { select: ['documentId'] } } })) for (const product of row.products) products.add(product.documentId);
    }
    return [...products];
  };
  const productActive = async (documentId: string) => (await strapi.db.query(PRODUCT).findOne({ where: { documentId, publishedAt: { $notNull: true } }, select: ['active'] }))?.active !== false;
  // What is about to change is saved first: a write cut in the middle can still be undone.
  const note = async (draft: Draft, field: 'hidden' | 'shown' | 'productsHidden' | 'productsShown', ids: string[]) => { draft.result![field] = [...new Set([...draft.result![field] ?? [], ...ids])]; await save(draft); };

  /** Turns a hidden product on for `keys` only: its other variations were not seen by buyers and stay so. */
  async function reveal(draft: Draft, product: string, keys: string[]) {
    if (await productActive(product)) return;
    const own = new Set([...keys, ...draft.result!.variations]), others = (await variationsOf(product)).filter((row: any) => row.active !== false && !own.has(row.documentId)).map((row: any) => row.documentId);
    if (others.length) { await note(draft, 'hidden', others); await setActive(VARIATION, others, false); }
    if (!draft.result!.products.includes(product)) await note(draft, 'productsShown', [product]);
    await setActive(PRODUCT, [product], true);
  }
  async function show(draft: Draft, keys: string[]) {
    for (const product of await productsOf(keys)) await reveal(draft, product, keys);
    await note(draft, 'shown', keys);
    await setActive(VARIATION, keys, true);
    for (const product of await productsOf(keys)) await syncPrice(strapi, product);
  }
  /** A product without a single visible variation leaves the catalog too, not to stay there as an empty card. */
  async function hide(draft: Draft, keys: string[]) {
    await note(draft, 'hidden', keys);
    await setActive(VARIATION, keys, false);
    const products = await productsOf(keys), empty: string[] = [];
    for (const product of products) if (!(await variationsOf(product)).some((row: any) => row.active !== false) && await productActive(product)) empty.push(product);
    if (empty.length) { await note(draft, 'productsHidden', empty); await setActive(PRODUCT, empty, false); }
    for (const product of products) await syncPrice(strapi, product);
    await dropFilters(draft, keys);
  }
  /** A door model must not be found by a colour or a glass whose last variation is hidden. */
  async function dropFilters(draft: Draft, keys: string[]) {
    const gone = new Set(keys), goods = await site(), models = new Map<string, SiteRow[]>(), known = await rules();
    for (const row of goods) if (row.category.startsWith('dveri')) models.set(row.productId, [...models.get(row.productId) ?? [], row]);
    const names = (rows: SiteRow[]) => new Set(rows.flatMap((row) => filterValues({ n: 0, productName: row.product, color: row.color, glass: row.glass, edge: row.edge, type: row.type }, row.category, known)).map(([group, name]) => `${group}|${name.toLowerCase()}`));
    for (const [documentId, rows] of models) {
      const hidden = rows.filter((row) => gone.has(row.key)), left = rows.filter((row) => row.active);
      if (!hidden.length || !left.length) continue;
      const stay = names(left), drop = new Set([...names(hidden)].filter((name) => !stay.has(name)));
      if (!drop.size) continue;
      const product = await strapi.db.query(PRODUCT).findOne({ where: { documentId, publishedAt: { $notNull: true } }, populate: { filter_values: { populate: { filter_group: true } } } });
      const ids = product.filter_values.filter((value: any) => drop.has(`${value.filter_group?.slug}|${value.name.toLowerCase()}`)).map((value: any) => value.documentId);
      if (!ids.length) continue;
      draft.result!.filters = [...draft.result!.filters ?? [], { product: documentId, ids }];
      await save(draft);
      await strapi.documents(PRODUCT).update({ documentId, status: 'published', data: { filter_values: { disconnect: ids } } });
    }
  }

  const setAccessories = (rows: { key: string; to: string }[]) => strapi.db.transaction(async () => { for (const { key, to } of rows) await strapi.db.query(ACCESSORY).updateMany({ where: { documentId: key }, data: { additionalCost: Number(to) } }); });

  async function setPrices(rows: { key: string; to: string }[]) {
    await strapi.db.transaction(async () => {
      const products = new Set<string>();
      // Draft and published version together: plain writes, so the draft does not become "modified".
      for (const { key, to } of rows) await strapi.db.query(VARIATION).updateMany({ where: { documentId: key }, data: { price: to } });
      for (let i = 0; i < rows.length; i += 200) {
        const found = await strapi.db.query(VARIATION).findMany({ where: { documentId: { $in: rows.slice(i, i + 200).map((row) => row.key) } }, select: ['id'], populate: { products: { select: ['documentId'] } } });
        for (const row of found) for (const product of row.products) products.add(product.documentId);
      }
      for (const documentId of products) await syncPrice(strapi, documentId);
    });
  }

  async function write(draft: Draft, current: Plan) {
    const result = draft.result!;
    await writeStructure(draft, current.structure);
    if (current.changes.length) {
      result.prices.push(...current.changes.map(({ key, from, to }) => ({ key, from, to })));
      await save(draft);
      await setPrices(current.changes);
    }
    if (current.accessories.changes.length) {
      result.accessories = [...result.accessories ?? [], ...current.accessories.changes.map(({ key, from, to }) => ({ key, from, to }))];
      await save(draft);
      await setAccessories(current.accessories.changes);
    }
    if (current.show.length) await show(draft, current.show.map((row) => row.key));
    if (current.hide.length) await hide(draft, current.hide.map((row) => row.key));
    draft.priced = true;
    await save(draft);
    const find = dictionary(strapi), images = new Map<string, Promise<Picture>>(), groups = new Map<string, NewRow[]>();
    for (const row of current.fresh) { const key = row.productId ?? `${row.brand}|${row.productName}`; groups.set(key, [...(groups.get(key) ?? []), row]); }
    let count = 0;
    for (const all of groups.values()) {
      const [first] = all, ready = new Map<NewRow, Picture>();
      for (const row of all) {
        // One photo for several edges or sizes is downloaded once.
        if (!images.has(row.photo!)) images.set(row.photo!, photo(strapi, row.photo!, `${first.productName} ${row.color}`));
        try { ready.set(row, await images.get(row.photo!)!); } catch (error) { result.notes.push(`«${row.productName} ${row.color}» не додано, фото: ${(error as Error).message}`); }
      }
      const rows = [...ready.keys()];
      if (!rows.length) continue;
      let productId = first.productId, categorySlug = first.categorySlug ?? CATEGORIES[first.category ?? '']?.slug ?? '';
      if (productId) {
        const product = await strapi.db.query(PRODUCT).findOne({ where: { documentId: productId, publishedAt: { $notNull: true } }, populate: { category: true } });
        categorySlug = product?.category?.slug ?? categorySlug;
      } else {
        const category = await strapi.db.query('api::category.category').findOne({ where: { slug: categorySlug, publishedAt: { $notNull: true } } });
        if (!category) throw new Error(`немає категорії ${categorySlug}`);
        const external_id = `chat-${hash(first.brand, first.productName)}`;
        // Left without variations by a write that stopped: the same product goes on, a second one is not made.
        const product = await strapi.db.query(PRODUCT).findOne({ where: { external_id, publishedAt: { $notNull: true } }, select: ['documentId'] })
          ?? await strapi.documents(PRODUCT).create({ status: 'published', data: { name: first.productName, category: category.documentId, brand: await find('api::brand.brand', first.brand!), external_id, active: false } });
        productId = product.documentId as string;
        result.products.push(productId);
      }
      for (const { width, height } of new Set(ready.values())) if (width && height && Math.max(width, height) < SMALL_PHOTO) result.notes.push(`Фото «${first.productName}» мале (${width}×${height}), на сайті буде нечітким`);
      const made: string[] = [];
      for (const row of rows) {
        draft.progress = `нових: ${count += 1} з ${current.fresh.length}`;
        const type = CATEGORIES[row.category ?? '']?.slug === categorySlug ? CATEGORIES[row.category!].type ?? row.type : row.type;
        const decor = type ? await find('api::decor.decor', type) : undefined;
        const number = (value?: string) => { const found = Number(value?.replace(',', '.').match(/\d+(\.\d+)?/)?.[0]); return found > 0 ? found : undefined; };
        const floor = categorySlug.startsWith('pidloha');
        const spec = (name: string, value?: string, unit?: string) => (value && yes(value) ? [{ name, value, ...(unit ? { unit } : {}) }] : []);
        const variation = await strapi.documents(VARIATION).create({ status: 'published', data: {
          products: [productId], price: row.price, active: true, image: ready.get(row)!.id, external_id: `chatv-${hash(productId, row.color, type, row.glass, row.edge, row.side, row.width, row.height, row.roll, row.board, row.sku)}`,
          decor, decor_color: await find('api::decor-color.decor-color', row.color!, decor), sku: row.sku,
          ...(floor ? { packArea: number(row.pack), boardSize: row.board, rollWidths: row.roll?.match(/\d+(?:[.,]\d+)?/g)?.map((value) => Number(value.replace(',', '.'))).join(', '), rollLength: number(row.roll_length),
            characteristics: [...spec('Клас зносостійкості', row.class), ...spec('Товщина', row.thickness?.replace(/\s*мм$/i, ''), 'мм'), ...spec('Фаска', row.bevel), ...spec('Вологостійкий', yes(row.water) ? 'так' : '')] }
            : { decor_glass: row.glass && await find('api::decor-glass.decor-glass', row.glass), edge: row.edge && await find('api::edge.edge', row.edge), opening_side: row.side && await find('api::opening-side.opening-side', row.side),
              width: number(row.width), height: number(row.height) }),
        } });
        result.variations.push(variation.documentId); made.push(variation.documentId);
        if (count % 20 === 0) await save(draft);
      }
      await addFilters(draft, productId, rows, categorySlug, [...await rules(), ...draft.decisions.structure?.rules ?? []]);
      await save(draft);
      await reveal(draft, productId, made);
      await syncPrice(strapi, productId);
      await save(draft);
    }
  }

  const one = (uid: string, where: object, populate?: object) => strapi.db.query(uid).findOne({ where: { ...where, ...PUBLISHED }, ...(populate ? { populate } : { select: ['documentId'] }) });
  /** A value of a filter by its name, letter case and spelling aside; a new one is made and remembered for undo. */
  async function filterValue(draft: Draft, groupSlug: string, name: string): Promise<string | undefined> {
    const group = await one(GROUP, { slug: groupSlug }, { filter_values: true });
    if (!group) return undefined;
    const slug = filterSlug(groupSlug, name), found = group.filter_values.find((value: any) => same(tokens(value.name), tokens(name))) ?? await one(VALUE, { slug });
    if (found) return found.documentId;
    const created = await strapi.documents(VALUE).create({ status: 'published', data: { name: name.trim(), slug, filter_group: group.documentId } });
    (draft.result!.structure ??= made()).values.push(created.documentId);
    await save(draft);
    return created.documentId;
  }
  /** Filters of the new rows are added to the product's own. */
  async function addFilters(draft: Draft, documentId: string, rows: NewRow[], categorySlug: string, known: Rule[]) {
    const ids: string[] = [];
    for (const [group, name] of new Map(rows.flatMap((row) => filterValues(row, categorySlug, known)).map(([group, name]) => [`${group}|${plain(name)}`, [group, name]])).values()) {
      const value = await filterValue(draft, group, name);
      if (value) ids.push(value);
    }
    if (ids.length) await strapi.documents(PRODUCT).update({ documentId, status: 'published', data: { filter_values: { connect: ids } } });
  }
  /** New categories and filters come first: the new goods go into them. */
  async function writeStructure(draft: Draft, planned: StructurePlan) {
    const result = draft.result!.structure ??= made();
    for (const item of planned.categories) {
      if (await one(CATEGORY, { slug: item.slug })) continue;
      const parent = await one(CATEGORY, { slug: item.parent });
      result.categories.push((await strapi.documents(CATEGORY).create({ status: 'published', data: { name: item.name, slug: item.slug, isSub: true, ...(parent ? { parent: parent.documentId } : {}) } })).documentId);
      await save(draft);
    }
    for (const group of planned.groups) {
      const categories = (await strapi.db.query(CATEGORY).findMany({ where: { slug: { $in: group.categories }, ...PUBLISHED }, select: ['documentId'] })).map((row: any) => row.documentId);
      const found = await one(GROUP, { slug: group.slug }, { categories: { select: ['documentId'] } });
      if (!found) result.groups.push((await strapi.documents(GROUP).create({ status: 'published', data: { name: group.name, slug: group.slug, type: 'select', categories } })).documentId);
      else if (group.existing) {
        const extra = categories.filter((item: string) => !found.categories.some((own: any) => own.documentId === item));
        if (!extra.length) continue;
        result.extended.push({ group: found.documentId, categories: extra });
        await save(draft);
        await strapi.documents(GROUP).update({ documentId: found.documentId, status: 'published', data: { categories: { connect: extra } } });
      }
      await save(draft);
    }
    for (const link of planned.links) {
      const value = await filterValue(draft, link.group, link.value), product = await one(PRODUCT, { documentId: link.productId }, { filter_values: { select: ['documentId'] } });
      if (!value || !product || product.filter_values.some((own: any) => own.documentId === value)) continue;
      result.links.push({ product: link.productId, ids: [value] });
      await save(draft);
      await strapi.documents(PRODUCT).update({ documentId: link.productId, status: 'published', data: { filter_values: { connect: [value] } } });
    }
  }
  /** Removes what this catalog created, if nothing else uses it by now; returns names of what stays. */
  async function unmake(draft: Draft) {
    const result = draft.result!.structure, kept: string[] = [];
    if (!result) return kept;
    const own = new Set(draft.result!.products), values = new Set(result.values);
    for (const { product, ids } of result.links) await strapi.documents(PRODUCT).update({ documentId: product, status: 'published', data: { filter_values: { disconnect: ids } } });
    for (const { group, categories } of result.extended) await strapi.documents(GROUP).update({ documentId: group, status: 'published', data: { categories: { disconnect: categories } } });
    const drop = async (uid: string, documentId: string, relation: string, ours: (key: string) => boolean) => {
      const item = await one(uid, { documentId }, { [relation]: { select: ['documentId'] } });
      if (!item) return;
      if (item[relation].every((other: any) => ours(other.documentId))) await strapi.documents(uid).delete({ documentId }); else kept.push(item.name);
    };
    for (const value of result.values) await drop(VALUE, value, 'products', (key) => own.has(key));
    for (const group of result.groups) await drop(GROUP, group, 'filter_values', (key) => values.has(key));
    for (const category of result.categories) await drop(CATEGORY, category, 'products', (key) => own.has(key));
    return kept;
  }

  /** Prices return where nobody has changed them since; goods it created are hidden, not deleted; goods it hid are back. */
  async function undo(id: string) {
    if (running) throw new Error('Зараз записується каталог, зачекайте');
    const draft = await load(id);
    if (!draft.result || !['done', 'failed'].includes(draft.status)) throw new Error('Цей каталог не записували, скасовувати нічого');
    const now = new Map((await site()).map((row) => [row.key, row.price]));
    const back = draft.result.prices.filter((row) => Number(now.get(row.key)) === Number(row.to));
    await setPrices(back.map((row) => ({ key: row.key, to: row.from })));
    const parts = draft.result.accessories ?? [], current = parts.length ? new Map((await accessories()).map((row) => [row.key, row.price])) : new Map<string, string>();
    const partsBack = parts.filter((row) => Number(current.get(row.key)) === Number(row.to));
    await setAccessories(partsBack.map((row) => ({ key: row.key, to: row.from })));
    const { variations, products, hidden = [], shown = [], productsHidden = [], productsShown = [], filters = [] } = draft.result;
    await setActive(VARIATION, [...variations, ...shown], false);
    await setActive(PRODUCT, [...products, ...productsShown], false);
    await setActive(VARIATION, hidden, true);
    await setActive(PRODUCT, productsHidden, true);
    for (const { product, ids } of filters) await strapi.documents(PRODUCT).update({ documentId: product, status: 'published', data: { filter_values: { connect: ids } } });
    for (const product of await productsOf([...variations, ...shown, ...hidden])) await syncPrice(strapi, product);
    const left = await unmake(draft);
    if (left.length) draft.result.notes.push(`Лишилося, бо вже використовується: ${left.join(', ')}`);
    await learn(draft, false);
    draft.status = 'undone';
    await save(draft);
    return { prices: back.length + partsBack.length, kept: draft.result.prices.length - back.length + parts.length - partsBack.length, hidden: draft.result.variations.length + shown.length, returned: hidden.length, ...(left.length ? { left } : {}) };
  }

  return { heads, load, site, structureOf, accessories, accessoryLines, plan, suppliers, recall, apply, undo: inTurn(undo), add: inTurn(add), decide: inTurn(decide), pick: inTurn(pick), mark: inTurn(mark), shape: inTurn(shape), addPhotos: inTurn(addPhotos), remember: inTurn(remember) };
}
export type CatalogService = ReturnType<typeof catalogService>;

const hash = (...parts: (string | undefined)[]) => createHash('sha256').update(parts.map((part) => (part ?? '').trim().toLowerCase()).join('|')).digest('hex').slice(0, 20);

/** Finds a dictionary record by name (letter case aside) or creates it; colours belong to their type of covering. */
function dictionary(strapi: any) {
  const known = new Map<string, string>();
  return async (uid: string, name: string, decor?: string): Promise<string> => {
    const key = `${uid}|${decor ?? ''}|${name.trim().toLowerCase()}`;
    if (!known.has(key)) {
      const found = await strapi.db.query(uid).findOne({ where: { name: { $eqi: name.trim() }, publishedAt: { $notNull: true }, ...(decor ? { decor: { documentId: decor } } : {}) }, orderBy: { id: 'asc' } });
      known.set(key, (found ?? await strapi.documents(uid).create({ status: 'published', data: { name: name.trim(), ...(decor ? { decor } : {}) } })).documentId);
    }
    return known.get(key)!;
  };
}

/** A picture already in the media library. */
const MEDIA = /^media:(\d+)$/;
const PRIVATE = /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[3-5]\d)\./;
type Picture = { id: number; width?: number; height?: number };
/** A photo by its https link: public addresses only, no redirects to elsewhere, images up to 15 MB. */
async function photo(strapi: any, link: string, name: string): Promise<Picture> {
  const uploaded = link.match(MEDIA)?.[1];
  if (uploaded) return strapi.db.query('plugin::upload.file').findOne({ where: { id: Number(uploaded) }, select: ['id', 'width', 'height'] });
  const url = new URL(link);
  if (url.protocol !== 'https:' || (url.port && url.port !== '443')) throw new Error('потрібне посилання https');
  const addresses = await lookup(url.hostname, { all: true });
  if (addresses.some(({ address }) => !isIPv4(address) ? !/^[23]/.test(address) : PRIVATE.test(address))) throw new Error('адреса недоступна');
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
  const type = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[(response.headers.get('content-type') ?? '').split(';')[0]];
  if (!response.ok || !type) throw new Error('за посиланням немає фото');
  if (Number(response.headers.get('content-length') ?? 0) > 15 * 1024 * 1024) throw new Error('фото більше за 15 МБ');
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length > 15 * 1024 * 1024) throw new Error('фото більше за 15 МБ');
  const folder = await mkdtemp(path.join(tmpdir(), 'catalog-')), file = path.join(folder, `photo.${type}`);
  try {
    await writeFile(file, data);
    const [saved] = await strapi.plugin('upload').service('upload').upload({ data: { fileInfo: { name: `${name}.${type}`, alternativeText: name } },
      files: { filepath: file, originalFilename: `${name}.${type}`, mimetype: response.headers.get('content-type')!.split(';')[0], size: data.length } });
    return saved;
  } finally { await rm(folder, { recursive: true, force: true }); }
}
