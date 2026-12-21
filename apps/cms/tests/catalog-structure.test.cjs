const assert = require('node:assert/strict');
const test = require('node:test');
const { planCatalog } = require('../dist/src/catalog-chat/match');
const { propose, emptyProposal } = require('../dist/src/catalog-chat/structure');
const { alike, tokens } = require('../dist/src/catalog-chat/text');

const SITE = {
  categories: [
    { name: 'Двері', slug: 'dveri', parent: '' }, { name: 'Міжкімнатні', slug: 'dveri-mizhkimnatni', parent: 'dveri' }, { name: 'Вхідні', slug: 'dveri-vhidni', parent: 'dveri' },
    { name: 'Підлога', slug: 'pidloha', parent: '' }, { name: 'Ламінат', slug: 'pidloha-laminat', parent: 'pidloha' }, { name: 'Фурнітура', slug: 'furnitura', parent: '' },
  ],
  groups: [
    { name: 'Колір', slug: 'kolir', type: 'select', categories: ['dveri'], values: [{ name: 'Білий', goods: 9 }, { name: 'Сірий', goods: 5 }, { name: 'Кремовий / бежевий', goods: 2 }] },
    { name: 'Колір', slug: 'колір', type: 'select', categories: ['furnitura'], values: [{ name: 'Білий', goods: 3 }] },
    { name: 'Тип дверей', slug: 'typ-dverei', type: 'select', categories: ['dveri-vhidni'], values: [{ name: 'Квартирні', goods: 3 }, { name: 'Розсувні', goods: 0 }] },
    { name: 'Скло / вставка', slug: 'sklo', type: 'select', categories: ['dveri'], values: [{ name: 'Сатин', goods: 4 }] },
  ],
  names: { type: ['PP', 'Super PET'], glass: ['Сатин білий', 'Глухе'], edge: ['Звичайна'], side: [], color: { pp: ['Білий мат', 'Графіт'], superpet: ['Super PET аляска'], pvc: ['Венге'] } },
  rules: [], products: ['ALIANO AL-03'],
};
const ask = (input, proposal = emptyProposal(), catalog = []) => { const verdicts = propose(proposal, input, SITE, catalog); return { proposal, states: verdicts.map((item) => `${item.name}:${item.state}`) }; };

test('names are compared loosely', () => {
  for (const [a, b] of [['Графит', 'Графіт'], ['Сіра', 'Сірий'], ['Шумоізоляцiя', 'Шумоізоляція'], ['Розсувна', 'Розсувні'], ['Дуб сонома', 'Дуб Сонома']]) assert.ok(alike(tokens(a), tokens(b)), `${a} ~ ${b}`);
  for (const [a, b] of [['Сірий', 'Білий'], ['Дуб браш', 'Дуб грей'], ['Скло', 'Сатин'], ['Tucker OAK 85236', 'Tucker OAK Greige 85296 Herringbone']]) assert.ok(!alike(tokens(a), tokens(b)), `${a} ≠ ${b}`);
});

test('a new category or filter is never a copy', () => {
  assert.deepEqual(ask({ categories: [{ name: 'Паркет', parent: 'Підлога' }, { name: 'ламінат', parent: 'pidloha' }, { name: 'Розсувні', parent: 'Двері' }, { name: 'Плитка', parent: 'Стіни' }] }).states,
    ['Паркет:new', 'ламінат:exists', 'Розсувні:similar', 'Плитка:error'], 'a category named as a value of a door filter is a question');
  const { proposal, states } = ask({ groups: [{ name: 'колір', categories: ['Міжкімнатні'] }, { name: 'Колір', categories: ['Ламінат'] }, { name: 'Скло', categories: ['dveri-vhidni'] }, { name: 'Шумоізоляція', categories: ['Міжкімнатні', 'Вхідні'] }] });
  assert.deepEqual(states, ['колір:exists', 'Колір:new', 'Скло:similar', 'Шумоізоляція:new'], 'a filter of the parent is seen in its children; floors get their own');
  assert.deepEqual(proposal.groups.map((group) => `${group.slug}:${group.categories.join('+')}`), ['kolir-2:pidloha-laminat', 'shumoizoliatsiia:dveri-mizhkimnatni+dveri-vhidni']);
  assert.deepEqual(ask({ groups: [{ name: 'Шумоiзоляцiя', categories: ['Вхідні'] }, { name: 'Шумоізоляція дверей', categories: ['Вхідні'] }] }, proposal).states, ['Шумоiзоляцiя:exists', 'Шумоізоляція дверей:similar']);
  assert.deepEqual(ask({ groups: [{ name: 'Шумоізоляція дверей', categories: ['Вхідні'] }], confirmed: ['шумоізоляція дверей'] }, proposal).states, ['Шумоізоляція дверей:new']);
  assert.deepEqual(ask({ groups: [{ name: 'Тип дверей', categories: ['Міжкімнатні'] }] }).proposal.groups, [{ name: 'Тип дверей', slug: 'typ-dverei', categories: ['dveri-mizhkimnatni'], existing: true }]);
});

test('values: the same is reused, similar asked, the goods named', () => {
  const { proposal, states } = ask({ filters: [
    { group: 'Колір', value: 'Білий', products: ['ALIANO AL-03'] }, { group: 'kolir', value: 'білий', products: ['ALIANO AL-03'] }, { group: 'kolir', value: 'Сіра', field: 'color', match: 'Сіра модрина' },
    { group: 'kolir', value: 'Теракотовий', field: 'color', match: 'Теракота' }, { group: 'kolir', value: 'Кремовий / бежевий', field: 'colour', match: 'x' }, { group: 'sklo', value: 'Рифлене', products: ['Нова модель', 'Інша'] },
  ] }, emptyProposal(), ['Нова модель']);
  assert.deepEqual(states, ['Колір: Білий:error', 'ALIANO AL-03:exists', 'kolir: Сіра:similar', 'kolir: Теракотовий:new', 'kolir: Кремовий / бежевий:error', 'Нова модель:new', 'Інша:error']);
  assert.deepEqual(proposal.links, [{ product: 'ALIANO AL-03', group: 'kolir', value: 'Білий' }]);
  assert.deepEqual(proposal.rules, [{ group: 'kolir', field: 'color', value: 'Теракота', to: 'Теракотовий' }, { group: 'sklo', field: 'product', value: 'Нова модель', to: 'Рифлене' }]);
  assert.deepEqual(ask({ remove: ['Теракотовий'] }, proposal).proposal.rules.map((rule) => rule.to), ['Рифлене']);
});

const door = (key, color, more = {}) => ({ key, productId: 'p-al', product: 'ALIANO AL-03', brand: 'Korfad', category: 'dveri-mizhkimnatni', active: true, price: '5000', type: 'PP', color,
  glass: 'Сатин білий', edge: '', side: '', width: '', height: '', sku: '', code: '', roll: '', board: '', ...more });
const GOODS = [door('d1', 'Білий мат'), door('d2', 'Графіт')];
const plan = (rows, decisions = { products: {}, rows: {} }, structure = SITE) => planCatalog(rows.map((row, n) => ({ n: n + 1, brand: 'Korfad', price: '6000', photo: 'https://x.ua/1.jpg', category: 'interior', ...row })), GOODS, decisions, {}, false, [], structure);

test('names of new goods: as on the site, similar asked, new listed; filters they miss', () => {
  const first = plan([
    { product: 'Deco DLP-01', type: 'pp', color: 'білий МАТ', glass: 'сатин білий' },
    { product: 'Deco DLP-01', type: 'PP', color: 'Графит', glass: 'Глухе' },
    { product: 'Deco DLP-01', type: 'PP', color: 'Теракота', glass: 'Рифлене' },
    { product: 'Deco DLP-01', type: 'Super PET', color: 'Super PET теракота', glass: 'Глухе' },
    { product: 'Deco DLP-01', type: 'Super PET', color: 'Венгє', glass: 'Глухе' },
  ]);
  assert.deepEqual(first.fresh.map((row) => [row.type, row.color, row.glass, row.categorySlug].join('|')), ['PP|Білий мат|Сатин білий|dveri-mizhkimnatni', 'PP|Теракота|Рифлене|dveri-mizhkimnatni', 'Super PET|Super PET теракота|Глухе|dveri-mizhkimnatni']);
  assert.deepEqual(first.askDetails.map((item) => `${item.field}:${item.value}:${item.options.map((option) => option.value)}`), ['колір (нова назва):Графит:Графіт', 'колір (нова назва):Венгє:Венге']);
  assert.deepEqual(first.structure.names.map((item) => `${item.field}:${item.value}:${item.covering ?? ''}`), ['колір:Теракота:PP', 'скло:Рифлене:', 'колір:Super PET теракота:Super PET']);
  assert.deepEqual(first.structure.missing.map((item) => `${item.group}:${item.value}:${item.rows}`), ['kolir:Теракота:1', 'sklo:Рифлене:1', 'kolir:Super PET теракота:1']);
  assert.match(first.warnings.join(' '), /без значення у фільтрі/);

  const answered = plan([{ product: 'Deco DLP-01', type: 'PP', color: 'Графит', glass: 'Глухе' }], { products: {}, rows: {}, details: { [first.askDetails[0].keys['Deco DLP-01']]: { answer: 'Графіт', text: '' } } });
  assert.deepEqual(answered.fresh.map((row) => row.color), ['Графіт']);
  const written = planCatalog([{ n: 1, brand: 'Korfad', category: 'interior', product: 'Deco DLP-01', type: 'PP', color: 'Графит', glass: 'Глухе', price: '6000', photo: 'https://x.ua/1.jpg' }],
    [...GOODS, door('n1', 'Графіт', { productId: 'p-deco', product: 'Deco DLP-01', glass: 'Глухе', price: '6000' })], { products: {}, rows: {}, details: { [first.askDetails[0].keys['Deco DLP-01']]: { answer: 'Графіт', text: '' } } }, {}, true, [], SITE);
  assert.deepEqual([written.fresh.length, written.waiting.length, written.same], [0, 0, 1], 'a written variant is not offered again');

  const proposal = emptyProposal();
  propose(proposal, { filters: [{ group: 'kolir', value: 'Кремовий / бежевий', field: 'color', match: 'теракота' }, { group: 'sklo', value: 'Рифлене', field: 'glass', match: 'Рифлене' }] }, SITE, []);
  const ruled = plan([{ product: 'Deco DLP-01', type: 'PP', color: 'Теракота', glass: 'Рифлене' }], { products: {}, rows: {}, structure: proposal });
  assert.deepEqual(ruled.structure.missing, []);
  assert.deepEqual(ruled.structure.values.map((item) => `${item.groupName}:${item.name}:${item.models}`), ['Скло / вставка:Рифлене:1'], 'an existing value is not new');
  assert.notEqual(ruled.digest, plan([{ product: 'Deco DLP-01', type: 'PP', color: 'Теракота', glass: 'Рифлене' }]).digest, 'a rule changes what is agreed to');
});

test('a new category takes its goods; filters for goods of the site', () => {
  const proposal = emptyProposal();
  propose(proposal, { categories: [{ name: 'Паркет', parent: 'Підлога' }], groups: [{ name: 'Порода', categories: ['Паркет'] }], filters: [{ group: 'Порода', value: 'Дуб', field: 'product', match: 'Barlinek Pure' }, { group: 'typ-dverei', value: 'Розсувні', products: ['ALIANO AL-03'] }] }, SITE, ['Barlinek Pure']);
  const result = plan([{ product: 'Barlinek Pure', brand: 'Barlinek', category: 'Паркет', color: 'Дуб натуральний', price: '1800' }, { product: 'Other', category: 'Плитка', color: 'x' }], { products: {}, rows: {}, structure: proposal });
  assert.deepEqual(result.fresh.map((row) => `${row.productName}|${row.categorySlug}|${row.type}`), ['Barlinek Pure|pidloha-parket|Паркет']);
  assert.match(result.errors[0].text, /без категорії/);
  assert.deepEqual(result.structure.values.map((item) => `${item.group}:${item.name}`), ['poroda:Дуб']);
  assert.deepEqual(result.structure.links.map((item) => `${item.productId}:${item.value}`), ['p-al:Розсувні']);
  assert.match(result.warnings.join(' '), /меню шапки/);
  const after = planCatalog([], GOODS, { products: {}, rows: {}, structure: proposal }, {}, true, [], SITE).structure;
  assert.deepEqual([after.categories, after.groups, after.rules, after.links].map((items) => items.length), [0, 0, 0, 0], 'once written, nothing is offered again');
  const parquet = { ...SITE, categories: [...SITE.categories, { name: 'Паркет', slug: 'pidloha-parket', parent: 'pidloha' }], names: { ...SITE.names, type: [...SITE.names.type, 'Паркет'], color: { ...SITE.names.color, паркет: ['Дуб димчатий'] } } };
  const row = { product: 'Barlinek Pure', brand: 'Barlinek', category: 'Паркет', color: 'Дуб димчастий', price: '1900' }, asked = plan([row], undefined, parquet);
  assert.deepEqual(asked.askDetails.map((item) => item.options[0].value), ['Дуб димчатий']);
  const decided = { products: {}, rows: {}, details: { [asked.askDetails[0].keys['Barlinek Pure']]: { answer: 'Дуб димчатий', text: '' } } };
  const again = planCatalog([{ n: 1, photo: 'https://x.ua/1.jpg', ...row }], [{ ...door('w1', 'Дуб димчатий'), productId: 'p-b', product: 'Barlinek Pure', brand: 'Barlinek', category: 'pidloha-parket', type: 'Паркет', glass: '', price: '1900' }], decided, {}, true, [], parquet);
  assert.deepEqual([again.fresh.length, again.same], [0, 1], 'the written parquet colour is found again');
  assert.deepEqual(plan([{ product: 'x', color: 'y' }], undefined, null).structure.names, [], 'without the site structure nothing is compared');
});
