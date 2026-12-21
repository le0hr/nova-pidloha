const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loader } = require('./load-ts.cjs');

const { viberHref, telegramHref, internationalPhone } = loader()(path.join(__dirname, '../src/lib/messengers.ts'));

test('phones in any common spelling become one international number', () => {
  for (const value of ['+380636303131', '380636303131', '063 630 31 31', '+38 (063) 630-31-31']) assert.equal(internationalPhone(value), '+380636303131');
  assert.equal(internationalPhone('nova_pidloha'), undefined);
  assert.equal(internationalPhone('12345'), undefined);
});

test('Viber: empty field → the main phone; a number or a ready link from the CMS', () => {
  assert.equal(viberHref('', '+380636303131'), 'viber://chat?number=%2B380636303131');
  assert.equal(viberHref(null, '063 630 31 31'), 'viber://chat?number=%2B380636303131');
  assert.equal(viberHref('0731365285', '+380636303131'), 'viber://chat?number=%2B380731365285');
  assert.equal(viberHref('viber://pa?chatURI=nova', undefined), 'viber://pa?chatURI=nova');
  assert.equal(viberHref('', undefined), undefined);
  assert.equal(viberHref('просто текст', undefined), undefined);
});

test('Telegram: empty field → the main phone; a nick, a t.me address or a link from the CMS', () => {
  assert.equal(telegramHref(undefined, '+380636303131'), 'https://t.me/+380636303131');
  assert.equal(telegramHref('@nova_pidloha', '+380636303131'), 'https://t.me/nova_pidloha');
  assert.equal(telegramHref('nova_pidloha'), 'https://t.me/nova_pidloha');
  assert.equal(telegramHref('t.me/nova_pidloha'), 'https://t.me/nova_pidloha');
  assert.equal(telegramHref('https://t.me/+AbCdEf'), 'https://t.me/+AbCdEf');
  assert.equal(telegramHref('@no'), undefined);
});
