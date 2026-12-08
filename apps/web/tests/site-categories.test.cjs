const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loader } = require('./load-ts.cjs');
const load = loader({ '@/lib/client': { mediaUrl: url => url } });
const { siteCategories, flatSubcategories } = load(path.join(__dirname, '../src/lib/catalog/categories.ts'));

const item = (slug, name, parent, productCount = 0) => ({ documentId: slug, slug, name, parent: parent ? { documentId: parent } : null, productCount });
const tree = siteCategories([
  item('dveri', 'Двері'), item('dveri-mizhkimnatni', 'Міжкімнатні', 'dveri', 163), item('dveri-nakladky-na-vkhidni-dveri', 'Накладки', 'dveri', 5),
  item('pidloha', 'Підлога'), item('pidloha-kovrolin', 'Ковролін', 'pidloha', 22), item('pidloha-linoleum', 'Лінолеум', 'pidloha', 12),
  item('pidloha-laminat', 'Ламінат', 'pidloha', 68), item('pidloha-pidlozhka', 'Підложка', 'pidloha', 2),
  item('komplektuiuchi', 'Комплектуючі'), item('furnitura-korobka', 'Коробка', 'komplektuiuchi', 9),
]);

test('hidden branches are out, carpet is last whatever its size', () => {
  const names = slug => flatSubcategories(tree, tree.find(category => category.slug === slug)).map(category => category.name);
  assert.deepEqual(names('dveri'), ['Міжкімнатні']);
  assert.deepEqual(names('pidloha'), ['Ламінат', 'Лінолеум', 'Ковролін']);
  assert.ok(!tree.some(category => ['komplektuiuchi', 'furnitura-korobka'].includes(category.slug)));
});
