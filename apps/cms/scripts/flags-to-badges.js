/**
 * One-off: product flags isNew / isPromo / isSale → badges «Новинка» / «Акція» / «Розпродаж» (collection «Значок»).
 * Strapi drops the flag columns as soon as it starts without them, so on a server export them first, then deploy, then apply.
 *
 *   STRAPI_URL=… STRAPI_TOKEN=… node scripts/flags-to-badges.js flags.json --remote --export   before the deploy: flags → flags.json
 *   STRAPI_SCRIPT=1 node scripts/flags-to-badges.js flags.json [--apply]                        local CMS
 *   STRAPI_URL=… STRAPI_TOKEN=… node scripts/flags-to-badges.js flags.json --remote [--apply]   after the deploy
 * flags.json: { isNew: [product slug, …], isPromo: […], isSale: […] }. Existing badges with these names are reused.
 */
const fs = require('node:fs');
const path = require('node:path');

const APPLY = process.argv.includes('--apply');
const REMOTE = process.argv.includes('--remote');
const EXPORT = process.argv.includes('--export');
const FILE = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
const PRODUCT = 'api::product.product';
const BADGE = 'api::badge.badge';
const BADGES = {
  isNew: { name: 'Новинка', color: 'black', textColor: 'white' },
  isPromo: { name: 'Акція', color: 'red', textColor: 'white' },
  isSale: { name: 'Розпродаж', color: 'orange', textColor: 'white' },
};

function localStore(strapi) {
  return {
    badges: () => strapi.documents(BADGE).findMany({ fields: ['name'], limit: 1000 }),
    createBadge: (data) => strapi.documents(BADGE).create({ data }),
    async product(slug) {
      const published = await strapi.documents(PRODUCT).findFirst({ status: 'published', filters: { slug }, fields: ['slug'], populate: { badges: { fields: ['name'] } } });
      return published ? { ...published, published: true }
        : strapi.documents(PRODUCT).findFirst({ status: 'draft', filters: { slug }, fields: ['slug'], populate: { badges: { fields: ['name'] } } });
    },
    // A published product gets the badge on its published version; a draft-only product stays a draft.
    connect: (product, ids) => strapi.documents(PRODUCT).update({ documentId: product.documentId, data: { badges: { connect: ids } }, ...(product.published ? { status: 'published' } : {}) }),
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
  const one = async (status, slug) => (await call('GET', `products?status=${status}&filters[slug][$eq]=${encodeURIComponent(slug)}&fields[0]=slug&populate[badges][fields][0]=name`)).data[0];
  return {
    async flags() {
      const out = {};
      for (const flag of Object.keys(BADGES)) {
        const slugs = new Set();
        for (const status of ['published', 'draft']) {
          for (let page = 1; ; page++) {
            const b = await call('GET', `products?status=${status}&filters[${flag}][$eq]=true&fields[0]=slug&pagination[pageSize]=100&pagination[page]=${page}`);
            b.data.forEach((p) => slugs.add(p.slug));
            if (page >= b.meta.pagination.pageCount) break;
          }
        }
        out[flag] = [...slugs].sort();
      }
      return out;
    },
    badges: async () => (await call('GET', 'badges?fields[0]=name&pagination[pageSize]=1000')).data,
    createBadge: async (data) => (await call('POST', 'badges', { data })).data,
    async product(slug) {
      const published = await one('published', slug);
      return published ? { ...published, published: true } : one('draft', slug);
    },
    connect: (product, ids) => call('PUT', `products/${product.documentId}${product.published ? '?status=published' : ''}`, { data: { badges: { connect: ids } } }),
  };
}

async function main(store) {
  if (EXPORT) {
    const flags = await store.flags();
    fs.writeFileSync(FILE, JSON.stringify(flags, null, 1));
    return console.log(`exported to ${FILE}: ${Object.entries(flags).map(([k, v]) => `${k} ${v.length}`).join(', ')}`);
  }
  const flags = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const byName = new Map((await store.badges()).map((b) => [b.name, b]));
  let links = 0;
  const missing = [];
  for (const [flag, badge] of Object.entries(BADGES)) {
    const slugs = flags[flag] ?? [];
    let target = byName.get(badge.name);
    if (!target && APPLY) target = await store.createBadge(badge);
    const todo = [];
    for (const slug of slugs) {
      const product = await store.product(slug);
      if (!product) { missing.push(slug); continue; }
      if (!(product.badges ?? []).some((b) => b.name === badge.name)) todo.push(product);
    }
    console.log(`${badge.name}: ${slugs.length} products, ${todo.length} to link${target ? '' : ' (badge will be created)'}`);
    links += todo.length;
    if (APPLY) for (const product of todo) await store.connect(product, [target.documentId]);
  }
  if (missing.length) console.log(`not found (skipped): ${missing.join(', ')}`);
  console.log(APPLY ? `linked ${links}` : 'dry run: add --apply to write');
}

(async () => {
  if (!FILE) throw new Error('usage: node scripts/flags-to-badges.js flags.json [--remote] [--export|--apply]');
  if (REMOTE) {
    if (!process.env.STRAPI_URL || !process.env.STRAPI_TOKEN) throw new Error('--remote needs STRAPI_URL and STRAPI_TOKEN');
    return main(remoteStore(process.env.STRAPI_URL, process.env.STRAPI_TOKEN));
  }
  if (EXPORT) throw new Error('--export reads a CMS that still has the flags: use it with --remote');
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  const options = fs.existsSync('src') ? await compileStrapi() : { appDir: process.cwd(), distDir: path.join(process.cwd(), 'dist') };
  const strapi = await createStrapi(options).load();
  try { await main(localStore(strapi)); } finally { await strapi.destroy(); }
})().catch((error) => { console.error('ERROR:', error.message); process.exitCode = 1; });
