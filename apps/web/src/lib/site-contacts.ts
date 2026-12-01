import { cache } from "react";
import { graphqlFetch } from "@/lib/client";
import { getShopLocations } from "@/lib/services/shop.service";
import type { ShopLocation } from "@/lib/catalog/shop-locations";
import { DEFAULT_LEAD_OFFER, type LeadOffer } from "@/lib/lead";

export type SiteContacts = {
  /** Main phone: CMS Global → phone, else the first showroom phone. */
  phone?: string;
  email?: string;
  shops: ShopLocation[];
};

/** Contacts from CMS Global (phone, email, showrooms); empty fields are simply not shown. */
export const getSiteContacts = cache(async (): Promise<SiteContacts> => {
  const [shops, global] = await Promise.all([
    getShopLocations(),
    graphqlFetch<{ global: { phone?: string | null; email?: string | null } | null }>(
      `query SiteContacts { global(status: PUBLISHED) { phone email } }`, undefined, { revalidate: 300 },
    ).then(data => data.global).catch(() => null),
  ]);
  return {
    phone: global?.phone?.trim() || shops.find(shop => shop.phone)?.phone,
    email: global?.email?.trim() || undefined,
    shops,
  };
});

export const telHref = (phone: string) => `tel:${phone.replace(/[^+\d]/g, "")}`;

/**
 * Online checkout switch (web env CHECKOUT_ENABLED=true). Off until payments are connected: the cart works,
 * the checkout pages and API answer "скоро", and the cart offers to order by phone.
 */
export const checkoutEnabled = () => process.env.CHECKOUT_ENABLED === "true";

/**
 * Pop-up offer from CMS Global → "Спливаюча пропозиція"; not filled → the default free-measurement text.
 * A separate query: a CMS without this field yet must not hide the phone and email above.
 */
export const getLeadOffer = cache(async (): Promise<LeadOffer> => {
  type Raw = { enabled?: boolean | null; title?: string | null; text?: string | null; buttonLabel?: string | null;
    consultationLabel?: string | null; note?: string | null; delaySeconds?: number | null };
  const raw = await graphqlFetch<{ global: { leadOffer?: Raw | null } | null }>(
    `query LeadOffer { global(status: PUBLISHED) { leadOffer { enabled title text buttonLabel consultationLabel note delaySeconds } } }`, undefined, { revalidate: 300 },
  ).then(data => data.global?.leadOffer).catch(() => null);
  return {
    enabled: raw?.enabled ?? DEFAULT_LEAD_OFFER.enabled,
    title: raw?.title?.trim() || DEFAULT_LEAD_OFFER.title,
    text: raw?.text?.trim() || DEFAULT_LEAD_OFFER.text,
    buttonLabel: raw?.buttonLabel?.trim() || DEFAULT_LEAD_OFFER.buttonLabel,
    consultationLabel: raw?.consultationLabel?.trim() || DEFAULT_LEAD_OFFER.consultationLabel,
    note: raw?.note?.trim() ?? DEFAULT_LEAD_OFFER.note,
    delaySeconds: Math.min(600, Math.max(3, raw?.delaySeconds ?? DEFAULT_LEAD_OFFER.delaySeconds)),
  };
});
