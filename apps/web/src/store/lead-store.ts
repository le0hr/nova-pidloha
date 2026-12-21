import { create } from "zustand";
import type { LeadKind, LeadSource } from "@/lib/lead";

export type LeadRequest = { kind: LeadKind; source: LeadSource; productName?: string;
  /** Already filled in the form; the person can change it. */
  comment?: string };

/** One request dialog per page; any button opens it with its own kind and source. */
type LeadState = {
  request: LeadRequest | null;
  openLead: (request: LeadRequest) => void;
  closeLead: () => void;
  /** The product page being viewed, for the text of the pop-up offer. */
  product: LeadProduct | null;
  /** Different products opened during this visit of the site. */
  viewed: string[];
  viewProduct: (product: LeadProduct | null) => void;
};
export type LeadProduct = { slug: string; name: string; category?: string };

export const useLeadStore = create<LeadState>((set) => ({
  request: null,
  openLead: (request) => set({ request }),
  closeLead: () => set({ request: null }),
  product: null,
  viewed: [],
  viewProduct: (product) => set((state) => ({ product, viewed: !product || state.viewed.includes(product.slug) ? state.viewed : [...state.viewed, product.slug] })),
}));

/**
 * When the message next to the contact button (LeadOffer) may come again: an hour after the form was opened but not sent,
 * two hours after it was closed, a day after a messenger or the phone was opened, 30 days after a request or an order. The button always stays.
 */
const QUIET_KEY = "np_bubble_quiet_until";
const HOUR = 60 * 60 * 1000;
export const OFFER_PAUSE = { formOpened: HOUR, closed: 2 * HOUR, contacted: 24 * HOUR, done: 30 * 24 * HOUR };
/** `next dev`: a minute at most, so the message can be tried again. */
const DEV_PAUSE = process.env.NODE_ENV === "development" ? 60 * 1000 : Infinity;
const quietUntil = () => { try { return Number(localStorage.getItem(QUIET_KEY)) || 0; } catch { return 0; } };
export const offerAllowed = () => Date.now() >= quietUntil();
/** A shorter pause never cuts a longer one. */
export function pauseOffer(time: number) {
  try { localStorage.setItem(QUIET_KEY, String(Math.max(quietUntil(), Date.now() + Math.min(time, DEV_PAUSE)))); } catch {}
}
