const assert = require('node:assert/strict');
const path = require('node:path');
const { loader } = require('./load-ts.cjs');
const { homeCardColumns } = loader()(path.join(__dirname, '../src/lib/catalog/home-cards.ts'));
for (const count of [0, 1, 2, 4, 5, 7, 8, 12, 101]) {
  const items = Array.from({ length: count }, (_, id) => ({ id, group: String(id % 3) }));
  const columns = homeCardColumns(items, item => item.group);
  assert.equal(columns.length, Math.min(4, count));
  if (!count) continue;
  const ids = items.map(item => item.id);
  if (count < 8) {
    // Few items: each column is a full carousel, starting from a different card.
    for (const column of columns) assert.deepEqual(column.map(item => item.id).sort((a, b) => a - b), ids);
    assert.equal(new Set(columns.map(column => column[0].id)).size, columns.length);
  } else {
    // Enough items: dealt once, every column still scrolls (>= 2 cards), balanced.
    assert.deepEqual(columns.flat().map(item => item.id).sort((a, b) => a - b), ids);
    assert.ok(columns.every(column => column.length >= 2));
    assert.ok(Math.max(...columns.map(c => c.length)) - Math.min(...columns.map(c => c.length)) <= 1);
  }
}
const mixed = homeCardColumns(['A', 'A', 'A', 'B', 'C', 'D'], item => item);
assert.deepEqual(mixed.map(column => column[0]), ['A', 'B', 'C', 'D']);
let calls = 0;
// Visible published categories (getCategories): technical branches are already left out.
const tree = [
  ['doors', 'Двері', 'dveri', null, null, null], ['inner', 'Міжкімнатні', 'mizhkimnatni', 'doors', null, null],
  ['panel', 'Збірні', 'zbirni', 'inner', null, null], ['covers', 'Накладки', 'nakladky', 'doors', '/covers.jpg', null],
  ['floor', 'Підлога', 'pidloha', null, null, null],
  ['lam', 'Ламінат', 'laminat', 'floor', null, '## Зносостійкі **покриття**\n- мінерально-композитна основа'],
].map(([documentId, name, slug, parent, image, description]) => ({ documentId, name, slug, parent: parent && { documentId: parent }, image: image && { url: image }, description }));
const service = loader({ '@/lib/services/category.service': { getCategories: async () => tree }, '@/lib/client': {
  mediaUrl: url => `https://cms.example${url}`,
  graphqlFetch: async (query, variables) => {
    assert.match(query, /status: PUBLISHED/);
    calls++;
    if (query.includes('GetHomeCategories')) return { global: { homeCategories: [
      // any level, in the CMS order; the class itself is just one card
      { title: null, categories: [{ documentId: 'panel' }, { documentId: 'doors' }, { documentId: 'covers' }] },
      // unpublished / technical category (not in the tree) is skipped
      { title: ' Покриття ', categories: [{ documentId: 'hidden' }, { documentId: 'lam' }] },
      // nothing left -> no column
      { title: 'Порожня', categories: [{ documentId: 'hidden' }] },
    ] } };
    assert.match(query, /GetHomeProducts/);
    assert.match(query, /active: \{ne: false\}/);
    assert.doesNotMatch(query, /image: \{url:|price: \{gte/);
    const product = (n, extra) => ({ name: `Товар ${n}`, slug: `product-${n}`, shortDescription: '', price: null, image: null, category: { name: 'Ламінат', slug: 'pidloha-laminat' }, badges: [], product_variations: [], ...extra });
    return { global: { homeProducts: [
      { title: null, products: [
        product(1, { shortDescription: '  Каркасно-щитові двері.  ', price: '500', category: { name: 'Каркасно-щитові', slug: 'dveri' },
          product_variations: [{ price: '1000', image: null }, { price: '300', image: { url: '/real.jpg' } }, { price: '', image: null }] }),
        product(2, { product_variations: [{ price: '1000', image: null }, { price: '300', image: { url: '/real.jpg' } }],
          badges: [{ name: ' Новинка ', color: 'black', textColor: 'white' }, { name: '−20%', color: 'red', customColor: '#7B1FA2', textColor: 'black' }, { name: '', color: 'red' }] }),
      ] },
      { title: ' Хіти ', products: [product(3), { ...product(4), slug: null }] },
      { title: 'Порожня', products: [] },
    ] } };
  },
} })(path.join(__dirname, '../src/lib/services/home.service.ts'));
(async () => {
  const products = await service.getHomeProducts();
  assert.deepEqual(products.map(c => `${c.title}: ${c.products.map(p => p.name).join(', ')}`), ['Каркасно-щитові: Товар 1, Товар 2', 'Хіти: Товар 3']);
  const [first, second] = products[0].products;
  assert.equal(first.price, 500, 'product price wins');
  assert.equal(second.price, 300, 'otherwise the cheapest variation');
  assert.equal(first.image, 'https://cms.example/real.jpg', 'variation photo when the product has none');
  assert.equal(first.description, 'Каркасно-щитові двері.');
  assert.equal(second.description, undefined);
  assert.deepEqual(first.badges, [], 'no CMS badges: the card falls back to «Рекомендуємо»');
  assert.equal(first.badge, 'Рекомендуємо');
  assert.deepEqual(second.badges, [{ name: 'Новинка', background: '#1a1a1a', text: '#ffffff' }, { name: '−20%', background: '#7B1FA2', text: '#1a1a1a' }],
    'trimmed label, preset colour, custom colour wins, empty label dropped');
  assert.equal(second.unit, 'м²');
  const columns = await service.getHomeCategories();
  assert.deepEqual(columns.map(c => `${c.title}: ${c.categories.map(x => x.name).join(', ')}`), ['Двері: Збірні, Двері, Накладки', 'Покриття: Ламінат']);
  assert.equal(columns[0].categories[0].parentName, 'Двері', 'badge shows the class, not the middle level');
  assert.equal(columns[0].categories[1].parentName, undefined, 'a class has no badge');
  const laminate = columns[1].categories[0];
  assert.equal(laminate.href, '/catalog/laminat');
  assert.equal(laminate.parentName, 'Підлога');
  assert.equal(laminate.image, '/images/home/laminate.webp'); // same fallback picture as the catalog
  assert.equal(columns[0].categories[2].image, 'https://cms.example/covers.jpg');
  assert.equal(laminate.description, 'Зносостійкі покриття мінерально-композитна основа');
  assert.equal(calls, 2);
  console.log('PASS: home product and category columns from CMS, balanced preview cards');
})().catch(error => { console.error(error); process.exitCode = 1; });
