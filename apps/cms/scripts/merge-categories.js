/**
 * One-time: fewer categories, the same tree the importer now builds (apps/catalog-importer/app/strapi/mapping.py).
 *   Міжкімнатні/{Збірні, Каркасно-щитові, Приховані, Соснові} → Міжкімнатні + filter «Конструкція»
 *   Вінілова підлога/{Замкова SPC, Клейова LVT}               → Вінілова підлога + filter «Тип вінілу»
 *   Вхідні/{Квартирні, Вуличні}                               → Вхідні + filter «Тип дверей»
 * The emptied categories are deleted; a full copy of them (texts, SEO, photo) is saved to the journal first.
 * Safe to run again: it continues from where it stopped.
 *
 * Usage (from apps/cms):
 *   STRAPI_SCRIPT=1 node scripts/merge-categories.js [--apply]
 *   STRAPI_URL=… STRAPI_TOKEN=… node scripts/merge-categories.js --remote [--apply]   # the server over REST
 */
const fs = require('node:fs');
const path = require('node:path');

const APPLY = process.argv.includes('--apply');
const REMOTE = process.argv.includes('--remote');
// External IDs are the importer's: stable_id(entity, group[, value]).
const MERGE = [
  { parent: 'dveri-mizhkimnatni', name: 'Конструкція', slug: 'konstruktsiia', id: 'filter-groups-51912bd49e5baa99254639d6', values: [
    ['zbirni', 'Збірні', 'filter-codes-24a9bb262945e5a03a459b36'], ['karkasno-shchytovi', 'Каркасно-щитові', 'filter-codes-a961238d2120a2078362b8a1'], ['prykhovani', 'Приховані', 'filter-codes-8146e17dc8af1620e0625495'], ['sosnovi', 'Соснові', 'filter-codes-6e74135fef71e782f070f6f3']] },
  { parent: 'pidloha-vinilova-pidloha', name: 'Тип вінілу', slug: 'typ-vinilu', id: 'filter-groups-b5f83857a454daf635dc9486', values: [
    ['zamkova-spc', 'Замкова SPC', 'filter-codes-b8b35a66c03cd92ee6523daf'], ['kleyova-lvt', 'Клейова LVT', 'filter-codes-4afaff90534bc1d76be94d85']] },
  { parent: 'dveri-vhidni', name: 'Тип дверей', slug: 'typ-dverei', id: 'filter-groups-b4baaf782d035b26460182e5', values: [
    ['kvartyrni', 'Квартирні', 'filter-codes-cea89fa8c8a8461da865a6cd'], ['vulychni', 'Вуличні', 'filter-codes-41a699bb542586885f22befb']] },
];

/** Local CMS through the documents API. */
function localStore(strapi) {
  const uid = { categories: 'api::category.category', products: 'api::product.product', 'filter-groups': 'api::filter-group.filter-group', 'filter-codes': 'api::filter-code.filter-code' };
  return {
    async list(type, filters = {}, populate = {}) {
      const rows = [];
      for (let start = 0; ; start += 100) {
        const page = await strapi.documents(uid[type]).findMany({ status: 'published', filters, populate, sort: 'documentId:asc', start, limit: 100 });
        rows.push(...page);
        if (page.length < 100) return rows;
      }
    },
    async save(type, documentId, data) {
      const row = documentId ? await strapi.documents(uid[type]).update({ documentId, data }) : await strapi.documents(uid[type]).create({ data });
      await strapi.documents(uid[type]).publish({ documentId: row.documentId });
      return row.documentId;
    },
    remove: (type, documentId) => strapi.documents(uid[type]).delete({ documentId }),
  };
}

/** Another CMS through REST with an API token. */
function remoteStore(url, token) {
  const call = async (method, route, body) => {
    const response = await fetch(`${url.replace(/\/$/, '')}/api/${route}`, {
      method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    const json = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`${method} ${route.split('?')[0]}: HTTP ${response.status} ${json?.error?.message ?? ''}`);
    return json;
  };
  const flat = (value, prefix) => Object.entries(value).flatMap(([key, item]) =>
    item && typeof item === 'object' ? flat(item, `${prefix}[${key}]`) : [`${prefix}[${key}]=${encodeURIComponent(item)}`]);
  return {
    async list(type, filters = {}, populate = {}) {
      const rows = [];
      for (let page = 1; ; page++) {
        const query = ['status=published', 'sort=documentId:asc', 'pagination[pageSize]=100', `pagination[page]=${page}`, ...flat(filters, 'filters'), ...flat(populate, 'populate')].join('&');
        const body = await call('GET', `${type}?${query}`);
        rows.push(...body.data);
        if (page >= body.meta.pagination.pageCount) return rows;
      }
    },
    async save(type, documentId, data) {
      return (await call(documentId ? 'PUT' : 'POST', `${type}${documentId ? `/${documentId}` : ''}?status=published`, { data })).data.documentId;
    },
    remove: (type, documentId) => call('DELETE', `${type}/${documentId}`),
  };
}

async function main(store) {
  const journal = path.join(process.cwd(), `.tmp/merge-categories-${REMOTE ? 'remote-' : ''}${Date.now()}.jsonl`);
  const note = (row) => APPLY && fs.appendFileSync(journal, JSON.stringify(row) + '\n');
  let categories = await store.list('categories', {}, { parent: true, image: true, seo: true });
  // An earlier version of this script deleted «Вхідні»: bring it back from its journal copy (texts, SEO, photo).
  if (!categories.some((item) => item.slug === 'dveri-vhidni')) {
    const saved = fs.readdirSync(path.join(process.cwd(), '.tmp')).filter((name) => name.startsWith('merge-categories-')).sort().reverse()
      .flatMap((name) => fs.readFileSync(path.join(process.cwd(), '.tmp', name), 'utf8').trim().split('\n').map((line) => JSON.parse(line)))
      .find((row) => row.deleted?.slug === 'dveri-vhidni')?.deleted;
    if (!saved) throw new Error('dveri-vhidni is missing and no journal copy was found');
    const seo = saved.seo && Object.fromEntries(Object.entries(saved.seo).filter(([key, value]) => key !== 'id' && value !== null && typeof value !== 'object'));
    console.log('restore dveri-vhidni');
    if (APPLY) {
      await store.save('categories', null, { name: saved.name, slug: saved.slug, description: saved.description, external_id: saved.external_id,
        kind: saved.kind, parent: categories.find((item) => item.slug === 'dveri').documentId, image: saved.image?.id, seo });
      categories = await store.list('categories', {}, { parent: true, image: true, seo: true });
    } else categories.push({ ...saved, documentId: 'new', parent: categories.find((item) => item.slug === 'dveri') });
  }
  const bySlug = new Map(categories.map((category) => [category.slug, category]));
  const productsOf = (category) => store.list('products', { category: { documentId: { $eq: category.documentId } } }, { filter_values: true });
  const doors = bySlug.get('dveri');
  if (!doors || MERGE.some((group) => !bySlug.has(group.parent))) throw new Error('Expected categories are missing');
  // A subcategory added by hand or by an old importer has no filter value here: stop instead of guessing.
  const known = new Set(MERGE.flatMap((group) => group.values.map(([tail]) => `${group.parent}-${tail}`)));
  const unknown = categories.filter((item) => MERGE.some((group) => item.parent?.slug === group.parent) && !known.has(item.slug));
  if (unknown.length) throw new Error(`Unknown subcategories: ${unknown.map((item) => item.slug).join(', ')}`);

  const emptied = [];
  for (const group of MERGE) {
    const target = bySlug.get(group.parent);
    let groupId = (await store.list('filter-groups', { slug: { $eq: group.slug } }))[0]?.documentId;
    if (!groupId && APPLY) groupId = await store.save('filter-groups', null, { name: group.name, slug: group.slug, type: 'select', external_id: group.id, categories: [target.documentId] });
    for (const [tail, name, external_id] of group.values) {
      const slug = `${group.slug}-${tail}`;
      let valueId = (await store.list('filter-codes', { slug: { $eq: slug } }))[0]?.documentId;
      if (!valueId && APPLY) valueId = await store.save('filter-codes', null, { name, slug, external_id, filter_group: groupId });
      const source = bySlug.get(`${group.parent}-${tail}`);
      const products = source ? await productsOf(source) : [];
      console.log(`${name}: ${products.length} products → ${target.name}`);
      for (const product of APPLY ? products : []) {
        const before = product.filter_values.map((value) => value.documentId);
        await store.save('products', product.documentId, { category: target.documentId, filter_values: [...new Set([...before, valueId])] });
        note({ product: product.documentId, category: source.documentId, filter_values: before });
      }
      if (source) emptied.push(source);
    }
  }
  for (const category of emptied) {
    const left = APPLY ? (await productsOf(category)).length : 0;
    if (left) throw new Error(`${category.slug} still has ${left} products, not deleted`);
    console.log(`delete ${category.slug}`);
    note({ deleted: category });
    if (APPLY) await store.remove('categories', category.documentId);
  }
  console.log(APPLY ? `Applied; journal ${journal}` : 'Dry run');
}

(async () => {
  if (REMOTE) {
    if (!process.env.STRAPI_URL || !process.env.STRAPI_TOKEN) throw new Error('--remote needs STRAPI_URL and STRAPI_TOKEN');
    return main(remoteStore(process.env.STRAPI_URL, process.env.STRAPI_TOKEN));
  }
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  const options = fs.existsSync('src') ? await compileStrapi() : { appDir: process.cwd(), distDir: path.join(process.cwd(), 'dist') };
  await main(localStore(await createStrapi(options).load()));
  process.exit(0); // closing Strapi can hang or crash after the work is done
})().catch((error) => { console.error('ERROR:', error.message); process.exit(1); });
