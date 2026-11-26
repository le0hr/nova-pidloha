/**
 * One-off: linoleum and carpet variations get rollWidths / rollLength from their characteristics «Ширина рулону»
 * («1,5 м, 2 м, 3 м») and «Довжина рулону» («30 м»), so the site sells them as cuts. Only changed rows are written.
 *
 *   STRAPI_SCRIPT=1 node scripts/roll-fields.js [--apply]                       local CMS
 *   STRAPI_URL=… STRAPI_TOKEN=… node scripts/roll-fields.js --remote [--apply]  another CMS over REST
 */
const fs = require('node:fs');
const path = require('node:path');

const APPLY = process.argv.includes('--apply');
const REMOTE = process.argv.includes('--remote');
const VARIATION = 'api::product-variation.product-variation';
const numbers = (text) => [...String(text ?? '').matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(',', '.'))).filter((n) => n > 0);
const spec = (v, name) => (v.characteristics ?? []).find((c) => c.name === name)?.value;

function localStore(strapi) {
  return {
    async variations() {
      const out = [];
      for (let start = 0; ; start += 200) {
        const page = await strapi.documents(VARIATION).findMany({ status: 'published', start, limit: 200, fields: ['rollWidths', 'rollLength'], populate: { characteristics: true } });
        out.push(...page);
        if (page.length < 200) return out;
      }
    },
    update: (documentId, data) => strapi.documents(VARIATION).update({ documentId, data, status: 'published' }),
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
  return {
    async variations() {
      const out = [];
      for (let page = 1; ; page++) {
        const b = await call('GET', `product-variations?status=published&fields[0]=rollWidths&fields[1]=rollLength&populate[characteristics]=true&pagination[pageSize]=100&pagination[page]=${page}`);
        out.push(...b.data);
        if (page >= b.meta.pagination.pageCount) return out;
      }
    },
    update: (documentId, data) => call('PUT', `product-variations/${documentId}?status=published`, { data }),
  };
}

async function main(store) {
  const writes = [];
  for (const v of await store.variations()) {
    const widths = numbers(spec(v, 'Ширина рулону'));
    if (!widths.length) continue;
    const length = Math.max(0, ...numbers(spec(v, 'Довжина рулону')));
    const data = { rollWidths: [...new Set(widths)].sort((a, b) => a - b).join(', '), rollLength: length || null };
    if (v.rollWidths !== data.rollWidths || (v.rollLength ?? null) !== data.rollLength) writes.push([v.documentId, data]);
  }
  console.log(`to write: ${writes.length}${writes[0] ? `, e.g. ${JSON.stringify(writes[0][1])}` : ''}`);
  if (!APPLY) return;
  for (const [documentId, data] of writes) await store.update(documentId, data);
  console.log(`written ${writes.length}`);
}

(async () => {
  if (REMOTE) {
    if (!process.env.STRAPI_URL || !process.env.STRAPI_TOKEN) throw new Error('--remote needs STRAPI_URL and STRAPI_TOKEN');
    return main(remoteStore(process.env.STRAPI_URL, process.env.STRAPI_TOKEN));
  }
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  const options = fs.existsSync('src') ? await compileStrapi() : { appDir: process.cwd(), distDir: path.join(process.cwd(), 'dist') };
  const strapi = await createStrapi(options).load();
  try { await main(localStore(strapi)); } finally { await strapi.destroy(); }
})().catch((error) => { console.error('ERROR:', error.message); process.exitCode = 1; });
