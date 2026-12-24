import { cache } from "react";
import { graphqlFetch } from "@/lib/client";
import { getShopLocations } from "@/lib/services/shop.service";
import type { ShopLocation } from "@/lib/catalog/shop-locations";
import { telegramHref, viberHref } from "@/lib/messengers";
import { DEFAULT_LEAD_ACTIONS, DEFAULT_LEAD_OFFER, type LeadAction, type LeadOffer, type OfferPage, type OfferText } from "@/lib/lead";

export type SiteContacts = {
  /** Main phone: CMS Global → phone, else the first showroom phone. */
  phone?: string;
  email?: string;
  /** Ready links of the messenger buttons (see lib/messengers): the CMS value or the main phone. */
  viber?: string;
  telegram?: string;
  shops: ShopLocation[];
};

/**
 * Contacts from CMS Global (phone, email, messengers, showrooms); empty fields are simply not shown.
 * Messengers are a separate query: a CMS without those fields yet must not hide the phone and email.
 */
export const getSiteContacts = cache(async (): Promise<SiteContacts> => {
  const [shops, global, messengers] = await Promise.all([
    getShopLocations(),
    graphqlFetch<{ global: { phone?: string | null; email?: string | null } | null }>(
      `query SiteContacts { global(status: PUBLISHED) { phone email } }`, undefined, { revalidate: 60 },
    ).then(data => data.global).catch(() => null),
    graphqlFetch<{ global: { viber?: string | null; telegram?: string | null } | null }>(
      `query Messengers { global(status: PUBLISHED) { viber telegram } }`, undefined, { revalidate: 60 },
    ).then(data => data.global).catch(() => null),
  ]);
  const phone = global?.phone?.trim() || shops.find(shop => shop.phone)?.phone;
  return {
    phone,
    email: global?.email?.trim() || undefined,
    viber: viberHref(messengers?.viber, phone),
    telegram: telegramHref(messengers?.telegram, phone),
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
 * Contact button from CMS Global → "Кнопка зв'язку"; empty fields → the default texts, the sections have their own.
 * A separate query: a CMS without this field yet must not hide the phone and email above.
 */
export const getLeadOffer = cache(async (): Promise<LeadOffer> => {
  type RawText = { title?: string | null; text?: string | null; buttonLabel?: string | null };
  type Raw = RawText & { enabled?: boolean | null; delaySeconds?: number | null; pages?: (RawText & { page?: string | null })[] | null };
  const raw = await graphqlFetch<{ global: { leadOffer?: Raw | null } | null }>(
    `query LeadOffer { global(status: PUBLISHED) { leadOffer { enabled title text buttonLabel delaySeconds pages { page title text buttonLabel } } } }`, undefined, { revalidate: 60 },
  ).then(data => data.global?.leadOffer).catch(() => null);
  // Separate too: a CMS without the answers yet must not hide the texts above.
  type RawReplies = { replies?: RawAction[] | null };
  const own = await graphqlFetch<{ global: { leadOffer?: (RawReplies & { pages?: (RawReplies & { page?: string | null })[] | null }) | null } | null }>(
    `query LeadReplies { global(status: PUBLISHED) { leadOffer { replies { label preset comment } pages { page replies { label preset comment } } } } }`, undefined, { revalidate: 60 },
  ).then(data => data.global?.leadOffer).catch(() => null);
  const replies = (raw?: RawAction[] | null) => { const list = toActions(raw); return list.length ? list : undefined; };
  // Separate again, for a CMS without the next offers.
  type RawOffer = RawText & { preset?: string | null; comment?: string | null; productOnly?: boolean | null };
  type RawOffers = { offers?: RawOffer[] | null };
  const next = await graphqlFetch<{ global: { leadOffer?: (RawOffers & { pages?: (RawOffers & { page?: string | null })[] | null }) | null } | null }>(
    `query LeadNextOffers { global(status: PUBLISHED) { leadOffer { offers(pagination: { limit: 20 }) { ...item } pages { page offers(pagination: { limit: 20 }) { ...item } } } } }
    fragment item on ComponentHomeLeadOfferItem { title text buttonLabel preset comment productOnly }`, undefined, { revalidate: 60 },
  ).then(data => data.global?.leadOffer).catch(() => null);
  const more = (raw?: RawOffer[] | null): OfferText[] | undefined => {
    const list = (raw ?? []).filter(item => item.title?.trim() && item.buttonLabel?.trim()).map((item): OfferText => ({
      title: item.title!.trim(), text: item.text?.trim() ?? "", buttonLabel: item.buttonLabel!.trim(), kind: item.preset === "measure" ? "measure" : "consultation",
      comment: item.comment?.trim() || undefined, productOnly: item.productOnly ?? false,
    }));
    return list.length ? list : undefined;
  };
  const merge = (base: OfferText, own?: RawText | null): OfferText => ({
    title: own?.title?.trim() || base.title, text: own?.text?.trim() || base.text, buttonLabel: own?.buttonLabel?.trim() || base.buttonLabel, kind: base.kind,
  });
  const page = (name: OfferPage) => ({
    ...merge(DEFAULT_LEAD_OFFER.pages[name], raw?.pages?.find(item => item.page === name)),
    replies: replies(own?.pages?.find(item => item.page === name)?.replies),
    more: more(next?.pages?.find(item => item.page === name)?.offers),
  });
  return {
    ...merge(DEFAULT_LEAD_OFFER, raw),
    replies: replies(own?.replies),
    more: more(next?.offers),
    enabled: raw?.enabled ?? DEFAULT_LEAD_OFFER.enabled,
    delaySeconds: Math.min(600, Math.max(3, raw?.delaySeconds ?? DEFAULT_LEAD_OFFER.delaySeconds)),
    pages: { laminate: page("laminate"), roll: page("roll"), floor: page("floor"), doors: page("doors") },
  };
});

type RawAction = { label?: string | null; preset?: string | null; comment?: string | null };
const toActions = (raw?: RawAction[] | null) => (raw ?? []).filter(item => item.label?.trim()).map((item): LeadAction => ({
  label: item.label!.trim(), kind: item.preset === "measure" ? "measure" : "consultation", comment: item.comment?.trim() || undefined,
}));

/** Phrases of the header button from CMS Global → "Кнопка в шапці"; none → "Безкоштовний замір дверей". */
export const getLeadActions = cache(async (): Promise<LeadAction[]> => {
  const raw = await graphqlFetch<{ global: { headerActions?: RawAction[] | null } | null }>(
    `query LeadActions { global(status: PUBLISHED) { headerActions { label preset comment } } }`, undefined, { revalidate: 60 },
  ).then(data => data.global?.headerActions ?? []).catch(() => []);
  const actions = toActions(raw);
  return actions.length ? actions : DEFAULT_LEAD_ACTIONS;
});
