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
 * When the pop-up offer may open by itself again: a day after it was closed, 30 days after a request or an order.
 * During the day after closing a small button in the corner opens it; after a request there is no button either.
 */
const CLOSED_KEY = "np_offer_closed", DONE_KEY = "np_offer_done";
const DAY = 24 * 60 * 60 * 1000;
const within = (key: string, time: number) => { try { return Date.now() - Number(localStorage.getItem(key) || 0) < time; } catch { return false; } };
const mark = (key: string) => { try { localStorage.setItem(key, String(Date.now())); } catch {} };
export const offerState = (): "open" | "button" | "hidden" => within(DONE_KEY, 30 * DAY) ? "hidden" : within(CLOSED_KEY, DAY) ? "button" : "open";
export const markOfferClosed = () => mark(CLOSED_KEY);
export const markOfferDone = () => mark(DONE_KEY);
