import { create } from "zustand";
import type { LeadKind, LeadSource } from "@/lib/lead";

export type LeadRequest = { kind: LeadKind; source: LeadSource; productName?: string };

/** One request dialog per page; any button opens it with its own kind and source. */
type LeadState = {
  request: LeadRequest | null;
  openLead: (request: LeadRequest) => void;
  closeLead: () => void;
};

export const useLeadStore = create<LeadState>((set) => ({
  request: null,
  openLead: (request) => set({ request }),
  closeLead: () => set({ request: null }),
}));

/** The pop-up offer stays away for 5 hours after it was shown, a request was sent or an order was placed. */
export const OFFER_SEEN_KEY = "np_lead_offer_seen";
export const OFFER_PAUSE_MS = 5 * 60 * 60 * 1000;
export const markOfferSeen = () => { try { localStorage.setItem(OFFER_SEEN_KEY, String(Date.now())); } catch {} };
