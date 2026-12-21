const assert = require('node:assert/strict');
const test = require('node:test');
const { planCatalog, readRows, choose, findGoods } = require('../dist/src/catalog-chat/match');
const { price } = require('../dist/src/catalog-chat/text');
const { filterValues, filterSlug } = require('../dist/src/catalog-chat/filters');

const site = (key, product, color, value, more = {}) => ({ key, productId: `p-${product}`, product, brand: 'Egger', category: 'pidloha-laminat', active: true, price: String(value), type: 'Ламінат', color,
  glass: '', edge: '', side: '', width: '', height: '', sku: '', code: '', roll: '', board: '', ...more });
const SITE = [
  site('c1', 'Egger Classic', 'Дуб Сорія', 600, { sku: 'EL100' }), site('c2', 'Egger Classic', 'Бук світлий', 600), site('a1', 'Egger Classic Aqua +', 'Дуб Сорія', 900),
  ...['Arran 31', 'Arran 92'].flatMap((color, i) => [site(`r${i}3`, 'Ковролін AW Arran', color, 700, { brand: 'Associated Weavers Europe N.V.', roll: '3' }), site(`r${i}4`, 'Ковролін AW Arran', color, 633, { brand: 'Associated Weavers Europe N.V.', roll: '4, 5' })]),
  site('d1', 'ALIANO AL-03', 'Білий мат', 5000, { brand: 'Korfad', category: 'dveri-mizhkimnatni', type: 'PP', glass: 'Сатин білий' }), site('d2', 'ALIANO AL-03', 'Білий мат', 5600, { brand: 'Korfad', category: 'dveri-mizhkimnatni', type: 'PP', glass: 'Чорне скло' }),
];
const run = (rows, decisions, ...more) => planCatalog(rows.map((row, i) => ({ n: i + 1, brand: 'Egger', category: 'laminate', photo: 'https://x.ua/1.jpg', ...row })), SITE, decisions, ...more);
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
  assert.deepEqual(run([{ product: 'Classic', color: 'Дуб Сорія сірий', price: '650' }]).askDetails.map((q) => [q.field, q.options[0].value]), [['колір', 'Дуб Сорія']]);
  assert.deepEqual(summary(run([{ product: 'Classic Aqua', color: 'Дуб Сорія', price: '950' }], { products: { 'Classic Aqua': 'Egger Classic Aqua +' }, rows: {} })).changes, ['a1:950']);
  assert.deepEqual(summary(run([{ product: 'Classic', color: 'Дуб Сорія сірий', price: '650' }], { products: {}, rows: { 1: 'new' } })).fresh, ['Egger Classic|Дуб Сорія сірий']);
  assert.deepEqual(summary(run([{ product: 'Classic', color: 'Дуб Сорія сірий', price: '650' }], { products: {}, rows: { 1: ['c2'] } })).changes, ['c2:650']);
});

test('doors: glass picks the variation, a model price for different ones is a question', () => {
  const door = { brand: 'Korfad', category: 'interior', product: 'Aliano АL-03' /* Cyrillic А */, color: 'Білий мат' };
  assert.deepEqual(summary(run([{ ...door, glass: 'сатин білий', price: '5200' }])).changes, ['d1:5200']);
  assert.deepEqual(summary(run([{ ...door, price: '5200' }])).ask, [1]);
  const glass = [{ ...door, glass: 'сатин врізний', price: '4800' }, { ...door, color: 'Графіт', glass: 'сатин врізний', price: '4800' }];
  const asked = run(glass);
  assert.deepEqual(summary(asked), none, 'an unknown glass is never a silent copy');
  const [question] = asked.askDetails;
  assert.deepEqual([asked.askDetails.length, question.rows, question.products, question.options.map((o) => o.value)], [1, 2, ['ALIANO AL-03'], ['Сатин білий', 'Чорне скло']]);
  const key = question.keys['ALIANO AL-03'], answer = (value) => ({ [key]: { answer: value, text: '' } });
  const merged = run(glass, { products: {}, rows: {}, details: answer('Сатин білий') });
  assert.deepEqual([summary(merged).changes, merged.fresh.map((r) => [r.color, r.glass])], [['d1:4800'], [['Графіт', 'Сатин білий']]]);
  assert.equal(run(glass, { products: {}, rows: {}, details: answer('new') }).fresh.length, 2);
  const memory = { korfad: undefined, [key.split('|')[0]]: { brand: 'Korfad', products: {}, details: answer('Сатин білий'), skip: [{ product: 'Invisio', reason: 'ціна за блок' }] } };
  const next = run([...glass, { ...door, product: 'INVISIO IN-02', price: '14990' }], undefined, memory);
  assert.equal(next.remembered[0].rows, 2, 'an old answer is visible in the plan');
  assert.deepEqual([summary(next).changes, next.askDetails.length, next.skippedBy[0].rows, next.errors.length], [['d1:4800'], 0, 1, 0]);
  assert.deepEqual(summary(run([{ ...door, color: 'Графіт', glass: 'чорне скло', price: '5900' }])).fresh, ['ALIANO AL-03|Графіт'], 'a glass this model has needs no question');
});

test('no photo: waits; written prices are not repeated; a sharp fall is confirmed', () => {
  const rows = [{ product: 'Classic', color: 'Ясен', price: '800', photo: undefined }, { product: 'Classic', color: 'Дуб Сорія', price: '500' }];
  const plan = run(rows);
  assert.deepEqual([plan.fresh.length, plan.waiting.length, plan.changes.length, plan.big], [0, 1, 1, 1]);
  assert.deepEqual([run([{ ...rows[1], price: '520' }]).big, run([{ ...rows[1], price: '770' }]).big], [0, 0]);
  const later = run([{ ...rows[0], photo: 'media:5' }, rows[1]], undefined, {}, true);
  assert.deepEqual([later.fresh.length, later.changes.length, later.big], [1, 0, 0]);
});

test('the person takes some goods and refuses others', () => {
  const rows = [{ product: 'Classic', price: '650' }, { product: 'Classic', color: 'Ясен', price: '640' }, { product: 'Classic', color: 'Клен', price: '640' }].map((row, i) => ({ n: i + 1, brand: 'Egger', category: 'laminate', photo: `https://x.ua/${i}.jpg`, ...row }));
  const decisions = { products: {}, rows: {}, hide: ['a1'] }, plan = () => planCatalog(rows, SITE, decisions), pick = (answer, ...choices) => choose(plan(), rows, SITE, decisions, choices, answer);
  assert.deepEqual([summary(plan()).changes, summary(plan()).fresh.length, plan().hide.length], [['c1:650', 'c2:650'], 2, 1]);
  assert.equal(pick('skip', { what: 'prices', color: 'Бук' }), 1);
  assert.equal(pick('only', { what: 'new', color: 'ясен' }), 1);
  assert.deepEqual([summary(plan()).changes, summary(plan()).fresh, plan().kept], [['c1:650'], ['Egger Classic|Ясен'], 1]);
  assert.equal(pick('only', { what: 'new', color: 'Дуб' }), 0);
  assert.equal(plan().fresh.length, 1, 'a wrong name refuses nothing');
  assert.equal(pick('include', { what: 'all', product: 'Classic' }), 2);
  assert.equal(pick('skip', { what: 'hide' }), 1);
  rows.push({ n: 4, brand: 'Egger', product: 'Classic', color: 'Дуб Сорія сірий', price: '700' });
  assert.equal(plan().unanswered.length, 1);
  assert.equal(pick('skip', { what: 'new', color: 'сірий' }), 1, 'refused without answering the question');
  assert.deepEqual([plan().unanswered.length, plan().askDetails.length], [0, 0]);
  assert.deepEqual([summary(plan()).changes.length, plan().fresh.length, plan().hide.length], [2, 2, 0]);
  assert.deepEqual(findGoods(SITE, { brand: 'Egger', product: 'Classic' }).map((row) => row.key), ['c1', 'c2'], 'not Classic Aqua');
  assert.deepEqual(findGoods(SITE, { product: 'AL-03', glass: 'чорне' }).map((row) => row.key), ['d2']);
  assert.equal(findGoods(SITE, { brand: 'Немає', product: 'Classic' }).length, 0);
});

test('weak spots of a whole catalog', () => {
  const many = Array.from({ length: 12 }, (_, i) => site(`m${i}`, 'Egger Big', `Колір ${i}`, 1000));
  const rows = (ratio, count = 12) => many.slice(0, count).map((row, i) => ({ n: i + 1, brand: 'Egger', product: 'Big', color: row.color, price: String(1000 * ratio + (ratio === 1.1 ? i * 5 : 0)) }));
  const warn = (list, goods = many) => planCatalog(list, goods).warnings.join('\n');
  assert.match(warn(rows(0.88)), /той самий відсоток \(-12%\)/);
  assert.match(warn(rows(1.1)), /в один бік/);
  assert.equal(warn(rows(1)), '');
  assert.match(warn(rows(1, 11)), /1 варіантів лишаться зі старою ціною/);
  assert.match(warn([{ n: 1, brand: 'Egger', product: 'Big', color: 'Клен', category: 'laminate', price: '2500' }]), /не схожою на сусідні/);
  assert.match(warn([{ n: 1, brand: 'Eger', product: 'X', color: 'Y', category: 'laminate', price: '1000' }]), /Бренду ще немає/);
  const hidden = planCatalog(rows(1), many.map((row) => ({ ...row, active: false })));
  assert.deepEqual([hidden.hidden.length, /приховані на сайті/.test(hidden.warnings.join())], [12, true]);
  const sizes = [site('s1', 'Door', 'Білий', 5000, { width: '600', category: 'dveri-mizhkimnatni' }), site('s2', 'Door', 'Білий', 5000, { width: '900', category: 'dveri-mizhkimnatni' })];
  assert.match(warn([{ n: 1, brand: 'Egger', product: 'Door', color: 'Білий', price: '5100' }], sizes), /різниться ширина[\s\S]*коробки/);
});

test('door accessories: a line of the catalog prices all its colours, unclear is a question', () => {
  const part = (key, kind, name, value) => ({ key, brand: 'Korfad', kind, name, price: String(value) });
  const PARTS = [part('w1', 'Лиштва', 'Лиштва плоска МДФ ТЕЛЕСКОП 70х10х2150, крило 30 мм, PP, Венге, 1 шт.', 446), part('w2', 'Лиштва', 'Лиштва плоска МДФ ТЕЛЕСКОП 70х10х2150, крило 30 мм, PP, Дуб браш, 1 шт.', 446),
    part('w3', 'Лиштва', 'Лиштва плоска МДФ ТЕЛЕСКОП 70х10х2150, крило 30 мм, Super PET, Super PET чорний, 1 шт.', 455), part('s1', 'Лиштва', 'Лиштва плоска МДФ 120х10х2200, PP, Венге, 1 комплект (2,5 шт.)', 2800), part('s2', 'Лиштва', 'Лиштва плоска МДФ 120х10х2200, PP, Венге, 1 шт.', 1105),
    part('x1', 'Коробка', 'Коробка МДФ 80х40х2070, PP, Венге, 1 шт. Розпродаж', 700), part('f1', 'Коробка', 'Коробка МДФ 90х38х2070 мм, PP, Венге, 1 шт.', 825), part('f2', 'Коробка', 'Коробка сендвіч 90х38х2070 мм, PP, Венге, 1 шт.', 999)];
  const plan = (rows, decisions, memory) => planCatalog(rows.map((row, i) => ({ n: i + 1, brand: 'KORFAD', type: 'PP', price: '500', ...row })), SITE, { products: {}, rows: {}, ...decisions }, memory, false, PARTS);
  const changed = (result) => result.accessories.changes.map((row) => `${row.key}:${row.to}`);
  const casing = { accessory: 'Лиштва', product: 'Лиштва плоска МДФ телескоп 70*10*2150 крило 30 мм' };
  assert.deepEqual(changed(plan([casing])), ['w1:500', 'w2:500']);
  assert.deepEqual(changed(plan([{ ...casing, type: 'Супер', color: 'x' }])), []);
  const colors = plan([{ ...casing, color: 'венге|Клен' }]);
  assert.deepEqual([changed(colors), colors.accessories.missing[0].reason], [['w1:500'], 'немає такого кольору']);
  const set = { accessory: 'Наличник', product: 'Лиштва плоска МДФ 120х10х2200' };
  assert.deepEqual([changed(plan([set])), plan([set]).accessories.ask[0].options.length], [[], 2], 'a piece or a set is asked');
  assert.deepEqual(changed(plan([{ ...set, product: `${set.product}, комплект 2,5 шт.`, price: '3000' }])), ['s1:3000']);
  assert.equal(plan([{ accessory: 'Коробка', product: 'Коробка МДФ 80х40х2070' }]).accessories.ask[0].reason, 'line', 'a sale price is not overwritten unasked');
  assert.deepEqual(changed(plan([{ accessory: 'Коробка', product: 'Коробка МДФ 80х40х2070, 1 шт. Розпродаж' }])), ['x1:500']);
  const frame = { accessory: 'Коробка', product: 'Коробка 90х38х2070', price: '900' }, [question] = plan([frame]).accessories.ask;
  const answer = { [question.key]: { lines: [question.options[1].line], text: 'коробка — сендвіч' } };
  assert.deepEqual(changed(plan([frame], { accessories: answer })), ['f2:900']);
  const next = plan([frame], {}, { korfad: undefined, [question.key.split('|')[0]]: { brand: 'Korfad', skip: [], products: {}, details: {}, accessories: answer } });
  assert.deepEqual([changed(next), next.remembered[0].text], [['f2:900'], 'коробка — сендвіч']);
  assert.deepEqual([changed(plan([casing, { ...casing, price: '510' }])), plan([casing, { ...casing, price: '510' }]).accessories.errors.length], [[], 2], 'two prices: neither');
  const decisions = { products: {}, rows: {} }, all = plan([casing]);
  assert.equal(choose(all, [], SITE, decisions, [{ what: 'accessories', color: 'Дуб браш' }], 'skip', PARTS), 1);
  assert.deepEqual(changed(plan([casing], decisions)), ['w1:500']);
  assert.equal(choose(plan([casing], decisions), [], SITE, decisions, [{ what: 'accessories' }], 'include', PARTS), 1);
  assert.notEqual(plan([casing]).digest, plan([{ ...casing, price: '501' }]).digest);
});

test('new goods, repeats, Kronospan, broken rows', () => {
  const plan = run([{ product: 'Kingsize', color: 'Ясен', price: '800' }, { product: 'Kingsize', color: 'ясен', price: '820' }, { brand: 'Kronospan', product: 'Castello', color: 'Дуб', price: '500' }, { product: 'Large', color: 'Дуб', price: 'за запитом' },
    { product: 'Medium', price: '800' }, { product: 'Classic', color: 'Дуб Сорія', price: '650' }, { product: 'Classic', color: 'Дуб Сорія', price: '680' }]);
  assert.deepEqual(summary(plan), { ...none, errors: 5 }, 'two prices for one thing: neither is written');
  assert.equal(run([{ product: 'Kingsize', color: 'Ясен', price: '800' }, { product: 'Kingsize', color: 'ясен', price: '800' }]).repeated, 1);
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
