/**
 * One-off: fills Global → «Категорії на головній» and «Популярні товари» from a JSON snapshot
 * ({ homeCategories: [{ title, items: [category slug, …] }], homeProducts: [{ title, items: [product slug, …] }] }),
 * e.g. the live home page taken before the isFeatured flags were removed. A block missing from the file is left as is.
 * Refuses when Global has unpublished draft changes: writing publishes the whole Global.
 *
 *   STRAPI_SCRIPT=1 node scripts/home-columns.js columns.json [--apply]                       local CMS
 *   STRAPI_URL=… STRAPI_TOKEN=… node scripts/home-columns.js columns.json --remote [--apply]  another CMS over REST
 */
const fs = require('node:fs');
const path = require('node:path');

const APPLY = process.argv.includes('--apply');
const REMOTE = process.argv.includes('--remote');
const FILE = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
const GLOBAL = 'api::global.global';
/** Global field → the relation inside its column component and the collection it points to. */
const BLOCKS = {
  homeCategories: { relation: 'categories', uid: 'api::category.category', route: 'categories' },
  homeProducts: { relation: 'products', uid: 'api::product.product', route: 'products' },
};
const POPULATE = { heroSlides: { populate: '*' }, promoTicker: true, shopLocations: { populate: '*' }, seo: { populate: '*' },
  homeCategories: { populate: '*' }, homeProducts: { populate: '*' } };
/** Draft vs published without system fields: equal means nothing unpublished would go live with the write. */
const strip = (value) => JSON.stringify(value, (key, v) => (['id', 'documentId', 'createdAt', 'updatedAt', 'publishedAt', 'locale'].includes(key) ? undefined : v));

function localStore(strapi) {
  return {
    global: (status) => strapi.documents(GLOBAL).findFirst({ status, populate: POPULATE }),
    entries: (block) => strapi.documents(BLOCKS[block].uid).findMany({ status: 'published', fields: ['slug', 'name'], limit: 100000 }),
    async save(data) {
      const current = await strapi.documents(GLOBAL).findFirst({ status: 'draft', fields: ['id'] });
      await strapi.documents(GLOBAL).update({ documentId: current.documentId, data });
      await strapi.documents(GLOBAL).publish({ documentId: current.documentId });
    },
  };
}
function remoteStore(url, token) {
  const base = url.replace(/\/$/, '');
  const call = async (method, route, body) => {
    const r = await fetch(`${base}/api/${route}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const json = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`${method} ${route.split('?')[0]}: HTTP ${r.status} ${json?.error?.message ?? ''}`);
    return json;
  };
  const populate = Object.entries(POPULATE).map(([key, value]) => (value === true ? `populate[${key}]=true` : `populate[${key}][populate]=*`)).join('&');
  return {
    global: async (status) => (await call('GET', `global?status=${status}&${populate}`)).data,
    async entries(block) {
      const out = [];
      for (let page = 1; ; page++) {
        const b = await call('GET', `${BLOCKS[block].route}?status=published&fields[0]=slug&fields[1]=name&pagination[pageSize]=100&pagination[page]=${page}`);
        out.push(...b.data);
        if (page >= b.meta.pagination.pageCount) return out;
      }
    },
    save: (data) => call('PUT', 'global?status=published', { data }),
  };
}

async function main(store) {
  const snapshot = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const [draft, published] = [await store.global('draft'), await store.global('published')];
  const data = {};
  for (const [block, { relation }] of Object.entries(BLOCKS)) {
    if (!snapshot[block]) continue;
    const bySlug = new Map((await store.entries(block)).map((entry) => [entry.slug, entry]));
    const missing = snapshot[block].flatMap((column) => column.items.filter((slug) => !bySlug.has(slug)));
    if (missing.length) throw new Error(`${block}: nothing published with slug ${missing.join(', ')}`);
    data[block] = snapshot[block].map((column) => ({ title: column.title || null, [relation]: column.items.map((slug) => bySlug.get(slug).documentId) }));
    const now = (published?.[block] ?? []).map((column) => `${column.title}: ${(column[relation] ?? []).map((entry) => entry.name).join(', ')}`);
    console.log(`${block} now: ${now.length ? now.join(' | ') : 'nothing'}`);
    for (const column of snapshot[block]) console.log(`  → ${column.title}: ${column.items.map((slug) => bySlug.get(slug).name).join(', ')}`);
  }
  if (draft && published && strip(draft) !== strip(published)) throw new Error('Global has unpublished draft changes: publish or discard them in the admin first');
  if (!APPLY) return console.log('dry run: add --apply to write');
  await store.save(data);
  console.log(`written: ${Object.keys(data).join(', ')}`);
}

(async () => {
  if (!FILE) throw new Error('usage: node scripts/home-columns.js columns.json [--remote] [--apply]');
  if (REMOTE) {
    if (!process.env.STRAPI_URL || !process.env.STRAPI_TOKEN) throw new Error('--remote needs STRAPI_URL and STRAPI_TOKEN');
    return main(remoteStore(process.env.STRAPI_URL, process.env.STRAPI_TOKEN));
  }
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  const options = fs.existsSync('src') ? await compileStrapi() : { appDir: process.cwd(), distDir: path.join(process.cwd(), 'dist') };
  const strapi = await createStrapi(options).load();
  try { await main(localStore(strapi)); } finally { await strapi.destroy(); }
})().catch((error) => { console.error('ERROR:', error.message); process.exitCode = 1; });
