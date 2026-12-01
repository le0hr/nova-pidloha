import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
const base = () => (process.env.STRAPI_URL || process.env.NEXT_PUBLIC_STRAPI_URL || "http://localhost:1337").replace(/\/$/, "");
const FAILED = "Не вдалося надіслати заявку. Зателефонуйте нам, будь ласка.";

/** At most 5 requests per address in 10 minutes (one process; enough against a stuck button or a simple bot). */
const recent = new Map<string, number[]>();
function tooMany(ip: string) {
  const now = Date.now(), window = 10 * 60 * 1000;
  const times = (recent.get(ip) ?? []).filter((time) => now - time < window);
  times.push(now);
  recent.set(ip, times);
  if (recent.size > 5000) for (const [key, value] of recent) if (now - value[value.length - 1] > window) recent.delete(key);
  return times.length > 5;
}

/** Free measurement / call back / consultation → CMS "Заявки" (+ manager Telegram). Uses the shared CHECKOUT_API_SECRET. */
export async function POST(request: NextRequest) {
  const expectedOrigin = new URL(process.env.WEB_PUBLIC_URL || request.url).origin;
  if (request.headers.get("origin") !== expectedOrigin) return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  const secret = process.env.CHECKOUT_API_SECRET;
  if (!secret || secret.length < 32) return NextResponse.json({ error: FAILED }, { status: 503 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  if (tooMany(ip)) return NextResponse.json({ error: "Забагато заявок. Спробуйте за кілька хвилин або зателефонуйте." }, { status: 429 });
  const text = await request.text();
  if (Buffer.byteLength(text) > 5000) return NextResponse.json({ error: "Завеликий запит" }, { status: 413 });
  let body: Record<string, unknown>;
  try { body = JSON.parse(text); } catch { return NextResponse.json({ error: "Некоректний запит" }, { status: 400 }); }
  // Hidden "website" field: people do not see it, form-filling bots do. Answer "ok" so they do not retry.
  if (body.website) return NextResponse.json({ ok: true });
  const { kind, phone, name, comment, productName, page, source } = body;
  try {
    const upstream = await fetch(`${base()}/api/leads/submit`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-checkout-key": secret },
      body: JSON.stringify({ kind, phone, name, comment, productName, page, source }), cache: "no-store", signal: AbortSignal.timeout(15000),
    });
    const result = await upstream.json().catch(() => ({ error: FAILED }));
    return NextResponse.json(result, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: FAILED }, { status: 502 });
  }
}
