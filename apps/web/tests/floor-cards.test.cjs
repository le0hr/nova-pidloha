const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { loader } = require('./load-ts.cjs');

const row = (slug, color, price, more = {}) => ({ slug, active: true, price: String(price), popularity: 1, createdAt: '2026-01-01', image: { url: `/${slug}.jpg` },
  decor: { name: 'Ламінат' }, decor_color: { name: color }, ...more });
const floor = (name, rows) => ({ name, slug: name.toLowerCase().replace(/\s/g, '-'), price: '1', image: null, category: { slug: 'pidloha-laminat' }, badges: [], product_variations: rows });

test('floor catalog: a card per colour, mixed by popularity, priced and filtered on its own', async () => {
  const products = [
    floor('Egger Aqua', [row('a1', 'Дуб', 900, { popularity: 5 }), row('a2', 'Бук', 1100, { popularity: 900 }), row('a3', 'Клен', 700, { popularity: 999, image: null })]),
    // Two widths of one colour: one card at the lowest price.
    floor('Ковролін AW Arran', [row('c3', 'Arran 31', 800, { popularity: 50 }), row('c4', 'Arran 31', 600, { popularity: 60 })]),
  ];
  const calls = [];
  const { getProducts, countProducts } = loader({ '@/lib/client': { mediaUrl: url => url,
    graphqlFetch: async (query, variables) => { calls.push(variables); return { products: structuredClone(products) }; } } })(path.join(__dirname, '../src/lib/services/catalog.service.tsx'));
  const scope = ['pidloha-laminat', 'pidloha-kovrolin'];
  const { products: cards, pagination } = await getProducts({}, [], scope);
  assert.deepEqual(cards.map(card => [card.name, card.variation, card.price]), [
    ['Egger Aqua Бук', 'a2', 1100], ['Ковролін AW Arran 31', 'c4', 600], ['Egger Aqua Дуб', 'a1', 900], ['Egger Aqua Клен', 'a3', 700]]);
  assert.equal(pagination.total, 4);
  assert.deepEqual((await getProducts({ sort: 'price_asc' }, [], scope)).products.map(card => card.price), [600, 700, 900, 1100]);
  assert.deepEqual((await getProducts({ price_min: '800', price_max: '1000' }, [], scope)).products.map(card => card.variation), ['a1']);
  assert.equal(await countProducts({ price_min: '800' }, [], scope), 2);
  assert.ok(calls.every(({ filters }) => !filters.and.some(item => item.price)), 'the product price must not hide its other colours');
});

test('other categories stay product by product, most popular first', async () => {
  let sort;
  const { getProducts } = loader({ '@/lib/client': { mediaUrl: url => url, graphqlFetch: async (query, variables) => { sort = variables.sort;
    return { products: [], products_connection: { pageInfo: {} } }; } } })(path.join(__dirname, '../src/lib/services/catalog.service.tsx'));
  await getProducts({}, [], ['dveri']);
  assert.deepEqual(sort, ['popularity:desc', 'documentId:asc']);
});
