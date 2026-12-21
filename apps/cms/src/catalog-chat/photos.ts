import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

/**
 * Photos for a catalog. Claude's chat cannot pass files to a connector, so the person drops an archive or loose
 * pictures on the catalog's page in the admin; they wait in a temporary folder, the chat looks at them and says which goods they belong to. Only
 * photos that were matched get into the media library.
 */
const ROOT = path.join(tmpdir(), 'catalog-photos');
const KEEP_DAYS = 7, MAX_FILE = 30 * 1024 * 1024, MAX_FILES = 1000, MAX_TOTAL = 700 * 1024 * 1024, SIDE = 2400;

type Photo = { n: number; name: string; file: string; width: number; height: number; size: number; hash: string; media?: number };
type Box = { photos: Photo[] };

export function photoBox(strapi: any) {
  const store = (id: string) => strapi.store({ type: 'api', name: 'catalog-chat', key: `photos-${id}` });
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => { const next = queue.then(work); queue = next.catch(() => undefined); return next; };
  const load = async (id: string): Promise<Box> => (await store(id).get()) ?? { photos: [] };
  const fileOf = (id: string, photo: Photo) => path.join(ROOT, id, photo.file);

  const sweep = async () => {
    for (const old of await readdir(ROOT).catch(() => [] as string[])) {
      const age = Date.now() - ((await stat(path.join(ROOT, old)).catch(() => null))?.mtimeMs ?? Date.now());
      if (age > KEEP_DAYS * 24 * 60 * 60 * 1000) await rm(path.join(ROOT, old), { recursive: true, force: true });
    }
  };
  async function receive(id: string, name: string, upload: { filepath: string; size: number }): Promise<'new' | 'repeated'> {
    if (upload.size > MAX_FILE) throw new Error('файл більший за 30 МБ');
    const data = await readFile(upload.filepath), hash = createHash('sha256').update(data).digest('base64url');
    // Known already, and its file is still here: after a restart the same archive may be sent again.
    const same = (photo: Photo) => photo.hash === hash, here = async (photo?: Photo) => !!photo && !!await stat(fileOf(id, photo)).catch(() => null);
    // One picture under two names: both may help to find its goods.
    const title = name.replace(/[\u0000-\u001f]/g, '').slice(-200);
    const repeated = async (box: Box, photo: Photo) => {
      if (!photo.name.split(' = ').includes(title) && photo.name.length < 600) { photo.name += ` = ${title}`; await store(id).set({ value: box }); }
      return 'repeated' as const;
    };
    const early = await inTurn(async () => { const box = await load(id), photo = box.photos.find(same); return await here(photo) ? repeated(box, photo!) : null; });
    if (early) return early;
    // Drawn anew: turned as it was shot, without the camera's notes, and never larger than the site needs.
    const source = sharp(data, { limitInputPixels: 100_000_000 }), { format } = await source.metadata().catch(() => { throw new Error('файл не читається як фото'); });
    if (!format || format === 'svg' || format === 'pdf') throw new Error('це не фото');
    const type = format === 'png' || format === 'webp' ? format : 'jpeg';
    const ready = await source.rotate().resize({ width: SIDE, height: SIDE, fit: 'inside', withoutEnlargement: true }).toFormat(type, type === 'png' ? {} : { quality: 90 }).toBuffer({ resolveWithObject: true });
    return inTurn(async () => {
      const box = await load(id), known = box.photos.find(same);
      if (await here(known)) return repeated(box, known!);
      if (box.photos.length >= MAX_FILES || box.photos.reduce((sum, photo) => sum + photo.size, 0) + ready.info.size > MAX_TOTAL) throw new Error('забагато фото для одного каталогу');
      if (!box.photos.length) await sweep();
      const n = known?.n ?? Math.max(0, ...box.photos.map((photo) => photo.n)) + 1, file = `${n}.${type === 'jpeg' ? 'jpg' : type}`;
      await mkdir(path.join(ROOT, id), { recursive: true });
      await writeFile(path.join(ROOT, id, file), ready.data);
      if (!known) box.photos.push({ n, name: title, file, width: ready.info.width, height: ready.info.height, size: ready.info.size, hash });
      await store(id).set({ value: box });
      return 'new';
    });
  }

  const list = async (id: string) => (await load(id)).photos;
  const one = async (id: string, n: number) => {
    const photo = (await list(id)).find((item) => item.n === n);
    if (!photo) throw new Error(`Немає фото ${n}`);
    return photo;
  };
  const gone = () => { throw new Error('Фото вже немає на сервері (після оновлення сайту вони зникають). Завантажте той самий архів ще раз.'); };
  /** Small copies for the chat to look at. */
  const view = async (id: string, numbers: number[]) => Promise.all(numbers.map(async (n) => {
    const photo = await one(id, n);
    return { n, name: photo.name, data: (await sharp(fileOf(id, photo)).resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 72 }).toBuffer().catch(gone))!.toString('base64') };
  }));
  /** Puts a matched photo into the media library, once however many goods it serves. */
  const take = (id: string, n: number, title: string) => inTurn(async () => {
    const photo = await one(id, n);
    if (photo.media && await strapi.db.query('plugin::upload.file').findOne({ where: { id: photo.media }, select: ['id'] })) return photo.media;
    const filepath = fileOf(id, photo), extension = path.extname(photo.file), name = `${title.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 120)}${extension}`;
    const { size } = (await stat(filepath).catch(gone))!;
    const [saved] = await strapi.plugin('upload').service('upload').upload({ data: { fileInfo: { name, alternativeText: title } },
      files: { filepath, originalFilename: name, mimetype: `image/${extension === '.jpg' ? 'jpeg' : extension.slice(1)}`, size } });
    const box = await load(id);
    box.photos.find((item) => item.n === n)!.media = saved.id;
    await store(id).set({ value: box });
    return saved.id as number;
  });

  return { receive, list, view, take };
}
