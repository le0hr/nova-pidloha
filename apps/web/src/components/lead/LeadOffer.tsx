"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import LineIcon from "@/components/LineIcon";
import { trackEvent } from "@/lib/analytics";
import { normalizePhone, offerPage, sendLead, type LeadOffer as Offer } from "@/lib/lead";
import { useCartStore } from "@/store/cart-store";
import { markOfferClosed, markOfferDone, offerState, useLeadStore } from "@/store/lead-store";

const START_KEY = "np_lead_offer_start";
/** Nothing opens in the first seconds, whatever the visitor does. */
const CALM_MS = 5000;

/**
 * The pop-up offer (CMS Global → "Спливаюча пропозиція"): a card in the corner that names what the customer gets on this
 * page (laminate, doors, roll floors, the rest) and takes the phone number right there. It opens after N seconds on the
 * site, on the second product, or when the mouse leaves for the browser tabs; never over the cart or the request form.
 * Closed, it becomes a small button in the corner (see offerState for the pauses).
 */
export default function LeadOffer({ offer, phone: shopPhone }: { offer: Offer; phone?: string }) {
  const [view, setView] = useState<"none" | "card" | "button">("none");
  const [leaving, setLeaving] = useState(false);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const after = useRef<(() => void) | null>(null);
  const pathname = usePathname();
  const formOpen = useLeadStore((state) => state.request !== null);
  const product = useLeadStore((state) => state.product);
  const viewed = useLeadStore((state) => state.viewed.length);
  const cartOpen = useCartStore((state) => state.isOpen);

  const category = product?.category ?? pathname.match(/^\/catalog\/([^/]+)/)?.[1];
  const section = offerPage(category);
  const copy = section ? offer.pages[section] : offer;

  useEffect(() => {
    if (!offer.enabled || view !== "none") return;
    const state = offerState();
    if (state === "hidden") return;
    let start = Date.now();
    try {
      start = Number(sessionStorage.getItem(START_KEY)) || start;
      sessionStorage.setItem(START_KEY, String(start));
    } catch {}
    const mounted = Date.now();
    if (state === "button") {
      const timer = setTimeout(() => setView("button"), 0);
      return () => clearTimeout(timer);
    }
    const show = () => setView((current) => current === "none" && offerState() === "open" ? "card" : current);
    const wait = viewed >= 2 ? CALM_MS : Math.max(CALM_MS, start + offer.delaySeconds * 1000 - mounted);
    const timer = setTimeout(show, wait);
    const leave = (event: MouseEvent) => { if (!event.relatedTarget && event.clientY <= 0 && Date.now() - start > CALM_MS) show(); };
    document.addEventListener("mouseout", leave);
    return () => { clearTimeout(timer); document.removeEventListener("mouseout", leave); };
  }, [offer.enabled, offer.delaySeconds, viewed, view]);

  useEffect(() => {
    if (view === "card") trackEvent("lead_offer_shown", { page: location.pathname });
  }, [view]);

  // A request sent from the form or an order placed meanwhile: the offer has done its job.
  const blocked = formOpen || cartOpen || pathname.startsWith("/checkout");
  useEffect(() => {
    if (blocked || view === "none" || sentTo || offerState() !== "hidden") return;
    const timer = setTimeout(() => setView("none"), 0);
    return () => clearTimeout(timer);
  }, [blocked, view, sentTo]);

  if (view === "none" || blocked) return null;

  if (view === "button") {
    return (
      <button type="button" onClick={() => setView("card")} aria-label={copy.title}
        className="lead-offer-tab fixed right-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 flex size-12 items-center justify-center gap-2 bg-[#e53935] text-fs13 font-bold text-white shadow-[0_8px_24px_#00000040] transition-colors hover:bg-[#c62828] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a1a] sm:right-5 sm:bottom-5 sm:w-auto sm:px-4">
        <LineIcon name={copy.kind === "measure" ? "ruler" : "phone"} className="w-5" />
        <span className="hidden sm:inline">{copy.buttonLabel}</span>
      </button>
    );
  }

  // Plays the exit animation, then leaves the button (reduced motion: no animation, no animationend → at once).
  const close = () => {
    if (!sentTo) markOfferClosed();
    const done = () => { setLeaving(false); setView(sentTo ? "none" : "button"); };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) done(); else { after.current = done; setLeaving(true); }
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    const number = normalizePhone(phone);
    if (!number) { setError("Введіть номер, напр. 067 123 45 67"); return; }
    setSending(true); setError("");
    const website = String(new FormData(event.currentTarget).get("website") ?? "");
    try {
      await sendLead({ kind: copy.kind, phone, comment: `Пропозиція: ${copy.title}`, productName: product?.name, page: (location.pathname + location.search).slice(0, 300), source: "popup", website });
      trackEvent("generate_lead", { method: "popup", lead_kind: copy.kind, source: "popup", page: pathname });
      markOfferDone();
      setSentTo(number);
    } catch (failure) {
      setError((failure as Error).message);
    } finally { setSending(false); }
  };

  return (
    <aside aria-labelledby="lead-offer-title" data-leaving={leaving || undefined}
      onKeyDown={(event) => { if (event.key === "Escape") close(); }}
      onAnimationEnd={(event) => { if (event.target === event.currentTarget && leaving) after.current?.(); }}
      className="lead-offer fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 overflow-hidden bg-[#1a1a1a] p-4 text-white shadow-[0_16px_48px_#00000059] sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[380px] sm:p-6">
      {/* The red line on top keeps running while the offer waits (see .lead-offer-line). */}
      <span aria-hidden="true" className="lead-offer-line absolute inset-x-0 top-0 h-[3px] bg-[#e53935]" />
      <button type="button" onClick={close} aria-label="Закрити пропозицію" className="absolute top-1.5 right-1.5 z-10 flex size-11 items-center justify-center text-[#bdbdbd] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-[#e53935]">
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      </button>
      {sentTo ? (
        <div role="status">
          <p id="lead-offer-title" className="pr-9 font-['Outfit',sans-serif] text-xl leading-tight font-bold">Дякуємо, заявку прийнято</p>
          <p className="mt-2 text-fs13 leading-relaxed text-[#cfcfcf]">Менеджер передзвонить на {sentTo} у робочий час.</p>
        </div>
      ) : (
        <>
          <p id="lead-offer-title" className="lead-offer-item pr-9 font-['Outfit',sans-serif] text-xl leading-tight font-bold sm:text-2xl">{copy.title}</p>
          <p className="lead-offer-item mt-2 text-fs13 leading-relaxed text-[#cfcfcf]">{copy.text}</p>
          <form onSubmit={submit} noValidate className="lead-offer-item mt-3 flex flex-col gap-2 sm:mt-4">
            <input type="tel" inputMode="tel" autoComplete="tel" name="phone" aria-label="Ваш телефон" placeholder="067 123 45 67" value={phone}
              aria-invalid={Boolean(error)} aria-describedby={error ? "lead-offer-error" : undefined}
              onChange={(event) => { setPhone(event.target.value); setError(""); }}
              className="h-12 w-full border border-white bg-white px-3 text-base text-[#1a1a1a] outline-none placeholder:text-[#767676] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e53935]" />
            {error && <p id="lead-offer-error" role="alert" className="text-fs12 text-[#ff9c94]">{error}</p>}
            {/* Not for people: bots that fill every field are dropped by /api/lead. */}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] size-px opacity-0" />
            <button type="submit" disabled={sending}
              className="lead-offer-cta relative flex min-h-12 items-center justify-center overflow-hidden bg-[#e53935] px-3 text-center text-fs15 leading-tight font-bold transition-colors hover:bg-[#c62828] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60">
              {sending ? "Надсилаю…" : copy.buttonLabel}
            </button>
          </form>
          <p className="lead-offer-item mt-2.5 flex flex-wrap justify-between gap-x-3 gap-y-1 text-fs12 text-[#bdbdbd]">
            {offer.note && <span>{offer.note}</span>}
            {shopPhone && <a href={`tel:${shopPhone.replace(/[^+\d]/g, "")}`} onClick={() => trackEvent("phone_click", { source: "popup" })} className="font-semibold text-white underline underline-offset-2">{shopPhone}</a>}
          </p>
        </>
      )}
    </aside>
  );
}
