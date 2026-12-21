"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import LineIcon from "@/components/LineIcon";
import { contactChannels, trackChannel, type WidgetContacts } from "@/components/lead/ContactChannels";
import OfferBubble from "@/components/lead/OfferBubble";
import { trackEvent } from "@/lib/analytics";
import { offerPage, offerReplies, offerVariants, type LeadAction, type LeadKind, type LeadOffer as Offer } from "@/lib/lead";
import { useCartStore } from "@/store/cart-store";
import { OFFER_PAUSE, offerAllowed, pauseOffer, useLeadStore } from "@/store/lead-store";

const START_KEY = "np_lead_offer_start";
/** No message in the first seconds of a visit. */
const CALM_MS = 5000;
/** Part of the page scrolled that brings the message early. */
const READ_PART = 0.6;

/** When this visit began, in ms; the tab remembers it between pages. */
function visitStart(): number {
  try {
    const start = Number(sessionStorage.getItem(START_KEY)) || Date.now();
    sessionStorage.setItem(START_KEY, String(start));
    return start;
  } catch { return Date.now(); }
}

/**
 * The contact button in the corner (CMS Global → «Кнопка зв'язку»): unfolds into a column of round buttons — request form,
 * Viber, Telegram, phone. A message with an offer and ready answers comes up next to it (OfferBubble): after N seconds, on the
 * second product, after most of the page is read or when the mouse leaves for the browser tabs. It stays from page to page
 * until used or closed (pauses: OFFER_PAUSE) and steps aside while the round buttons are open.
 */
export default function LeadOffer({ offer, contacts }: { offer: Offer; contacts: WidgetContacts }) {
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [bubble, setBubble] = useState(false);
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
  const blocked = formOpen || cartOpen || pathname.startsWith("/checkout");

  // Rendered after hydration only: what shows depends on this browser's storage.
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || !offer.enabled || blocked || open || bubble || !offerAllowed()) return;
    const start = visitStart();
    const show = () => {
      if (!offerAllowed()) return;
      setBubble(true);
      trackEvent("lead_offer_shown", { page: location.pathname });
    };
    const timer = setTimeout(show, Math.max(CALM_MS, viewedTwo ? 0 : start + offer.delaySeconds * 1000 - Date.now()));
    const calm = () => Date.now() - start > CALM_MS;
    const leave = (event: MouseEvent) => { if (!event.relatedTarget && event.clientY <= 0 && calm()) show(); };
    const scroll = () => {
      const page = document.documentElement;
      const rest = page.scrollHeight - page.clientHeight;
      if (rest > page.clientHeight && page.scrollTop / rest > READ_PART && calm()) show();
    };
    document.addEventListener("mouseout", leave);
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mouseout", leave);
      window.removeEventListener("scroll", scroll);
    };
  }, [ready, offer.enabled, offer.delaySeconds, blocked, open, bubble, viewedTwo, pathname]);

  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (listRef.current?.contains(document.activeElement)) toggleRef.current?.focus();
      setOpen(false);
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!listRef.current?.contains(target) && !toggleRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", outside); };
  }, [open]);

  if (!ready || !offer.enabled || blocked) return null;

  const quiet = (time: number) => { pauseOffer(time); setBubble(false); setOpen(false); };
  const toggle = () => {
    if (open) { setOpen(false); return; }
    trackEvent("lead_widget_open", { page: pathname, from: "button" });
    setOpen(true);
  };
  const request = (from: "request" | "offer" | "reply", kind: LeadKind, comment?: string) => {
    trackEvent("lead_widget_open", { page: pathname, from });
    quiet(OFFER_PAUSE.formOpened);
    openLead({ kind, source: "popup", productName: product?.name, comment });
  };
  const reply = ({ kind, comment, label }: LeadAction) => request("reply", kind, comment ?? label);

  const channels = contactChannels(contacts);
  const place = (index: number) => ({ "--i": channels.length - index }) as CSSProperties;

  return (
    <>
      <p role="status" className="sr-only">{bubble ? `${copy.title}. ${copy.text}` : ""}</p>
      {bubble && !open && <OfferBubble offers={offerVariants(copy, section, Boolean(product))} replies={copy.replies ?? offerReplies(section, Boolean(product))} onClose={() => quiet(OFFER_PAUSE.closed)} onReply={reply}
        onOffer={(item) => request("offer", item.kind, item.comment ?? `Цікавить пропозиція: ${item.title}`)} />}
      <button ref={toggleRef} type="button" onClick={toggle}
        aria-expanded={open} aria-controls="lead-dial" aria-label={open ? "Згорнути контакти" : "Зв'язатися з нами"}
        className="lead-offer-tab fixed right-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 flex size-14 items-center justify-center rounded-full bg-[#e53935] text-white shadow-[0_8px_24px_#00000040] transition-colors hover:bg-[#c62828] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a1a] sm:right-5 sm:bottom-5">
        <LineIcon name={open ? "close" : "chat"} className={open ? "w-5" : "w-7"} />
        {bubble && !open && <span aria-hidden="true" className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-ink text-fs11 font-bold ring-2 ring-white">1</span>}
      </button>

      <div ref={listRef} id="lead-dial" role="group" aria-label="Зв'язатися з нами" data-open={open} inert={!open}
        className="lead-dial pointer-events-none fixed right-[18px] bottom-[calc(max(12px,env(safe-area-inset-bottom))+68px)] z-30 flex flex-col items-end gap-2 sm:right-[26px] sm:bottom-[88px]">
        <button type="button" onClick={() => request("request", copy.kind)} className={ROW} style={place(0)}>
          <Label>{copy.buttonLabel}</Label><Circle accent><LineIcon name={copy.kind === "measure" ? "ruler" : "chat"} className="w-5" /></Circle>
        </button>
        {channels.map((channel, index) => (
          <a key={channel.key} href={channel.href} target={channel.key === "telegram" ? "_blank" : undefined} rel={channel.key === "telegram" ? "noopener" : undefined}
            onClick={() => { trackChannel(channel.key, "widget"); quiet(OFFER_PAUSE.contacted); }} className={ROW} style={place(index + 1)}>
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

function Circle({ accent = false, children }: { accent?: boolean; children: ReactNode }) {
  return (
    <span className={`flex size-11 shrink-0 items-center justify-center rounded-full shadow-[0_4px_14px_#00000033] transition-colors group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-[#e53935] ${accent
      ? "bg-[#e53935] text-white group-hover:bg-[#c62828]" : "bg-white text-ink group-hover:text-[#e53935]"}`}>
      {children}
    </span>
  );
}
