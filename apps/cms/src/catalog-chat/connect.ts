import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { ROLES } from './service';

/**
 * Sign-in for the Claude connector (OAuth 2.1, PKCE): the person enters their admin email and password on our page, Claude
 * gets its own key. Keys are stored hashed; a blocked or removed admin user loses access at once.
 * https://claude.com/docs/connectors/building/authentication
 */
const CLIENT = 'claude';
const HOSTED = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'];
const LOOPBACK = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/[\w\-/]*$/;
const ACCESS = 60 * 60 * 1000, REFRESH = 90 * 24 * 60 * 60 * 1000, CODE = 5 * 60 * 1000;
const TRIES = 5, WINDOW = 10 * 60 * 1000;

type Session = { user: number; access: string; accessUntil: number; refresh: string; refreshUntil: number; before?: string; beforeUntil?: number; created: string };
const sha = (value: string) => createHash('sha256').update(value).digest('base64url');
const token = () => randomBytes(32).toString('base64url');
const equal = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const allowed = (uri: unknown): uri is string => typeof uri === 'string' && (HOSTED.includes(uri) || LOOPBACK.test(uri));
const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function connect(strapi: any, mcpPath: string) {
  const base = () => String(strapi.config.get('server.url') || 'http://localhost:1337').replace(/\/$/, '');
  const store = strapi.store({ type: 'api', name: 'catalog-chat', key: 'sessions' });
  const codes = new Map<string, { user: number; challenge: string; redirect: string; until: number }>();
  const tries = new Map<string, number[]>();
  // One at a time: two refreshes together must not overwrite each other's session.
  let queue: Promise<unknown> = Promise.resolve();
  const change = <T>(work: (sessions: Session[]) => T): Promise<T> => {
    const next = queue.then(async () => {
      const sessions = ((await store.get()) as Session[] | null ?? []).filter((session) => session.refreshUntil > Date.now());
      const result = work(sessions);
      await store.set({ value: sessions.slice(-100) });
      return result;
    });
    queue = next.catch(() => {});
    return next;
  };
  const person = async (id: number) => {
    const user = await strapi.db.query('admin::user').findOne({ where: { id }, populate: { roles: true } });
    return user?.isActive && !user.blocked && user.roles.some((role: any) => ROLES.includes(role.code)) ? user : null;
  };
  const issue = () => {
    const access = token(), refresh = token(), now = Date.now();
    return { keys: { access: sha(access), accessUntil: now + ACCESS, refresh: sha(refresh), refreshUntil: now + REFRESH },
      answer: { access_token: access, token_type: 'Bearer', expires_in: ACCESS / 1000, refresh_token: refresh, scope: 'catalog' } };
  };
  const limited = (key: string, failed = false) => {
    const times = (tries.get(key) ?? []).filter((time) => Date.now() - time < WINDOW);
    if (failed) times.push(Date.now());
    if (times.length) tries.set(key, times); else tries.delete(key);
    return times.length >= TRIES;
  };

  const page = (ctx: any, query: Record<string, any>, error = '') => {
    const hidden = ['client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method', 'response_type', 'scope', 'resource'].map((name) => `<input type="hidden" name="${name}" value="${escape(query[name])}">`).join('');
    const host = new URL(query.redirect_uri).host, local = !HOSTED.includes(query.redirect_uri);
    ctx.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://claude.ai https://claude.com http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'");
    ctx.set('Cache-Control', 'no-store'); ctx.set('Referrer-Policy', 'no-referrer');
    ctx.type = 'html';
    ctx.body = `<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Підключення Claude</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f6f9;color:#1a1a1a;font:16px/1.5 system-ui,sans-serif}form{box-sizing:border-box;width:min(92vw,420px);background:#fff;padding:32px;border-top:4px solid #e53935}
h1{font-size:22px;line-height:1.3;margin:0 0 8px}p{margin:0 0 16px;color:#555;font-size:14px}label{display:block;font-size:14px;margin:0 0 14px}input:not([type=hidden]){box-sizing:border-box;width:100%;height:44px;margin-top:4px;padding:0 12px;border:1px solid #bbb;font:inherit}
input:focus-visible,button:focus-visible{outline:2px solid #e53935;outline-offset:2px}button{width:100%;height:48px;border:0;background:#e53935;color:#fff;font:600 16px system-ui,sans-serif;cursor:pointer}button:hover{background:#c62828}.e{color:#c62828}</style>
<form method="post" action="${base()}/connect/authorize"><h1>Підключити Claude до каталогу</h1>
<p>Claude зможе бачити товари й ціни та, після вашої згоди в чаті, змінювати ціни, додавати й ховати товари, додавати категорії й фільтри. Видаляти товари він не може.</p>
<p>Доступ отримає: <b>${escape(host)}</b>${local ? ' — програма на цьому комп\'ютері. Продовжуйте, лише якщо щойно самі почали підключення.' : ''}</p>
${error ? `<p class="e" role="alert">${escape(error)}</p>` : ''}${hidden}
<label>Email від адмінки<input name="email" type="email" autocomplete="username" required value="${escape(query.email)}"></label>
<label>Пароль<input name="password" type="password" autocomplete="current-password" required></label><button>Увійти й дозволити</button></form></html>`;
  };
  const valid = (ctx: any, query: Record<string, any>) => {
    if (query.response_type === 'code' && allowed(query.redirect_uri) && query.code_challenge_method === 'S256' && /^[\w-]{43}$/.test(query.code_challenge ?? '')) return true;
    ctx.status = 400; ctx.body = 'Некоректний запит на підключення. Почніть ще раз із Claude.';
    return false;
  };
  const open = { auth: false };
  const json = (ctx: any, status: number, body: object) => { ctx.status = status; ctx.set('Cache-Control', 'no-store'); ctx.body = body; };
  const resource = (ctx: any) => json(ctx, 200, { resource: `${base()}${mcpPath}`, authorization_servers: [base()], scopes_supported: ['catalog'], bearer_methods_supported: ['header'], resource_name: 'Нова Підлога та Двері' });

  const routes = [
    { method: 'GET', path: '/.well-known/oauth-protected-resource', config: open, handler: resource },
    { method: 'GET', path: `/.well-known/oauth-protected-resource${mcpPath}`, config: open, handler: resource },
    { method: 'GET', path: '/.well-known/oauth-authorization-server', config: open, handler: (ctx: any) => json(ctx, 200, {
      issuer: base(), authorization_endpoint: `${base()}/connect/authorize`, token_endpoint: `${base()}/connect/token`, registration_endpoint: `${base()}/connect/register`, scopes_supported: ['catalog'],
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'] }) },
    // Every client is Claude and only its own return addresses are accepted, so there is nothing to store.
    { method: 'POST', path: '/connect/register', config: open, handler: (ctx: any) => {
      const uris = ctx.request.body?.redirect_uris;
      if (!Array.isArray(uris) || !uris.length || !uris.every(allowed)) return json(ctx, 400, { error: 'invalid_redirect_uri' });
      json(ctx, 201, { client_id: CLIENT, client_name: String(ctx.request.body.client_name ?? 'Claude').slice(0, 100), redirect_uris: uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] });
    } },
    { method: 'GET', path: '/connect/authorize', config: open, handler: (ctx: any) => { if (valid(ctx, ctx.query)) page(ctx, ctx.query); } },
    { method: 'POST', path: '/connect/authorize', config: open, handler: async (ctx: any) => {
      const query = ctx.request.body ?? {};
      if (!valid(ctx, query)) return;
      const email = String(query.email ?? '').trim().toLowerCase(), keys = [`ip:${ctx.request.ip}`, `email:${email}`];
      if (keys.some((key) => limited(key))) { ctx.status = 429; return page(ctx, query, 'Забагато спроб. Спробуйте за 10 хвилин.'); }
      const [, user] = await strapi.service('admin::auth').checkCredentials({ email, password: String(query.password ?? '') });
      const admin = user && await person(user.id);
      if (!admin) {
        keys.forEach((key) => limited(key, true));
        ctx.status = 401; return page(ctx, query, user ? 'Цей користувач не має доступу до каталогу.' : 'Неправильний email або пароль.');
      }
      for (const [key, value] of codes) if (value.until < Date.now()) codes.delete(key);
      const code = token(), back = new URL(query.redirect_uri);
      codes.set(sha(code), { user: admin.id, challenge: query.code_challenge, redirect: query.redirect_uri, until: Date.now() + CODE });
      back.searchParams.set('code', code);
      if (query.state) back.searchParams.set('state', String(query.state));
      ctx.set('Content-Security-Policy', "default-src 'none'"); ctx.set('Cache-Control', 'no-store'); ctx.set('Referrer-Policy', 'no-referrer');
      ctx.status = 303; ctx.redirect(back.toString()); ctx.status = 303;
    } },
    { method: 'POST', path: '/connect/token', config: open, handler: async (ctx: any) => {
      const body = ctx.request.body ?? {};
      if (body.grant_type === 'authorization_code') {
        const key = sha(String(body.code ?? '')), found = codes.get(key);
        codes.delete(key);
        if (!found || found.until < Date.now() || found.redirect !== body.redirect_uri || !equal(sha(String(body.code_verifier ?? '')), found.challenge) || !await person(found.user)) return json(ctx, 400, { error: 'invalid_grant' });
        const { keys, answer } = issue();
        await change((sessions) => sessions.push({ user: found.user, ...keys, created: new Date().toISOString() }));
        return json(ctx, 200, answer);
      }
      if (body.grant_type === 'refresh_token') {
        const key = sha(String(body.refresh_token ?? '')), { keys, answer } = issue();
        // The previous key works for one more minute: an answer lost on the way must not disconnect the person.
        const user = await change((sessions) => {
          const session = sessions.find((item) => item.refresh === key || (item.before === key && (item.beforeUntil ?? 0) > Date.now()));
          if (session) Object.assign(session, keys, { before: key, beforeUntil: Date.now() + 60_000 });
          return session?.user;
        });
        return user && await person(user) ? json(ctx, 200, answer) : json(ctx, 400, { error: 'invalid_grant' });
      }
      json(ctx, 400, { error: 'unsupported_grant_type' });
    } },
  ];

  /** The admin user of a request, or null after answering 401. */
  async function authorize(ctx: any) {
    const key = /^Bearer ([\w-]{43})$/.exec(ctx.get('Authorization'))?.[1];
    if (key) {
      const hashed = sha(key), session = ((await store.get()) as Session[] | null ?? []).find((item) => item.access === hashed && item.accessUntil > Date.now());
      const user = session && await person(session.user);
      if (user) return user;
    }
    ctx.set('WWW-Authenticate', `Bearer resource_metadata="${base()}/.well-known/oauth-protected-resource${mcpPath}", scope="catalog"`);
    json(ctx, 401, { error: 'invalid_token' });
    return null;
  }
  const sessionsOf = async () => ((await store.get()) as Session[] | null ?? []).filter((session) => session.refreshUntil > Date.now());
  const disconnect = (user: number) => change((sessions) => { const left = sessions.filter((session) => session.user !== user); sessions.splice(0, sessions.length, ...left); });
  return { routes, authorize, base, sessionsOf, disconnect };
}
