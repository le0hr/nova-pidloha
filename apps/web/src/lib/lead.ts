/** Requests from the site: free measurement or consultation (the CMS still knows the old "callback"). Saved in CMS → "Заявки", sent to the manager Telegram. */
export type LeadKind = "measure" | "consultation";
export type LeadSource = "popup" | "header" | "menu" | "product" | "cart" | "hero" | "catalog" | "about";

/** Links in CMS banners that open the request form instead of a page. */
export const LEAD_LINKS: Record<string, LeadKind> = { "#zamir": "measure", "#konsultatsiya": "consultation" };

export const LEAD_KINDS: Record<LeadKind, { tab: string; title: string; text: string; comment: string }> = {
  measure: {
    tab: "Замір",
    title: "Безкоштовний замір",
    text: "Залиште телефон — менеджер передзвонить і домовиться про зручний час. Майстер заміряє приміщення чи дверні прорізи й порахує, скільки потрібно матеріалу.",
    comment: "Що заміряти? Напр. 3 дверей або кімната 18 м²",
  },
  consultation: {
    tab: "Консультація",
    title: "Консультація",
    text: "Підкажемо з вибором, наявністю, комплектацією та монтажем.",
    comment: "Ваше питання (необов'язково)",
  },
};

/** Sections with a pop-up text of their own; every other page shows the general one. */
export type OfferPage = "laminate" | "roll" | "doors";
export type OfferText = { title: string; text: string; buttonLabel: string; kind: LeadKind };
/** Pop-up offer settings from CMS Global → "Спливаюча пропозиція"; empty fields fall back to the texts below. */
export type LeadOffer = OfferText & {
  enabled: boolean;
  /** Small line under the button; empty = none. */
  note: string;
  delaySeconds: number;
  pages: Record<OfferPage, OfferText>;
};
/** Every title names what the customer gets. */
export const DEFAULT_LEAD_OFFER: LeadOffer = {
  enabled: true,
  title: "Безкоштовний замір удома",
  text: "Приїдемо, виміряємо й порахуємо вартість. Залиште номер — домовимось про зручний час.",
  buttonLabel: "Записатися на замір",
  kind: "measure",
  note: "Без передоплати й зобов'язань",
  delaySeconds: 20,
  pages: {
    laminate: { title: "Безкоштовна укладка ламінату", text: "Купуєте ламінат у нас — укладка за наш рахунок. Залиште номер, розкажемо умови й порахуємо матеріал.",
      buttonLabel: "Хочу безкоштовну укладку", kind: "consultation" },
    roll: { title: "Відріжемо точно під вашу кімнату", text: "Залиште номер — порахуємо відріз і вартість за вашими розмірами.",
      buttonLabel: "Порахувати вартість", kind: "consultation" },
    doors: { title: "Безкоштовний замір дверей", text: "Виміряємо прорізи й порахуємо двері з коробкою та лиштвою. Залиште номер — домовимось про час.",
      buttonLabel: "Записатися на замір", kind: "measure" },
  },
};
/** Section of a category address ("pidloha-laminat"); undefined = the general text. */
export function offerPage(categorySlug: string | null | undefined): OfferPage | undefined {
  const slug = categorySlug ?? "";
  return slug.startsWith("pidloha-laminat") ? "laminate" : /^pidloha-(linoleum|kovrolin)/.test(slug) ? "roll" : /^dveri(-|$)/.test(slug) ? "doors" : undefined;
}

const LEAD_FAILED = "Не вдалося надіслати заявку. Зателефонуйте нам, будь ласка.";
/** Sends a request to /api/lead; throws an error with a text for the customer. */
export async function sendLead(lead: { kind: LeadKind; phone: string; source: LeadSource; page: string; name?: string; comment?: string; productName?: string; website?: string }) {
  const response = await fetch("/api/lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(lead) })
    .catch(() => { throw new Error(LEAD_FAILED); });
  const result = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(result.error || LEAD_FAILED);
}

/** One phrase of the header button (CMS Global → "Кнопка в шапці"): the form it opens and the comment already filled in. */
export type LeadAction = { label: string; kind: LeadKind; comment?: string };
export const DEFAULT_LEAD_ACTIONS: LeadAction[] = [{ label: "Безкоштовний замір", kind: "measure" }];

/** +380XXXXXXXXX from what a person types ("067 123 45 67", "+38 (067) 123-45-67"); "" when it is not a Ukrainian number. */
export function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const local = digits.startsWith("380") ? digits.slice(3) : digits.startsWith("80") ? digits.slice(2) : digits.startsWith("0") ? digits.slice(1) : digits;
  return /^\d{9}$/.test(local) ? `+380${local}` : "";
}
