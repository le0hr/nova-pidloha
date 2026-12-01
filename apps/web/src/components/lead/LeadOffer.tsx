"use client";

import { useEffect, useRef, useState } from "react";
import LineIcon from "@/components/LineIcon";
import { trackEvent } from "@/lib/analytics";
import type { LeadOffer as Offer } from "@/lib/lead";
import { useCartStore } from "@/store/cart-store";
import { OFFER_PAUSE_MS, OFFER_SEEN_KEY, markOfferSeen, useLeadStore } from "@/store/lead-store";

const START_KEY = "np_lead_offer_start";

/**
 * The pop-up offer (CMS Global → "Спливаюча пропозиція"): a card in the corner after N seconds on the site
 * (counted across pages of one visit), not over the cart or the request form. Once shown (or after a request / order) → gone for 5 hours.
 * Two ways in: free measurement (main) and consultation; both open the request form on that tab.
 */
export default function LeadOffer({ offer }: { offer: Offer }) {
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const after = useRef<(() => void) | null>(null);
  const openLead = useLeadStore((state) => state.openLead);
  const formOpen = useLeadStore((state) => state.request !== null);
  const cartOpen = useCartStore((state) => state.isOpen);

  useEffect(() => {
    if (!offer.enabled) return;
    let start = Date.now();
    try {
      if (Date.now() - Number(localStorage.getItem(OFFER_SEEN_KEY) || 0) < OFFER_PAUSE_MS) return;
      start = Number(sessionStorage.getItem(START_KEY)) || start;
      sessionStorage.setItem(START_KEY, String(start));
    } catch {}
    const timer = setTimeout(() => setVisible(true), Math.max(0, start + offer.delaySeconds * 1000 - Date.now()));
    return () => clearTimeout(timer);
  }, [offer.enabled, offer.delaySeconds]);

  useEffect(() => {
    if (!visible) return;
    markOfferSeen(); // shown once: the next page loads within 5 hours skip it
    trackEvent("lead_offer_shown", { page: location.pathname });
  }, [visible]);

  if (!visible || formOpen || cartOpen) return null;
  // Plays the exit animation, then unmounts (reduced motion: no animation, no animationend → unmount at once).
  const close = (then?: () => void) => {
    markOfferSeen();
    const done = () => { setVisible(false); setLeaving(false); then?.(); };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) done(); else { setLeaving(true); after.current = done; }
  };
  const open = (kind: "measure" | "consultation") => close(() => openLead({ kind, source: "popup" }));

  return (
    <aside aria-labelledby="lead-offer-title" data-leaving={leaving || undefined}
      onAnimationEnd={(event) => { if (event.target === event.currentTarget && leaving) after.current?.(); }}
      className="lead-offer fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 overflow-hidden bg-[#1a1a1a] p-4 pr-11 text-white shadow-[0_16px_48px_#00000059] sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[360px] sm:p-6 sm:pr-12">
      {/* Phone: the two buttons side by side, one line each without icons, so the card stays low. The red line on top keeps running while the offer waits (see .lead-offer-line). */}
      <span aria-hidden="true" className="lead-offer-line absolute inset-x-0 top-0 h-[3px] bg-[#e53935]" />
      <button type="button" onClick={() => close()} aria-label="Закрити пропозицію" className="absolute top-1.5 right-1.5 flex size-10 items-center justify-center text-[#9e9e9e] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-[#e53935]">
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      </button>
      <p id="lead-offer-title" className="lead-offer-item font-['Outfit',sans-serif] text-lg leading-tight font-bold sm:text-xl">{offer.title}</p>
      <p className="lead-offer-item mt-1.5 line-clamp-3 text-fs12 leading-relaxed text-[#cfcfcf] sm:mt-2 sm:line-clamp-none sm:text-fs13">{offer.text}</p>
      <div className="lead-offer-item mt-3 -mr-7 grid grid-cols-[1.5fr_1fr] gap-2 sm:mt-4 sm:-mr-6 sm:grid-cols-1">
        <button type="button" onClick={() => open("measure")}
          className="lead-offer-cta relative flex min-h-11 items-center justify-center gap-2 overflow-hidden bg-[#e53935] px-1.5 text-center text-fs12 leading-tight font-bold transition-colors hover:bg-[#c62828] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:min-h-12 sm:text-fs15">
          <LineIcon name="ruler" className="lead-offer-ruler hidden w-5 shrink-0 sm:block" />{offer.buttonLabel}
        </button>
        <button type="button" onClick={() => open("consultation")}
          className="flex min-h-11 items-center justify-center gap-2 border border-white/80 px-1.5 text-center text-fs12 leading-tight font-semibold transition-colors hover:bg-white hover:text-[#1a1a1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:min-h-12 sm:text-fs15">
          <LineIcon name="phone" className="lead-offer-phone hidden w-[18px] shrink-0 sm:block" />{offer.consultationLabel}
        </button>
      </div>
      {offer.note && <p className="lead-offer-item mt-2.5 text-center text-fs11 text-[#9e9e9e] sm:mt-3">{offer.note}</p>}
    </aside>
  );
}
