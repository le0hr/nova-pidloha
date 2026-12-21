import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box, Button, Flex, Typography } from '@strapi/design-system';
import { Layouts, Page, useFetchClient } from '@strapi/strapi/admin';

/** «Каталоги з чату»: supplier catalogs that Claude's chat prepared, with every change listed; how to connect the chat. Server: src/catalog-chat. */
type Status = 'draft' | 'running' | 'done' | 'failed' | 'undone';
type Similar = { key: string; name: string; price: string };
type Plan = {
  changes: { key: string; name: string; from: string; to: string }[]; same: number; skipped: number; big: number; digest: string;
  fresh: { n: number; productName: string; color?: string; price?: string; photo?: string; productId?: string }[];
  askProducts: { product: string; rows: number; similar: string[] }[]; askRows: { n: number; name: string; price: string; reason: string; similar: Similar[] }[];
  errors: { n: number; text: string }[]; untouched: { count: number; names: string[] };
};
type Catalog = { id: string; title: string; by: string; at: string; status: Status; rows: number; error?: string; progress?: string; plan: Plan | null; result?: { at: string; by: string; prices: number; goods: number; notes: string[] } };
type Overview = { url: string; connected: { id: number; name: string }[]; drafts: Omit<Catalog, 'plan'>[] };
type Answer<T> = Partial<T> & { error?: string | { message?: string } };

const STATUS: Record<Status, string> = { draft: 'чекає на рішення', running: 'записується', done: 'записано', failed: 'зупинився', undone: 'скасовано' };
const SHOWN = 300;
const always = { validateStatus: () => true };
const date = (value: string) => new Date(value).toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' });
const percent = ({ from, to }: { from: string; to: string }) => (Number(from) > 0 ? Math.round((Number(to) / Number(from) - 1) * 100) : 100);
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
    setCatalog(null); setSure(false); setError(''); setDone('');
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
  const apply = () => act(async () => { const data = await ask<Catalog>('post', `/${id}/apply`, { digest: catalog!.plan!.digest, big: sure }); if (data) setCatalog(data); loadAll(); });
  const undo = () => act(async () => {
    if (!window.confirm('Повернути попередні ціни й приховати товари, додані цим каталогом?')) return;
    const data = await ask<Catalog & { undone: { prices: number; kept: number; hidden: number } }>('post', `/${id}/undo`);
    if (!data) return;
    setCatalog(data); loadAll();
    setDone(`Повернуто цін: ${data.undone.prices}, приховано товарів: ${data.undone.hidden}.${data.undone.kept ? ` Не чіпали ${data.undone.kept}: їх потім змінили вручну.` : ''}`);
  });
  const disconnect = (user: { id: number; name: string }) => act(async () => { if (window.confirm(`Відключити чат користувача ${user.name}?`)) { await ask('post', `/disconnect/${user.id}`); await loadAll(); } });

  const plan = catalog?.plan;
  const changes = plan ? [...plan.changes].sort((a, b) => Math.abs(percent(b)) - Math.abs(percent(a))) : [];
  const count = plan ? changes.length + plan.fresh.length : 0;

  return (
    <Page.Main>
      <Page.Title>Каталоги з чату</Page.Title>
      <Layouts.Header title={catalog?.title ?? 'Каталоги з чату'} subtitle={catalog ? `${date(catalog.at)}, ${catalog.by}: ${STATUS[catalog.status]}` : 'Киньте прайс у чат Claude, а тут перевірте, що зміниться'}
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
              <Typography>{date(catalog.result.at)}, {catalog.result.by}: змінено цін — <b>{catalog.result.prices}</b>, додано товарів — <b>{catalog.result.goods}</b>.</Typography>
              {catalog.result.notes.length > 0 && <ul>{catalog.result.notes.map((note) => <li key={note}><Typography textColor="warning700">{note}</Typography></li>)}</ul>}
              {catalog.status !== 'undone' && <Box><Button variant="danger-light" onClick={undo} loading={busy}>Скасувати цей каталог</Button></Box>}
            </Card>
          )}

          {plan && (
            <>
              <Card>
                <Typography>Зміниться цін: <b>{changes.length}</b>. Нових товарів: <b>{plan.fresh.length}</b>. Ціна вже правильна: {plan.same}. Пропущено: {plan.skipped}.</Typography>
                {plan.untouched.count > 0 && <Typography textColor="neutral600">Є на сайті, але немає в каталозі: {plan.untouched.count} ({plan.untouched.names.join(', ')}). Вони лишаться як є.</Typography>}
                {(plan.askProducts.length > 0 || plan.askRows.length > 0) && (
                  <Box background="warning100" padding={4} hasRadius>
                    <Typography textColor="warning700" fontWeight="bold">Схоже на те, що вже є на сайті. Дайте відповідь у чаті, інакше це не запишеться:</Typography>
                    <ul>
                      {plan.askProducts.map((item) => <li key={item.product}><Typography textColor="warning700">«{item.product}» (рядків: {item.rows}) — це {item.similar.map((name) => `«${name}»`).join(' чи ')}?</Typography></li>)}
                      {plan.askRows.slice(0, 50).map((item) => <li key={item.n}><Typography textColor="warning700">{item.name}, {item.price} грн: {item.reason} — {item.similar.map((one) => `${one.name} (${one.price})`).join('; ')}</Typography></li>)}
                    </ul>
                  </Box>
                )}
                {plan.errors.length > 0 && <Box background="danger100" padding={4} hasRadius><Typography textColor="danger700" fontWeight="bold">Не запишеться:</Typography><ul>{plan.errors.slice(0, 50).map((item) => <li key={item.n}><Typography textColor="danger700">{item.text}</Typography></li>)}</ul></Box>}
                {plan.big > 0 && <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} />
                  <Typography textColor="danger600">{`Цін, що змінюються більш ніж на 30%: ${plan.big}. Перевірено, усе правильно`}</Typography></label>}
                {count > 0 ? <Box><Button onClick={apply} loading={busy} disabled={plan.big > 0 && !sure}>{`Записати на сайт (${count})`}</Button></Box> : <Typography>Записувати нічого.</Typography>}
              </Card>
              {changes.length > 0 && <Card><Title>Ціни</Title><Table head={['Товар', 'Зараз', 'Буде', 'Зміна']} rows={changes.map((row) => [row.name, row.from, <b key="to">{row.to}</b>,
                <Typography key="percent" textColor={Math.abs(percent(row)) > 30 ? 'danger600' : 'neutral800'}>{percent(row) > 0 ? '+' : ''}{percent(row)}%</Typography>])} /></Card>}
              {plan.fresh.length > 0 && <Card><Title>Нові товари</Title><Typography textColor="neutral600">Без фото товар додасться прихованим.</Typography>
                <Table head={['Товар', 'Колір', 'Ціна', 'Фото', 'Куди']} rows={plan.fresh.map((row) => [row.productName, row.color, row.price, row.photo ? 'є' : 'немає', row.productId ? 'до наявного товару' : 'новий товар'])} /></Card>}
            </>
          )}
        </Flex>
      </Layouts.Content>
    </Page.Main>
  );
}
