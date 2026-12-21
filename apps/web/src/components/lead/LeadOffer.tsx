"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import LineIcon from "@/components/LineIcon";
import { contactChannels, trackChannel, type WidgetContacts } from "@/components/lead/ContactChannels";
import { trackEvent } from "@/lib/analytics";
import { SHOP_LIST_HREF } from "@/lib/catalog/shop-locations";
import { offerPage, type LeadKind, type LeadOffer as Offer, type OfferText } from "@/lib/lead";
import { useCartStore } from "@/store/cart-store";
import { markOfferClosed, offerState, useLeadStore, type LeadProduct } from "@/store/lead-store";

/** kind = opens the request form, no kind = leads to the showrooms. */
type Suggestion = { title: string; text: string; kind?: LeadKind; productName?: string };
type Shown = Suggestion & { path: string; live: boolean };

const START_KEY = "np_lead_offer_start", TITLES_KEY = "np_lead_offers", LAST_KEY = "np_lead_offer_at";
/** Nothing unfolds in the first seconds of a visit or right after the previous offer. */
const CALM_MS = 5000;
const SHOW_MS = 9000, EVERY_MS = 40000;
const MAX_OFFERS = 3;
/** Part of the page scrolled that brings the first offer early. */
const READ_PART = 0.6;

const session = {
  get: (key: string) => { try { return sessionStorage.getItem(key) ?? ""; } catch { return ""; } },
  set: (key: string, value: string) => { try { sessionStorage.setItem(key, value); } catch {} },
};
const shownTitles = () => session.get(TITLES_KEY).split("\n").filter(Boolean);
/** The label has room for one sentence. */
const firstSentence = (text: string) => text.match(/^.{20,}?[.!?](?=\s|$)/)?.[0] ?? text;

/** The first offer this visitor has not seen yet: the section's own, the product being viewed, the showrooms. */
function nextSuggestion(copy: OfferText, product: LeadProduct | null): Suggestion | undefined {
  const seen = shownTitles();
  if (seen.length >= MAX_OFFERS) return undefined;
  const list: (Suggestion | null)[] = [
    { title: copy.title, text: firstSentence(copy.text), kind: copy.kind, productName: product?.name },
    product && { title: "Уточнити наявність?", text: product.name, kind: "consultation", productName: product.name },
    { title: "Виставкові зали в Черкасах", text: "Підлогу й двері можна подивитися наживо." },
  ];
  return list.find((item): item is Suggestion => item !== null && !seen.includes(item.title));
}

/**
 * The contact button in the corner (CMS Global → «Кнопка зв'язку»): unfolds into a column of round buttons — request form,
 * Viber, Telegram, phone. Now and then it unfolds by itself with an offer on top: after N seconds, on the second product,
 * after most of the page is read or when the mouse leaves for the browser tabs. Each offer comes once a visit. Folding it
 * by hand or opening the buttons stops the offers for a day, a request or an order for 30 days (see offerState).
 */
export default function LeadOffer({ offer, contacts }: { offer: Offer; contacts: WidgetContacts }) {
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const [held, setHeld] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const formOpen = useLeadStore((state) => state.request !== null);
  const openLead = useLeadStore((state) => state.openLead);
  const product = useLeadStore((state) => state.product);
  const viewedTwo = useLeadStore((state) => state.viewed.length >= 2);
  const cartOpen = useCartStore((state) => state.isOpen);

  const category = product?.category ?? pathname.match(/^\/catalog\/([^/]+)/)?.[1];
  const section = offerPage(category);
  const copy = section ? offer.pages[section] : offer;
  // The timers read the page the visitor is on when an offer comes, not the one they started on.
  const latest = useRef({ copy, product, pathname });
  useEffect(() => { latest.current = { copy, product, pathname }; });

  const blocked = formOpen || cartOpen || pathname.startsWith("/checkout");
  const auto = !open && Boolean(shown?.live && shown.path === pathname);
  const expanded = open || auto;

  // Rendered after hydration only: what shows depends on this browser's storage.
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || !offer.enabled || blocked || expanded || offerState() !== "open") return;
    const now = Date.now();
    const start = Number(session.get(START_KEY)) || now;
    session.set(START_KEY, String(start));
    const last = Number(session.get(LAST_KEY));
    const show = () => {
      const { copy, product, pathname } = latest.current;
      const suggestion = offerState() === "open" ? nextSuggestion(copy, product) : undefined;
      if (!suggestion) return;
      session.set(TITLES_KEY, [...shownTitles(), suggestion.title].join("\n"));
      session.set(LAST_KEY, String(Date.now()));
      setHeld(false);
      setShown({ ...suggestion, path: pathname, live: true });
      trackEvent("lead_offer_shown", { page: pathname, offer: suggestion.title });
    };
    const due = last ? last + EVERY_MS - now : viewedTwo ? 0 : start + offer.delaySeconds * 1000 - now;
    const timer = setTimeout(show, Math.max(CALM_MS, due));
    const calm = () => Date.now() - Math.max(start, last ? last + SHOW_MS : 0) > CALM_MS;
    const leave = (event: MouseEvent) => { if (!event.relatedTarget && event.clientY <= 0 && calm()) show(); };
    const scroll = () => {
      const page = document.documentElement;
      const rest = page.scrollHeight - page.clientHeight;
      if (rest > page.clientHeight && page.scrollTop / rest > READ_PART && calm()) show();
    };
    document.addEventListener("mouseout", leave);
    if (!last) window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mouseout", leave);
      window.removeEventListener("scroll", scroll);
    };
  }, [ready, offer.enabled, offer.delaySeconds, blocked, expanded, viewedTwo]);

  // An offer folds back by itself, but not under the mouse or with keyboard focus in it.
  useEffect(() => {
    if (!auto || held) return;
    const timer = setTimeout(() => setShown((value) => value && { ...value, live: false }), SHOW_MS);
    return () => clearTimeout(timer);
  }, [auto, held]);

  useEffect(() => {
    if (!expanded) return;
    const fold = () => { markOfferClosed(); setOpen(false); setShown((value) => value && { ...value, live: false }); };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (listRef.current?.contains(document.activeElement)) toggleRef.current?.focus();
      fold();
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (open && !listRef.current?.contains(target) && !toggleRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", outside); };
  }, [expanded, open]);

  if (!ready || !offer.enabled || blocked) return null;

  const fold = () => {
    markOfferClosed();
    setOpen(false);
    setShown((value) => value && { ...value, live: false });
  };
  const toggle = () => {
    if (expanded) { fold(); return; }
    trackEvent("lead_widget_open", { page: pathname, from: "button" });
    markOfferClosed();
    setShown(null);
    setOpen(true);
  };
  const request = (suggestion?: Suggestion) => {
    trackEvent("lead_widget_open", { page: pathname, from: suggestion ? "offer" : "request" });
    fold();
    openLead({ kind: suggestion?.kind ?? copy.kind, source: "popup", productName: suggestion?.productName ?? product?.name,
      comment: suggestion && `Пропозиція: ${suggestion.title}` });
  };

  // Kept while the buttons fold back, so the label does not change on the way.
  const suggestion = open ? null : shown;
  const channels = contactChannels(contacts);
  const total = channels.length + (suggestion && !suggestion.kind ? 2 : 1);
  const place = (index: number) => ({ "--i": total - 1 - index }) as CSSProperties;
  const first = total - channels.length;
  const requestIcon = (kind: LeadKind) => <LineIcon name={kind === "measure" ? "ruler" : "chat"} className="w-5" />;

  return (
    <>
      <p role="status" className="sr-only">{auto && shown ? `${shown.title}. ${shown.text}` : ""}</p>
      <button ref={toggleRef} type="button" onClick={toggle}
        aria-expanded={expanded} aria-controls="lead-dial" aria-label={expanded ? "Згорнути контакти" : "Зв'язатися з нами"}
        className="lead-offer-tab fixed right-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 flex size-14 items-center justify-center rounded-full bg-[#e53935] text-white shadow-[0_8px_24px_#00000040] transition-colors hover:bg-[#c62828] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a1a] sm:right-5 sm:bottom-5">
        {expanded ? <CloseIcon /> : <LineIcon name="chat" className="w-7" />}
      </button>

      <div ref={listRef} id="lead-dial" role="group" aria-label="Зв'язатися з нами" data-open={expanded} inert={!expanded}
        onPointerEnter={(event) => { if (event.pointerType === "mouse") setHeld(true); }} onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
        className="lead-dial pointer-events-none fixed right-[18px] bottom-[calc(max(12px,env(safe-area-inset-bottom))+68px)] z-30 flex flex-col items-end gap-2 sm:right-[26px] sm:bottom-[88px]">
        {suggestion && !suggestion.kind && (
          <Link href={SHOP_LIST_HREF} onClick={fold} className={ROW} style={place(0)}>
            <OfferLabel suggestion={suggestion} /><Circle accent pulse={auto}><LineIcon name="pin" className="w-5" /></Circle>
          </Link>
        )}
        <button type="button" onClick={() => request(suggestion?.kind ? suggestion : undefined)} className={ROW} style={place(first - 1)}>
          {suggestion?.kind
            ? <><OfferLabel suggestion={suggestion} /><Circle accent pulse={auto}>{requestIcon(suggestion.kind)}</Circle></>
            : <><Label>{copy.buttonLabel}</Label><Circle accent={!suggestion}>{requestIcon(copy.kind)}</Circle></>}
        </button>
        {channels.map((channel, index) => (
          <a key={channel.key} href={channel.href} target={channel.key === "telegram" ? "_blank" : undefined} rel={channel.key === "telegram" ? "noopener" : undefined}
            onClick={() => { trackChannel(channel.key, "widget"); fold(); }} className={ROW} style={place(first + index)}>
            <Label>{channel.key === "phone" ? "Подзвонити" : channel.label}</Label><Circle>{channel.icon}</Circle>
          </a>
        ))}
      </div>
    </>
  );
}

const ROW = "lead-dial-item group pointer-events-auto flex items-center gap-2 text-left outline-none";

function Label({ children }: { children: ReactNode }) {
  return <span className="bg-ink px-2.5 py-1.5 text-fs12 leading-tight font-semibold text-white shadow-[0_4px_14px_#00000026]">{children}</span>;
}

function OfferLabel({ suggestion }: { suggestion: Suggestion }) {
  return (
    <span className="block w-[min(250px,calc(100vw-90px))] border-l-[3px] border-[#e53935] bg-white px-3 py-2.5 text-[#1a1a1a] shadow-[0_8px_28px_#00000038]">
      <span className="block text-fs13 leading-snug font-bold">{suggestion.title}</span>
      <span className="mt-0.5 line-clamp-3 text-fs12 leading-snug text-[#555]">{suggestion.text}</span>
    </span>
  );
}

function Circle({ accent = false, pulse = false, children }: { accent?: boolean; pulse?: boolean; children: ReactNode }) {
  return (
    <span className={`flex size-11 shrink-0 items-center justify-center rounded-full transition-colors group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-[#e53935] ${accent
      ? "bg-[#e53935] text-white group-hover:bg-[#c62828]" : "bg-white text-ink group-hover:text-[#e53935]"} ${pulse ? "lead-offer-cta" : "shadow-[0_4px_14px_#00000033]"}`}>
      {children}
    </span>
  );
}

function CloseIcon() {
  return <svg width={20} height={20} viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
}
