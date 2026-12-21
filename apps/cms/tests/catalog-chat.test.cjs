const assert = require('node:assert/strict');
const test = require('node:test');
const { planCatalog, readRows, price } = require('../dist/src/catalog-chat/match');
const { filterValues, filterSlug } = require('../dist/src/catalog-chat/filters');

const site = (key, product, color, value, more = {}) => ({ key, productId: `p-${product}`, product, brand: 'Egger', category: 'pidloha-laminat', active: true, price: String(value), type: 'Ламінат', color,
  glass: '', edge: '', side: '', width: '', height: '', sku: '', code: '', roll: '', board: '', ...more });
const SITE = [
  site('c1', 'Egger Classic', 'Дуб Сорія', 600, { sku: 'EL100' }), site('c2', 'Egger Classic', 'Бук світлий', 600), site('a1', 'Egger Classic Aqua +', 'Дуб Сорія', 900),
  ...['Arran 31', 'Arran 92'].flatMap((color, i) => [site(`r${i}3`, 'Ковролін AW Arran', color, 700, { brand: 'Associated Weavers Europe N.V.', roll: '3' }), site(`r${i}4`, 'Ковролін AW Arran', color, 633, { brand: 'Associated Weavers Europe N.V.', roll: '4, 5' })]),
  site('d1', 'ALIANO AL-03', 'Білий мат', 5000, { brand: 'Korfad', category: 'dveri-mizhkimnatni', type: 'PP', glass: 'Сатин білий' }), site('d2', 'ALIANO AL-03', 'Білий мат', 5600, { brand: 'Korfad', category: 'dveri-mizhkimnatni', type: 'PP', glass: 'Чорне скло' }),
];
const run = (rows, decisions) => planCatalog(rows.map((row, i) => ({ n: i + 1, brand: 'Egger', category: 'laminate', ...row })), SITE, decisions);
const summary = (plan) => ({ changes: plan.changes.map((c) => `${c.key}:${c.to}`), fresh: plan.fresh.map((r) => `${r.productName}|${r.color}`), ask: plan.askRows.map((r) => r.n), products: plan.askProducts.map((p) => p.product), errors: plan.errors.length, same: plan.same });
const none = { changes: [], fresh: [], ask: [], products: [], errors: 0, same: 0 };

test('the same product under other spellings is a price change, never a copy', () => {
  for (const row of [{ product: 'Classic', color: 'дуб  СОРІЯ' }, { product: 'Ламінат EGGER Classic', color: 'Дуб Cорія' /* Latin C */ }, { product: 'classic', color: 'Дуб Сорія EL100', sku: 'EL-100' }, { product: 'Egger Classic', sku: 'el100' }]) {
    assert.deepEqual(summary(run([{ ...row, price: '650' }])), { ...none, changes: ['c1:650'] }, JSON.stringify(row));
  }
  assert.deepEqual(summary(run([{ product: 'Classic', color: 'Бук світлий', price: '600,00' }])), { ...none, same: 1 });
});

test('one price for a whole collection; carpet by width and by colour number alone', () => {
  assert.deepEqual(summary(run([{ product: 'Classic', price: '700' }])).changes, ['c1:700', 'c2:700']);
  const carpet = { brand: 'AW', category: 'carpet', product: 'Arran' };
  assert.deepEqual(summary(run([{ ...carpet, color: '31', roll: '3', price: '750' }, { ...carpet, color: '31', roll: '4', price: '680' }])).changes, ['r03:750', 'r04:680']);
  assert.deepEqual(summary(run([{ ...carpet, color: '31', price: '750' }])).ask, [1], 'two prices on the site, the width is not given');
});

test('similar is a question, and the answer is kept', () => {
  assert.deepEqual(summary(run([{ product: 'Classic Aqua', color: 'Дуб Сорія', price: '950' }])).products, ['Classic Aqua']);
  assert.deepEqual(summary(run([{ product: 'Classic', color: 'Дуб Сорія сірий', price: '650' }])).ask, [1]);
  assert.deepEqual(summary(run([{ product: 'Classic Aqua', color: 'Дуб Сорія', price: '950' }], { products: { 'Classic Aqua': 'Egger Classic Aqua +' }, rows: {} })).changes, ['a1:950']);
  assert.deepEqual(summary(run([{ product: 'Classic', color: 'Дуб Сорія сірий', price: '650' }], { products: {}, rows: { 1: 'new' } })).fresh, ['Egger Classic|Дуб Сорія сірий']);
  assert.deepEqual(summary(run([{ product: 'Classic', color: 'Дуб Сорія сірий', price: '650' }], { products: {}, rows: { 1: ['c2'] } })).changes, ['c2:650']);
});

test('doors: glass picks the variation, a model price for different ones is a question', () => {
  const door = { brand: 'Korfad', category: 'interior', product: 'Aliano АL-03' /* Cyrillic А */, color: 'Білий мат' };
  assert.deepEqual(summary(run([{ ...door, glass: 'сатин білий', price: '5200' }])).changes, ['d1:5200']);
  assert.deepEqual(summary(run([{ ...door, price: '5200' }])).ask, [1]);
  assert.deepEqual(summary(run([{ ...door, glass: 'Глухе', price: '4800' }])).fresh, ['ALIANO AL-03|Білий мат']);
});

test('new goods, repeats, Kronospan, broken rows', () => {
  const plan = run([{ product: 'Kingsize', color: 'Ясен', price: '800' }, { product: 'Kingsize', color: 'ясен', price: '820' }, { brand: 'Kronospan', product: 'Castello', color: 'Дуб', price: '500' }, { product: 'Large', color: 'Дуб', price: 'за запитом' },
    { product: 'Medium', price: '800' }, { product: 'Classic', color: 'Дуб Сорія', price: '650' }, { product: 'Classic', color: 'Дуб Сорія', price: '680' }]);
  assert.deepEqual(summary(plan), { ...none, fresh: ['Egger Kingsize|Ясен'], errors: 5, changes: ['c1:650'] });
  assert.equal(run([{ product: 'Classic', color: 'Дуб Сорія', price: '1300' }]).big, 1);
  assert.equal(run([{ product: 'Classic', color: 'Дуб Сорія', price: '650' }]).untouched.count, 2);
  const [carpet] = run([{ brand: 'AW', category: 'carpet', product: 'Bologna', color: '12', price: '500' }]).fresh;
  assert.deepEqual([carpet.productName, carpet.brand], ['Ковролін AW Bologna', 'Associated Weavers Europe N.V.'], 'no second brand is made');
  assert.equal(run([{ brand: 'EGGER', product: 'Kingsize', color: 'Ясен', price: '800' }]).fresh[0].productName, 'Egger Kingsize');
  const doors = [site('x1', 'Vita', 'Білий', 4000, { brand: 'City Line' }), site('x2', 'Vita', 'Білий', 3000, { brand: 'City Line Express' })];
  assert.deepEqual(planCatalog([{ n: 1, brand: 'City Line', product: 'Vita', color: 'Білий', price: '4100' }], doors).changes.map((c) => c.key), ['x1']);
});

test('rows are read with defaults; filters of new goods', () => {
  assert.deepEqual(readRows('product;color;price\nClassic;"Дуб; світлий";650\n;;\n', { brand: 'Egger' }, 5), [{ n: 5, product: 'Classic', color: 'Дуб; світлий', price: '650', brand: 'Egger' }]);
  assert.throws(() => readRows('назва;ціна\nx;1', {}, 1), /назви колонок/);
  assert.equal(price('1 234,50 грн'), '1234.5');
  assert.deepEqual(filterValues({ n: 1, brand: 'Egger', productName: 'Egger Aqua', category: 'laminate', class: 'AC5/33', thickness: '8 мм', bevel: '4V' }, 'pidloha-laminat').map(([g, v]) => filterSlug(g, v)),
    ['vyrobnyk-egger', 'klas-33-klas', 'tovshchyna-8-mm', 'faska-z-faskoiu', 'volohostiikist-volohostiikyi']);
  assert.deepEqual(filterValues({ n: 1, brand: 'Korfad', productName: 'X', category: 'interior', color: 'Дуб білений', glass: 'Глухе', type: 'ПВХ' }, 'dveri-mizhkimnatni'), [['kolir', 'Світле дерево'], ['sklo', 'Глухе'], ['pokryttia', 'PVC']]);
});
