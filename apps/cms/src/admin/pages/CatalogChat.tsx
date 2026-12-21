import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box, Button, Flex, Typography } from '@strapi/design-system';
import { Layouts, Page, useFetchClient } from '@strapi/strapi/admin';
import { unzip, type Entry } from './unzip';

/** «Каталоги з чату»: supplier catalogs that Claude's chat prepared, with every change listed; how to connect the chat. Server: src/catalog-chat. */
type Status = 'draft' | 'running' | 'done' | 'failed' | 'undone';
type Similar = { key: string; name: string; price: string };
type NewGoods = { n: number; productName: string; color?: string; glass?: string; edge?: string; price?: string; photo?: string; productId?: string };
type Goods = { key: string; product: string; name: string; price: string };
type Plan = {
  warnings: string[]; remembered: { text: string; rows: number }[]; hide: Goods[]; show: Goods[]; kept: number;
  accessories: { changes: { key: string; name: string; from: string; to: string }[]; same: number; kept: number; ask: { id: string; kind: string; name: string; price: string; reason: 'line' | 'prices'; options: { line: string; label: string; price: string }[] }[]; missing: { n: number; name: string; price: string; reason: string }[]; errors: { n: number; text: string }[] };
  changes: { key: string; name: string; from: string; to: string }[]; same: number; skipped: number; big: number; digest: string;
  fresh: NewGoods[]; waiting: NewGoods[]; skippedBy: { product: string; reason: string; rows: number }[];
  askDetails: { id: string; field: string; value: string; products: string[]; rows: number; price: string; options: { value: string; price: string }[] }[];
  askProducts: { product: string; rows: number; similar: string[] }[]; askRows: { n: number; name: string; price: string; reason: string; similar: Similar[] }[];
  errors: { n: number; text: string }[]; untouched: { count: number; names: string[] };
  structure?: { categories: { name: string; parent: string }[]; groups: { name: string; categories: string[]; existing?: boolean }[]; rules: { field: string; value: string; to: string; group: string }[];
    values: { groupName: string; name: string; models: number }[]; links: { product: string; groupName: string; value: string }[];
    missing: { groupName: string; value: string; rows: number }[]; names: { field: string; value: string; covering?: string; rows: number }[] };
};
type Catalog = { id: string; title: string; by: string; at: string; status: Status; rows: number; error?: string; progress?: string; plan: Plan | null; pictures?: Record<string, string>; received?: number; result?: { at: string; by: string; prices: number; accessories: number; goods: number; hidden: number; shown: number; notes: string[] } };
type Overview = { url: string; connected: { id: number; name: string }[]; drafts: Omit<Catalog, 'plan'>[]; suppliers: { brand: string; entries: { id: string; text: string }[] }[] };
type Answer<T> = Partial<T> & { error?: string | { message?: string } };

const STATUS: Record<Status, string> = { draft: 'чекає на рішення', running: 'записується', done: 'записано', failed: 'зупинився', undone: 'скасовано' };
const SHOWN = 300;
const always = { validateStatus: () => true };
const date = (value: string) => new Date(value).toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' });
const percent = ({ from, to }: { from: string; to: string }) => (Number(from) > 0 ? Math.round((Number(to) / Number(from) - 1) * 100) : 100);
/** The same limits as in src/catalog-chat/match.ts. */
const sharp = (row: { from: string; to: string }) => !(Number(row.from) > 0) || Number(row.to) / Number(row.from) - 1 > 0.3 || 1 - Number(row.to) / Number(row.from) > 0.15;
const cell = { padding: '6px 16px 6px 0', textAlign: 'left' as const, verticalAlign: 'top' as const };

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <Box style={{ maxHeight: 420, overflow: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>{head.map((name) => <th key={name} style={cell}><Typography variant="sigma" textColor="neutral600">{name}</Typography></th>)}</tr></thead>
        <tbody>{rows.slice(0, SHOWN).map((row, index) => <tr key={index}>{row.map((value, at) => <td key={at} style={cell}><Typography>{value}</Typography></td>)}</tr>)}</tbody>
      </table>
      {rows.length > SHOWN && <Typography textColor="neutral600">Показано перші {SHOWN} з {rows.length}.</Typography>}
    </Box>
  );
}
const Card = ({ children }: { children: React.ReactNode }) => <Box background="neutral0" padding={6} hasRadius shadow="tableShadow"><Flex direction="column" alignItems="stretch" gap={4}>{children}</Flex></Box>;
const Title = ({ children }: { children: React.ReactNode }) => <Typography variant="delta" tag="h3">{children}</Typography>;

export default function CatalogChat() {
  const client = useFetchClient();
  const api = useRef(client);
  api.current = client; // changes on every render of the admin
  const [params, setParams] = useSearchParams();
  const id = params.get('id');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState('');
  const [unsent, setUnsent] = useState<string[]>([]);

  // The admin client gives no status for JSON answers: a failed one has `error`.
  const ask = useCallback(async <T,>(method: 'get' | 'post', path: string, body?: object): Promise<T | null> => {
    const url = `/catalog-chat${path}`;
    const { data } = await (method === 'get' ? api.current.get<Answer<T>>(url, always) : api.current.post<Answer<T>>(url, body ?? {}, always)).catch(() => ({ data: { error: 'Немає зв\'язку із сервером, оновіть сторінку' } as Answer<T> }));
    // A catalog has its own `error` text next to its `id`.
    if (data.error && !('id' in data)) { setError(typeof data.error === 'string' ? data.error : data.error.message || 'Помилка'); return null; }
    return data as T;
  }, []);
  const loadAll = useCallback(async () => { const data = await ask<Overview>('get', '/'); if (data) setOverview(data); }, [ask]);

  useEffect(() => { loadAll(); }, [loadAll]);
  useEffect(() => {
    setCatalog(null); setSure(false); setError(''); setDone(''); setUnsent([]);
    if (!id) return undefined;
    let current = true;
    ask<Catalog>('get', `/${id}`).then((data) => { if (current && data) setCatalog(data); });
    return () => { current = false; };
  }, [id, ask]);
  const status = catalog?.status;
  useEffect(() => {
    if (!id || status !== 'running') return undefined;
    const timer = setInterval(async () => { const data = await ask<Catalog>('get', `/${id}`); if (data) { setCatalog(data); if (data.status !== 'running') loadAll(); } }, 2500);
    return () => clearInterval(timer);
  }, [id, status, ask, loadAll]);

  const act = async (work: () => Promise<void>) => { setBusy(true); setError(''); setDone(''); try { await work(); } finally { setBusy(false); } };
  const apply = () => act(async () => { const data = await ask<Catalog>('post', `/${id}/apply`, { digest: catalog!.plan!.digest, big: sure, hide: sure }); if (data) setCatalog(data); loadAll(); });
  const undo = () => act(async () => {
    if (!window.confirm('Повернути попередні ціни, приховати додані цим каталогом товари й повернути ті, які він приховав?')) return;
    const data = await ask<Catalog & { undone: { prices: number; kept: number; hidden: number; returned: number } }>('post', `/${id}/undo`);
    if (!data) return;
    setCatalog(data); loadAll();
    setDone(`Повернуто цін: ${data.undone.prices}, приховано товарів: ${data.undone.hidden}, повернуто на сайт: ${data.undone.returned}.${data.undone.kept ? ` Не чіпали ${data.undone.kept}: їх потім змінили вручну.` : ''}`);
  });
  const disconnect = (user: { id: number; name: string }) => act(async () => { if (window.confirm(`Відключити чат користувача ${user.name}?`)) { await ask('post', `/disconnect/${user.id}`); await loadAll(); } });

  const forget = (brand: string, entry: { id: string; text: string }) => act(async () => { if (window.confirm(`Забути «${entry.text}»? Наступний каталог спитає про це знову.`)) { await ask('post', '/forget', { brand, id: entry.id }); await loadAll(); } });
  const addPhoto = (rows: number[], file: File) => act(async () => {
    const form = new FormData();
    form.append('files', file);
    const { data } = await api.current.post<{ id: number }[]>('/upload', form, always).catch(() => ({ data: null }));
    if (!Array.isArray(data) || !data[0]) { setError('Фото не завантажилося. Потрібен файл jpg, png або webp.'); return; }
    const next = await ask<Catalog>('post', `/${id}/photo`, { rows, file: data[0].id });
    if (next) setCatalog(next);
  });

  /** An archive or many pictures: they only wait here, Claude's chat finds the goods for them. */
  const addMany = (files: File[]) => act(async () => {
    const list: Entry[] = [], problems: string[] = [];
    setUnsent([]); setSending('Відкриваю…');
    for (const file of files) {
      if (/\.zip$/i.test(file.name)) await unzip(file).then((found) => list.push(...found), (problem: Error) => problems.push(`${file.name}: ${problem.message}`));
      else if (/\.(rar|7z)$/i.test(file.name)) problems.push(`${file.name}: такий архів не відкривається, збережіть його як zip`);
      else list.push({ name: file.name, read: async () => file });
    }
    const photos = list.filter((entry) => /\.(jpe?g|png|webp|avif|gif|tiff?)$/i.test(entry.name)), total = photos.length, others = list.length - total;
    let ready = 0, added = 0, repeated = 0;
    const work = async () => {
      for (let entry = photos.shift(); entry; entry = photos.shift()) {
        const { name } = entry;
        try {
          const form = new FormData();
          form.append('name', name); form.append('files', await entry.read(), 'photo');
          const { data } = await api.current.post<{ state?: string; error?: string }>(`/catalog-chat/${id}/inbox`, form, always).catch(() => ({ data: { error: 'не завантажилося, спробуйте ще раз' } as { state?: string; error?: string } }));
          if (data.state === 'new') added += 1; else if (data.state) repeated += 1; else problems.push(`${name}: ${typeof data.error === 'string' ? data.error : 'не завантажилося'}`);
        } catch (problem) { problems.push(`${name}: ${(problem as Error).message}`); }
        ready += 1; setSending(`Завантажено ${ready} з ${total}…`);
      }
    };
    await Promise.all([work(), work(), work()]);
    setSending(''); setUnsent(problems);
    setDone(`Нових фото: ${added}${repeated ? `, уже були: ${repeated}` : ''}${others ? `, пропущено інших файлів: ${others}` : ''}.${added || repeated ? ' Тепер напишіть у чаті Claude: «Фото завантажив, розклади їх по товарах».' : ''}`);
    const next = await ask<Catalog>('get', `/${id}`);
    if (next) setCatalog(next);
  });

  const plan = catalog?.plan;
  const written = catalog?.status === 'done';
  // Edges and sizes of one colour look the same: one photo for all of them.
  const waiting = [...(plan?.waiting ?? []).reduce((groups, row) => {
    const name = [row.productName, row.color, row.glass].filter(Boolean).join(' · ');
    return groups.set(name, [...(groups.get(name) ?? []), row]);
  }, new Map<string, NewGoods[]>())];
  const changes = plan ? [...plan.changes].sort((a, b) => Math.abs(percent(b)) - Math.abs(percent(a))) : [];
  const parts = plan ? [...plan.accessories.changes].sort((a, b) => Math.abs(percent(b)) - Math.abs(percent(a))) : [];
  const errors = plan ? [...plan.errors, ...plan.accessories.errors] : [];
  const priceTable = (rows: { name: string; from: string; to: string }[]) => <Table head={['Товар', 'Зараз', 'Буде', 'Зміна']} rows={rows.map((row) => [row.name, row.from, <b key="to">{row.to}</b>,
    <Typography key="percent" textColor={sharp(row) ? 'danger600' : 'neutral800'}>{percent(row) > 0 ? '+' : ''}{percent(row)}%</Typography>])} />;
  const shape = plan?.structure, shaped = shape ? shape.categories.length + shape.groups.length + shape.rules.length + shape.links.length : 0;
  const count = plan ? changes.length + parts.length + plan.fresh.length + plan.hide.length + plan.show.length + shaped : 0;

  return (
    <Page.Main>
      <Page.Title>Каталоги з чату</Page.Title>
      <Layouts.Header title={catalog?.title ?? 'Каталоги з чату'} subtitle={catalog ? `${date(catalog.at)}, ${catalog.by}: ${STATUS[catalog.status]}` : 'Киньте прайс у чат Claude або скажіть, що приховати, а тут перевірте, що зміниться'}
        navigationAction={id ? <Button variant="ghost" onClick={() => setParams({})}>← Усі каталоги</Button> : undefined} />
      <Layouts.Content>
        <Flex direction="column" alignItems="stretch" gap={4}>
          {error && <Box background="danger100" padding={4} hasRadius role="alert"><Typography textColor="danger700">{error}</Typography></Box>}
          {done && <Box background="success100" padding={4} hasRadius role="status"><Typography textColor="success700">{done}</Typography></Box>}

          {!id && overview && (
            <>
              <Card>
                <Title>Каталоги</Title>
                {!overview.drafts.length && <Typography textColor="neutral600">Ще жодного. Надішліть прайс постачальника в чат Claude, і він з&apos;явиться тут.</Typography>}
                {overview.drafts.length > 0 && <Table head={['Каталог', 'Коли', 'Хто', 'Рядків', 'Стан']} rows={overview.drafts.map((item) => [
                  <Button key="open" variant="ghost" onClick={() => setParams({ id: item.id })}>{item.title}</Button>, date(item.at), item.by, item.rows, STATUS[item.status]])} />}
              </Card>
              {overview.suppliers.length > 0 && <Card>
                <Title>Що запам&apos;ятали про постачальників</Title>
                {overview.suppliers.map(({ brand, entries }) => <Box key={brand}><Typography fontWeight="bold">{brand}</Typography>
                  {entries.map((entry) => <Flex key={entry.id} gap={2} justifyContent="space-between"><Typography textColor="neutral600">{entry.text}</Typography><Button variant="ghost" onClick={() => forget(brand, entry)} disabled={busy}>Забути</Button></Flex>)}</Box>)}
              </Card>}
              <Card>
                <Title>Підключити чат</Title>
                <Typography>Один раз у claude.ai: Customize → Connectors → «+» → Add custom connector. Вставте адресу, натисніть Connect і введіть email та пароль від цієї адмінки.</Typography>
                <Flex gap={2} wrap="wrap"><code style={{ fontSize: 15, userSelect: 'all' }}>{overview.url}</code>
                  <Button variant="tertiary" onClick={() => navigator.clipboard?.writeText(overview.url).then(() => setDone('Адресу скопійовано'), () => undefined)}>Скопіювати</Button></Flex>
                {overview.connected.map((user) => <Flex key={user.id} gap={2}><Typography textColor="neutral600">Підключено: {user.name}</Typography><Button variant="tertiary" onClick={() => disconnect(user)} disabled={busy}>Відключити</Button></Flex>)}
              </Card>
            </>
          )}

          {catalog?.status === 'running' && <Card><Typography role="status">Записую на сайт… {catalog.progress}</Typography></Card>}
          {catalog?.error && <Box background="danger100" padding={4} hasRadius><Typography textColor="danger700">{catalog.error}</Typography></Box>}
          {catalog?.result && catalog.status !== 'running' && (
            <Card>
              <Typography>{date(catalog.result.at)}, {catalog.result.by}: змінено цін — <b>{catalog.result.prices}</b>, комплектації — <b>{catalog.result.accessories}</b>, додано товарів — <b>{catalog.result.goods}</b>, приховано — <b>{catalog.result.hidden}</b>, повернуто на сайт — <b>{catalog.result.shown}</b>.</Typography>
              {catalog.result.notes.length > 0 && <ul>{catalog.result.notes.map((note) => <li key={note}><Typography textColor="warning700">{note}</Typography></li>)}</ul>}
              {catalog.status !== 'undone' && <Box><Button variant="danger-light" onClick={undo} loading={busy}>Скасувати цей каталог</Button></Box>}
            </Card>
          )}

          {plan && (!written || count > 0 || waiting.length > 0 || !!catalog?.received) && (
            <>
              <Card>
                {written ? <Typography>Ціни вже записано. Нових товарів із фото: <b>{plan.fresh.length}</b>, чекають на фото: <b>{plan.waiting.length}</b>.</Typography>
                  : <Typography>Зміниться цін: <b>{changes.length}</b>. Нових товарів із фото: <b>{plan.fresh.length}</b>, чекають на фото: <b>{plan.waiting.length}</b>. Ціна вже правильна: {plan.same}. Пропущено: {plan.skipped + plan.kept + plan.accessories.kept}.</Typography>}
                {parts.length + plan.accessories.same > 0 && <Typography>Комплектація: зміниться цін <b>{parts.length}</b>, уже правильних {plan.accessories.same}.</Typography>}
                {plan.hide.length + plan.show.length > 0 && <Typography>Буде приховано варіантів: <b>{plan.hide.length}</b>. Повернеться на сайт: <b>{plan.show.length}</b>.</Typography>}
                {plan.warnings.length > 0 && <Box background="warning100" padding={4} hasRadius><Typography textColor="warning700" fontWeight="bold">Зверніть увагу:</Typography>
                  <ul style={{ listStyle: 'disc', paddingLeft: 20 }}>{plan.warnings.map((item) => <li key={item}><Typography textColor="warning700">{item}</Typography></li>)}</ul></Box>}
                {plan.remembered.length > 0 && <Box><Typography textColor="neutral600">За відповідями з минулих каталогів:</Typography>
                  <ul style={{ listStyle: 'disc', paddingLeft: 20 }}>{plan.remembered.map((item) => <li key={item.text}><Typography textColor="neutral600">{item.text} (рядків: {item.rows})</Typography></li>)}</ul></Box>}
                {plan.skippedBy.map((item) => <Typography key={item.product} textColor="neutral600">Пропускаємо {item.product} (рядків: {item.rows}): {item.reason}</Typography>)}
                {!written && plan.untouched.count > 0 && <Typography textColor="neutral600">Є на сайті, але немає в каталозі: {plan.untouched.count} ({plan.untouched.names.join(', ')}). Вони лишаться як є.</Typography>}
                {(plan.askProducts.length > 0 || plan.askRows.length > 0 || plan.askDetails.length > 0 || plan.accessories.ask.length > 0) && (
                  <Box background="warning100" padding={4} hasRadius>
                    <Typography textColor="warning700" fontWeight="bold">Схоже на те, що вже є на сайті. Дайте відповідь у чаті, інакше це не запишеться:</Typography>
                    <ul>
                      {plan.accessories.ask.map((item) => <li key={item.id}><Typography textColor="warning700">{item.reason === 'prices' ? `${item.kind} «${item.name}», ${item.price} грн: зараз кольори коштують по-різному (${item.options.map((one) => one.price).join(', ')}). Одна ціна для всіх?` : `${item.kind} «${item.name}», ${item.price} грн — це ${item.options.map((one) => `«${one.label}» (${one.price})`).join(' чи ')}?`}</Typography></li>)}
                      {plan.askDetails.map((item) => <li key={item.id}><Typography textColor="warning700">{item.products.join(', ')}: {item.field} «{item.value}», {item.price} грн (рядків: {item.rows}) — це {item.options.map((one) => `«${one.value}» (${one.price})`).join(' чи ')}, чи окремий варіант?</Typography></li>)}
                      {plan.askProducts.map((item) => <li key={item.product}><Typography textColor="warning700">«{item.product}» (рядків: {item.rows}) — це {item.similar.map((name) => `«${name}»`).join(' чи ')}?</Typography></li>)}
                      {plan.askRows.slice(0, 50).map((item) => <li key={item.n}><Typography textColor="warning700">{item.name}, {item.price} грн: {item.reason} — {item.similar.map((one) => `${one.name} (${one.price})`).join('; ')}</Typography></li>)}
                    </ul>
                  </Box>
                )}
                {errors.length > 0 && <Box background="danger100" padding={4} hasRadius><Typography textColor="danger700" fontWeight="bold">Не запишеться:</Typography><ul>{errors.slice(0, 50).map((item) => <li key={item.n}><Typography textColor="danger700">{item.text}</Typography></li>)}</ul></Box>}
                {plan.big + plan.hide.length > 0 && <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} />
                  <Typography textColor="danger600">{[plan.big > 0 && `Різких змін ціни (зростання понад 30%, зниження понад 15%): ${plan.big}.`, plan.hide.length > 0 && `Зникне з сайту варіантів: ${plan.hide.length}.`, 'Перевірено, усе правильно'].filter(Boolean).join(' ')}</Typography></label>}
                {count > 0 ? <Box><Button onClick={apply} loading={busy} disabled={plan.big + plan.hide.length > 0 && !sure}>{`Записати на сайт (${count})`}</Button></Box> : <Typography>Записувати нічого.</Typography>}
              </Card>
              {changes.length > 0 && <Card><Title>Ціни</Title>{priceTable(changes)}</Card>}
              {parts.length > 0 && <Card><Title>Ціни на комплектацію</Title>{priceTable(parts)}</Card>}
              {plan.accessories.missing.length > 0 && <Card><Title>Комплектація, якої немає на сайті</Title><Typography textColor="neutral600">Конектор її не додає, лише показує.</Typography>
                <Table head={['Позиція', 'Ціна', 'Чому']} rows={plan.accessories.missing.map((row) => [row.name, row.price, row.reason])} /></Card>}
              {shape && shaped + shape.values.length + shape.missing.length + shape.names.length > 0 && <Card><Title>Нове на сайті</Title>
                <Typography textColor="neutral600">Назви звірено з тими, що вже є: однакові не дублюються, схожі чат перепитує.</Typography>
                <Table head={['Що', 'Назва', 'Де або кому']} rows={[
                  ...shape.categories.map((item) => ['Категорія', item.name, `у розділі ${item.parent}; у меню шапки додається окремо`]),
                  ...shape.groups.map((item) => [item.existing ? 'Фільтр (уже є)' : 'Фільтр', item.name, item.categories.join(', ')]),
                  ...shape.values.map((item) => ['Значення фільтра', `${item.groupName}: ${item.name}`, `моделей: ${item.models}`]),
                  ...shape.rules.map((item) => ['Правило', `${item.value} → ${item.to}`, `і для наступних каталогів (${item.group})`]),
                  ...shape.links.map((item) => ['Фільтр товару', `${item.groupName}: ${item.value}`, item.product]),
                  ...shape.names.map((item) => ['Нова назва', item.value, `${item.field}${item.covering ? `, ${item.covering}` : ''}, рядків: ${item.rows}`]),
                  ...shape.missing.map((item) => ['Без фільтра', `${item.groupName}: ${item.value}`, `рядків: ${item.rows}; скажіть у чаті, куди віднести`]),
                ]} /></Card>}
              {plan.hide.length > 0 && <Card><Title>Приховати</Title><Table head={['Товар', 'Ціна']} rows={plan.hide.map((row) => [row.name, row.price])} /></Card>}
              {plan.show.length > 0 && <Card><Title>Повернути на сайт</Title><Table head={['Товар', 'Ціна']} rows={plan.show.map((row) => [row.name, row.price])} /></Card>}
              {plan.fresh.length > 0 && <Card><Title>Нові товари</Title>
                <Table head={['Фото', 'Товар', 'Колір', 'Скло', 'Кромка', 'Ціна', 'Куди']} rows={plan.fresh.map((row) => [
                  catalog?.pictures?.[row.photo ?? ''] ? <img key="photo" src={catalog.pictures[row.photo!]} alt="" loading="lazy" style={{ width: 72, height: 96, objectFit: 'contain' }} /> : <a key="photo" href={row.photo} target="_blank" rel="noreferrer">посилання</a>, row.productName, row.color, row.glass, row.edge, row.price, row.productId ? 'до наявного товару' : 'новий товар'])} /></Card>}
              {(waiting.length > 0 || !!catalog?.received) && <Card><Title>Фото архівом</Title>
                <Typography textColor="neutral600">Киньте сюди архів zip або багато фото одразу. Назви можуть бути неточні: Claude у чаті перегляне знімки, знайде для них товари й покаже вам на згоду.</Typography>
                <label onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (!busy) addMany([...event.dataTransfer.files]); }}
                  style={{ display: 'block', padding: 24, border: '2px dashed currentColor', opacity: busy ? 0.5 : 0.8, textAlign: 'center', cursor: 'pointer' }}>
                  <Typography>{sending || 'Вибрати файли або перетягнути сюди'}</Typography>
                  <input type="file" multiple accept=".zip,image/jpeg,image/png,image/webp,image/avif,image/gif,image/tiff" disabled={busy} aria-label="Фото архівом" style={{ display: 'block', margin: '12px auto 0' }}
                    onChange={(event) => { const files = [...event.target.files ?? []]; event.target.value = ''; if (files.length) addMany(files); }} />
                </label>
                {!!catalog?.received && <Typography>Отримано фото: {catalog.received}.</Typography>}
                {unsent.length > 0 && <ul>{unsent.slice(0, 50).map((text) => <li key={text}><Typography textColor="danger700">{text}</Typography></li>)}</ul>}
              </Card>}
              {waiting.length > 0 && <Card><Title>Чекають на фото</Title><Typography textColor="neutral600">Без фото товар не створюється. Додайте фото саме цього кольору, потім натисніть «Записати на сайт».</Typography>
                <Table head={['Товар', 'Варіантів', 'Ціна', 'Фото']} rows={waiting.map(([name, rows]) => [name, rows.length, [...new Set(rows.map((row) => row.price))].join(', '),
                  <input key="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Фото: ${name}`} disabled={busy}
                    onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) addPhoto(rows.map((row) => row.n), file); }} />])} /></Card>}
            </>
          )}
        </Flex>
      </Layouts.Content>
    </Page.Main>
  );
}
