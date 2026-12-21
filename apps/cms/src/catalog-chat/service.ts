import { createHash, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { isIPv4 } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { syncPrice } from '../price';
import { CATEGORIES, planCatalog, readRows, type Decisions, type NewRow, type Plan, type Row, type SiteRow } from './match';
import { filterSlug, filterValues, yes } from './filters';

/**
 * Catalogs sent by Claude's chat (mcp.ts) and shown in the admin (src/admin/pages/CatalogChat.tsx). A catalog is a draft
 * until a person agrees; then prices of existing variations change and new goods are created. Nothing is ever deleted.
 */
const PRODUCT = 'api::product.product';
const VARIATION = 'api::product-variation.product-variation';
export const ROLES = ['strapi-super-admin', 'nova-manager'];
const MAX_ROWS = 5000;
const KEEP = 20;

export type Draft = {
  id: string; title: string; by: string; at: string; rows: Row[]; defaults: Record<string, string>; decisions: Decisions;
  status: 'draft' | 'running' | 'done' | 'failed' | 'undone'; error?: string; progress?: string;
  /** What was written: enough to undo it. */
  result?: { at: string; by: string; prices: { key: string; from: string; to: string }[]; products: string[]; variations: string[]; notes: string[] };
};
type Head = Pick<Draft, 'id' | 'title' | 'by' | 'at' | 'status'> & { rows: number };

export const personName = (user: any) => [user.firstname, user.lastname].filter(Boolean).join(' ') || user.email;

export function catalogService(strapi: any) {
  const store = (key: string) => strapi.store({ type: 'api', name: 'catalog-chat', key });
  let running: Promise<void> | null = null;

  const heads = async (): Promise<Head[]> => (await store('drafts').get()) ?? [];
  async function save(draft: Draft) {
    await store(`draft-${draft.id}`).set({ value: draft });
    const { id, title, by, at, status } = draft, head = { id, title, by, at, status, rows: draft.rows.length };
    const all = [head, ...(await heads()).filter((item) => item.id !== id)].sort((a, b) => b.at.localeCompare(a.at));
    for (const old of all.slice(KEEP)) await store(`draft-${old.id}`).delete();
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
      populate: { decor: name, decor_color: name, decor_glass: name, edge: name, opening_side: name, products: { select: ['documentId', 'name', 'active'], populate: { brand: name, category: { select: ['slug'] } } } },
    });
    const text = (value: unknown) => String(value ?? '');
    return rows.filter((row: any) => row.products?.[0]).map((row: any): SiteRow => {
      const [product] = row.products;
      return { key: row.documentId, productId: product.documentId, product: product.name, brand: text(product.brand?.name), category: text(product.category?.slug), active: row.active !== false && product.active !== false,
        price: text(row.price), type: text(row.decor?.name), color: text(row.decor_color?.name), glass: text(row.decor_glass?.name), edge: text(row.edge?.name), side: text(row.opening_side?.name),
        width: text(row.width), height: text(row.height), sku: text(row.sku), code: text(row.supplier_code), roll: text(row.rollWidths), board: text(row.boardSize) };
    });
  }
  const plan = async (draft: Draft): Promise<Plan> => planCatalog(draft.rows, await site(), draft.decisions);

  async function add(by: string, input: { draft?: string; title?: string; defaults?: Record<string, string>; csv: string }) {
    const draft: Draft = input.draft ? await load(input.draft)
      : { id: randomUUID(), title: input.title?.trim().slice(0, 100) || 'Каталог', by, at: new Date().toISOString(), rows: [], defaults: {}, decisions: { products: {}, rows: {} }, status: 'draft' };
    if (draft.status !== 'draft') throw new Error('Цей каталог уже записано. Почніть новий, без draft.');
    draft.defaults = { ...draft.defaults, ...input.defaults };
    const rows = readRows(input.csv, draft.defaults, draft.rows.length + 1);
    if (!rows.length) throw new Error('Немає жодного рядка');
    if (draft.rows.length + rows.length > MAX_ROWS) throw new Error(`Забагато рядків: до ${MAX_ROWS} за раз. Розділіть каталог.`);
    draft.rows.push(...rows);
    await save(draft);
    return { draft, added: rows.length };
  }
  async function decide(id: string, products: { product: string; site: string }[], rows: { row: number; answer: string[] | 'new' | 'skip' }[]) {
    const draft = await load(id);
    if (draft.status !== 'draft') throw new Error('Цей каталог уже записано');
    const names = new Set((await site()).map((row) => row.product));
    for (const { product, site: name } of products) {
      if (name !== 'new' && !names.has(name)) throw new Error(`На сайті немає товару «${name}»: назва має бути точна, як у списку схожих`);
      draft.decisions.products[product] = name;
    }
    for (const { row, answer } of rows) draft.decisions.rows[row] = answer;
    await save(draft);
    return draft;
  }

  /** Starts writing; resolves when done or after `wait` ms, whichever is first. */
  async function apply(id: string, digest: string, bigChecked: boolean, by: string, wait = 45_000): Promise<Draft> {
    if (running) throw new Error('Зараз уже записується інший каталог, зачекайте хвилину');
    const draft = await load(id);
    if (!['draft', 'failed'].includes(draft.status)) throw new Error('Цей каталог уже записано');
    let release = () => {};
    running = new Promise((resolve) => { release = resolve; });
    try {
      const current = await plan(draft);
      if (current.digest !== digest) throw new Error('Сайт або каталог змінився після перевірки. Перевірте ще раз і покажіть користувачу.');
      if (!current.changes.length && !current.fresh.length) throw new Error('Немає що записувати');
      if (current.big && !bigChecked) throw new Error(`Цін, що змінюються більш ніж на 30%: ${current.big}. Покажіть їх користувачу й підтвердьте окремо.`);
      const at = new Date().toISOString(), earlier = draft.result;
      draft.status = 'running'; delete draft.error;
      draft.result = { at, by, prices: [...earlier?.prices ?? []], products: [...earlier?.products ?? []], variations: [...earlier?.variations ?? []], notes: [] };
      await save(draft);
      const work = write(draft, current).then(() => { draft.status = 'done'; }, (error) => {
        strapi.log.error(`Catalog ${draft.id}: ${error.stack ?? error.message}`);
        draft.status = 'failed'; draft.error = `Запис зупинився: ${error.message}. Уже записане лишилося; перевірте каталог ще раз і продовжіть.`;
      }).then(() => { delete draft.progress; return save(draft); }).finally(() => { running = null; release(); });
      await Promise.race([work, new Promise((resolve) => setTimeout(resolve, wait).unref())]);
      return draft;
    } catch (error) {
      if (draft.status !== 'running') { running = null; release(); }
      throw error;
    }
  }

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
    if (current.changes.length) {
      await setPrices(current.changes);
      result.prices.push(...current.changes.map(({ key, from, to }) => ({ key, from, to })));
      await save(draft);
    }
    const find = dictionary(strapi), groups = new Map<string, NewRow[]>();
    for (const row of current.fresh) { const key = row.productId ?? `${row.brand}|${row.productName}`; groups.set(key, [...(groups.get(key) ?? []), row]); }
    let count = 0;
    for (const rows of groups.values()) {
      const [first] = rows;
      let productId = first.productId, categorySlug = CATEGORIES[first.category ?? '']?.slug ?? '';
      if (productId) {
        const product = await strapi.db.query(PRODUCT).findOne({ where: { documentId: productId, publishedAt: { $notNull: true } }, populate: { category: true } });
        categorySlug = product?.category?.slug ?? categorySlug;
      } else {
        const category = await strapi.db.query('api::category.category').findOne({ where: { slug: categorySlug, publishedAt: { $notNull: true } } });
        if (!category) throw new Error(`немає категорії ${categorySlug}`);
        const product = await strapi.documents(PRODUCT).create({ status: 'published', data: { name: first.productName, category: category.documentId, brand: await find('api::brand.brand', first.brand!),
          external_id: `chat-${hash(first.brand, first.productName)}`, active: false } });
        productId = product.documentId as string;
        result.products.push(productId);
      }
      let shown = false;
      for (const row of rows) {
        draft.progress = `нових: ${count += 1} з ${current.fresh.length}`;
        const type = CATEGORIES[row.category ?? '']?.slug === categorySlug ? CATEGORIES[row.category!].type ?? row.type : row.type;
        const decor = type ? await find('api::decor.decor', type) : undefined;
        const image = row.photo ? await photo(strapi, row.photo, `${first.productName} ${row.color}`).catch((error: Error) => { result.notes.push(`Фото «${row.productName} ${row.color}»: ${error.message}`); return undefined; }) : undefined;
        const number = (value?: string) => { const found = Number(value?.replace(',', '.').match(/\d+(\.\d+)?/)?.[0]); return found > 0 ? found : undefined; };
        const floor = categorySlug.startsWith('pidloha');
        const spec = (name: string, value?: string, unit?: string) => (value && yes(value) ? [{ name, value, ...(unit ? { unit } : {}) }] : []);
        const variation = await strapi.documents(VARIATION).create({ status: 'published', data: {
          products: [productId], price: row.price, active: !!image, image, external_id: `chatv-${hash(productId, row.color, type, row.glass, row.edge, row.side, row.width, row.height, row.roll, row.board, row.sku)}`,
          decor, decor_color: await find('api::decor-color.decor-color', row.color!, decor), sku: row.sku,
          ...(floor ? { packArea: number(row.pack), boardSize: row.board, rollWidths: row.roll?.match(/\d+(?:[.,]\d+)?/g)?.map((value) => Number(value.replace(',', '.'))).join(', '), rollLength: number(row.roll_length),
            characteristics: [...spec('Клас зносостійкості', row.class), ...spec('Товщина', row.thickness?.replace(/\s*мм$/i, ''), 'мм'), ...spec('Фаска', row.bevel), ...spec('Вологостійкий', yes(row.water) ? 'так' : '')] }
            : { decor_glass: row.glass && await find('api::decor-glass.decor-glass', row.glass), edge: row.edge && await find('api::edge.edge', row.edge), opening_side: row.side && await find('api::opening-side.opening-side', row.side),
              width: number(row.width), height: number(row.height) }),
        } });
        result.variations.push(variation.documentId);
        shown ||= !!image;
        if (count % 20 === 0) await save(draft);
      }
      await finishProduct(productId, rows, categorySlug, shown);
      await save(draft);
    }
  }

  /** Filters of the new rows are added to the product's own; a product appears on the site with its first photo. */
  async function finishProduct(documentId: string, rows: NewRow[], categorySlug: string, shown: boolean) {
    const values = new Map(rows.flatMap((row) => filterValues(row, categorySlug)).map(([group, name]) => [filterSlug(group, name), [group, name]]));
    const ids: string[] = [];
    for (const [slug, [groupSlug, name]] of values) {
      const group = await strapi.db.query('api::filter-group.filter-group').findOne({ where: { slug: groupSlug, publishedAt: { $notNull: true } }, populate: { filter_values: true } });
      if (!group) continue;
      const found = group.filter_values.find((value: any) => value.name.toLowerCase() === name.toLowerCase())
        ?? await strapi.db.query('api::filter-code.filter-code').findOne({ where: { slug, publishedAt: { $notNull: true } } })
        ?? await strapi.documents('api::filter-code.filter-code').create({ status: 'published', data: { name, slug, filter_group: group.documentId } });
      ids.push(found.documentId);
    }
    const product = await strapi.documents(PRODUCT).findOne({ documentId, status: 'published', fields: ['active'] });
    await strapi.documents(PRODUCT).update({ documentId, status: 'published', data: { filter_values: { connect: ids }, ...(shown && product?.active === false ? { active: true } : {}) } });
  }

  /** Prices return where nobody has changed them since; goods it created are hidden, not deleted. */
  async function undo(id: string) {
    if (running) throw new Error('Зараз записується каталог, зачекайте');
    const draft = await load(id);
    if (!draft.result || !['done', 'failed'].includes(draft.status)) throw new Error('Цей каталог не записували, скасовувати нічого');
    const now = new Map((await site()).map((row) => [row.key, row.price]));
    const back = draft.result.prices.filter((row) => Number(now.get(row.key)) === Number(row.to));
    await setPrices(back.map((row) => ({ key: row.key, to: row.from })));
    for (const [uid, ids] of [[VARIATION, draft.result.variations], [PRODUCT, draft.result.products]] as const) {
      for (let i = 0; i < ids.length; i += 200) await strapi.db.query(uid).updateMany({ where: { documentId: { $in: ids.slice(i, i + 200) } }, data: { active: false } });
    }
    draft.status = 'undone';
    await save(draft);
    return { prices: back.length, kept: draft.result.prices.length - back.length, hidden: draft.result.variations.length };
  }

  return { heads, load, site, plan, add, decide, apply, undo };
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

const PRIVATE = /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[3-5]\d)\./;
/** A photo by its https link: public addresses only, no redirects to elsewhere, images up to 15 MB. */
async function photo(strapi: any, link: string, name: string): Promise<number> {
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
    const [uploaded] = await strapi.plugin('upload').service('upload').upload({ data: { fileInfo: { name: `${name}.${type}`, alternativeText: name } },
      files: { filepath: file, originalFilename: `${name}.${type}`, mimetype: response.headers.get('content-type')!.split(';')[0], size: data.length } });
    return uploaded.id;
  } finally { await rm(folder, { recursive: true, force: true }); }
}
