const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const sharp = require('sharp');
const { photoBox } = require('../dist/src/catalog-chat/photos.js');

test('photos of a catalog: repeated, broken, turned, taken once', async (t) => {
  const kept = new Map(), uploads = [], folder = mkdtempSync(path.join(tmpdir(), 'photos-test-')), id = randomUUID();
  t.after(() => { rmSync(folder, { recursive: true, force: true }); rmSync(path.join(tmpdir(), 'catalog-photos', id), { recursive: true, force: true }); });
  const box = photoBox({
    store: ({ key }) => ({ get: async () => structuredClone(kept.get(key) ?? null), set: async ({ value }) => { kept.set(key, structuredClone(value)); } }),
    db: { query: () => ({ findOne: async ({ where }) => uploads[where.id - 1] ?? null }) },
    plugin: () => ({ service: () => ({ upload: async ({ files }) => { uploads.push({ id: uploads.length + 1, ...files }); return [uploads.at(-1)]; } }) }),
  });
  const send = (name, data) => { const filepath = path.join(folder, randomUUID()); writeFileSync(filepath, data); return box.receive(id, name, { filepath, size: data.length }); };
  const picture = (background, orientation) => sharp({ create: { width: 300, height: 200, channels: 3, background } }).withMetadata({ orientation }).jpeg().toBuffer();
  const white = await picture('#fff', 1);

  // Sent together, as the page does.
  assert.deepEqual((await Promise.all([send('alaska.jpg', white), send('IMG_1.jpg', white), send('grafit.jpg', await picture('#333', 6))])).sort(), ['new', 'new', 'repeated']);
  await assert.rejects(send('broken.jpg', Buffer.from('not a picture')), /не читається/);
  const photos = await box.list(id), both = photos.find(({ name }) => name.includes('alaska')), turned = photos.find(({ name }) => name === 'grafit.jpg');
  assert.match(both.name, /IMG_1/);
  assert.deepEqual([turned.width, turned.height], [200, 300]);
  assert.equal((await box.view(id, [turned.n]))[0].name, 'grafit.jpg');

  assert.equal(await box.take(id, both.n, 'Двері аляска'), await box.take(id, both.n, 'Двері аляска'));
  assert.equal(uploads.length, 1);
  await assert.rejects(box.take(id, 99, 'x'), /Немає фото 99/);
});
