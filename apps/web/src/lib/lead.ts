/** Requests from the site: free measurement of doors (floors are not measured for free) or consultation (the CMS still knows the old "callback"). Saved in CMS → "Заявки", sent to the manager Telegram. */
export type LeadKind = "measure" | "consultation";
export type LeadSource = "popup" | "header" | "menu" | "product" | "cart" | "hero" | "catalog" | "about";

/** Links in CMS banners that open the request form instead of a page. */
export const LEAD_LINKS: Record<string, LeadKind> = { "#zamir": "measure", "#konsultatsiya": "consultation" };

export const LEAD_KINDS: Record<LeadKind, { tab: string; title: string; text: string; comment: string }> = {
  measure: {
    tab: "Замір дверей",
    title: "Безкоштовний замір дверей",
    text: "Залиште телефон — менеджер передзвонить і домовиться про зручний час. Майстер заміряє дверні прорізи й порахує двері в комплекті.",
    comment: "Скільки дверей? Напр. 3 міжкімнатні та 1 вхідні",
  },
  consultation: {
    tab: "Консультація",
    title: "Консультація",
    text: "Підкажемо з вибором, наявністю, комплектацією та монтажем.",
    comment: "Ваше питання (необов'язково)",
  },
};

/** Sections with a pop-up text of their own; every other page shows the general one. */
export type OfferPage = "laminate" | "roll" | "floor" | "doors";
export type OfferText = { title: string; text: string; buttonLabel: string; kind: LeadKind;
  /** Put into the form; none = «Цікавить пропозиція: <title>». */
  comment?: string;
  /** Shown only on product pages. */
  productOnly?: boolean;
  /** The next offers from the CMS; none = MORE_OFFERS. */
  more?: OfferText[];
  /** Ready answers from the CMS; none = offerReplies. */
  replies?: LeadAction[] };
/** Contact button settings from CMS Global → "Кнопка зв'язку"; empty fields fall back to the texts below. */
export type LeadOffer = OfferText & {
  enabled: boolean;
  delaySeconds: number;
  pages: Record<OfferPage, OfferText>;
};
/** Every title names what the customer gets. */
export const DEFAULT_LEAD_OFFER: LeadOffer = {
  enabled: true,
  title: "Безкоштовний замір дверей",
  text: "Приїдемо, виміряємо прорізи й порахуємо вартість. Залиште номер — домовимось про зручний час.",
  buttonLabel: "Записатися на замір",
  kind: "measure",
  delaySeconds: 10,
  pages: {
    laminate: { title: "Безкоштовна укладка ламінату", text: "Купуєте ламінат у нас — укладка за наш рахунок. Залиште номер, розкажемо умови й порахуємо матеріал.",
      buttonLabel: "Хочу безкоштовну укладку", kind: "consultation" },
    roll: { title: "Відріжемо точно під вашу кімнату", text: "Залиште номер — порахуємо відріз і вартість за вашими розмірами.",
      buttonLabel: "Порахувати вартість", kind: "consultation" },
    floor: { title: "Порахуємо підлогу на вашу кімнату", text: "Залиште номер — порахуємо упаковки й вартість за вашими розмірами.",
      buttonLabel: "Порахувати вартість", kind: "consultation" },
    doors: { title: "Безкоштовний замір дверей", text: "Виміряємо прорізи й порахуємо двері з коробкою та лиштвою. Залиште номер — домовимось про час.",
      buttonLabel: "Записатися на замір", kind: "measure" },
  },
};
/** More offers that take turns in the message after the main one of the section (CMS); each names what the customer gets. */
const SHOWROOM: OfferText = { title: "Подивіться наживо", text: "Зразки підлоги та двері — у двох виставкових залах у Черкасах.", buttonLabel: "Домовитися про візит", kind: "consultation",
  comment: "Хочу подивитися зразки в магазині" };
const MORE_OFFERS: Record<OfferPage | "other", OfferText[]> = {
  laminate: [
    { title: "Підоснова в подарунок", text: "До ламінату з позначкою «Підоснова в подарунок» — підоснова безкоштовно.", buttonLabel: "Дізнатися деталі", kind: "consultation" },
    SHOWROOM,
  ],
  roll: [{ ...SHOWROOM, text: "Лінолеум і ковролін можна подивитися й помацати у виставкових залах у Черкасах." }],
  floor: [SHOWROOM],
  doors: [
    { title: "Двері під ключ", text: "Порахуємо коробку, лиштву, добірні дошки й фурнітуру під ваш проріз.", buttonLabel: "Порахувати комплект", kind: "consultation",
      comment: "Порахуйте двері з коробкою, лиштвою та фурнітурою" },
    { ...SHOWROOM, text: "Понад сотню дверей можна подивитися й відчинити у виставкових залах у Черкасах." },
  ],
  other: [
    { title: "Безкоштовна укладка ламінату", text: "Купуєте ламінат у нас — укладемо безкоштовно.", buttonLabel: "Хочу безкоштовну укладку", kind: "consultation" },
    SHOWROOM,
  ],
};
const IN_STOCK_OFFER: OfferText = { title: "Уточнимо наявність", text: "Перевіримо залишок і строк доставки саме цього товару.", buttonLabel: "Уточнити", kind: "consultation",
  comment: "Цікавить наявність цього товару", productOnly: true };
/** The section's own offer first, then those of the CMS, or else availability (on a product page) and the usual ones; no title twice. */
export function offerVariants(main: OfferText, section: OfferPage | undefined, product: boolean): OfferText[] {
  const more = main.more ?? [IN_STOCK_OFFER, ...MORE_OFFERS[section ?? "other"]];
  const list = [main, ...more.filter(item => product || !item.productOnly)];
  return list.filter((item, index) => list.findIndex(other => other.title === item.title) === index);
}

/** Section of a category address ("pidloha-laminat"); undefined = the general text. */
export function offerPage(categorySlug: string | null | undefined): OfferPage | undefined {
  const slug = categorySlug ?? "";
  return slug.startsWith("pidloha-laminat") ? "laminate" : /^pidloha-(linoleum|kovrolin)/.test(slug) ? "roll" : /^pidloha(-|$)/.test(slug) ? "floor" : /^dveri(-|$)/.test(slug) ? "doors" : undefined;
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
export const DEFAULT_LEAD_ACTIONS: LeadAction[] = [{ label: "Безкоштовний замір дверей", kind: "measure" }];

/** Ready answers in the message of the contact button; the comment goes into the form as the customer's own words. */
const CALL_ME: LeadAction = { label: "Передзвоніть мені", kind: "consultation", comment: "Передзвоніть мені, будь ласка" };
const IN_STOCK: LeadAction = { label: "Чи є в наявності?", kind: "consultation", comment: "Цікавить наявність цього товару" };
const IN_STOCK_ANY: LeadAction = { ...IN_STOCK, comment: "Цікавить наявність. Що саме: " };
const REPLIES: Record<OfferPage | "other", LeadAction[]> = {
  laminate: [
    { label: "Хочу безкоштовну укладку", kind: "consultation", comment: "Хочу ламінат із безкоштовною укладкою" },
    { label: "Порахуйте на мою кімнату", kind: "consultation", comment: "Порахуйте ламінат на мою кімнату. Площа, м²: " },
  ],
  roll: [
    { label: "Порахуйте на мою кімнату", kind: "consultation", comment: "Порахуйте відріз. Розміри кімнати, м: " },
    IN_STOCK_ANY,
  ],
  floor: [
    { label: "Порахуйте на мою кімнату", kind: "consultation", comment: "Порахуйте підлогу на мою кімнату. Площа, м²: " },
    IN_STOCK_ANY,
  ],
  doors: [
    { label: "Хочу безкоштовний замір", kind: "measure", comment: "Хочу безкоштовний замір дверей" },
    { label: "Порахуйте двері в комплекті", kind: "consultation", comment: "Порахуйте двері з коробкою та лиштвою. Кількість дверей: " },
  ],
  other: [
    { label: "Хочу замір дверей", kind: "measure", comment: "Хочу безкоштовний замір дверей" },
    { label: "Хочу оформити замовлення", kind: "consultation", comment: "Хочу оформити замовлення" },
  ],
};
/** Three answers: the section's own, on a product page the second asks about its availability, the last is a call back. */
export function offerReplies(section: OfferPage | undefined, product: boolean): LeadAction[] {
  const [first, second] = REPLIES[section ?? "other"];
  return [first, product ? IN_STOCK : second, CALL_ME];
}

/** +380XXXXXXXXX from what a person types ("067 123 45 67", "+38 (067) 123-45-67"); "" when it is not a Ukrainian number. */
export function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const local = digits.startsWith("380") ? digits.slice(3) : digits.startsWith("80") ? digits.slice(2) : digits.startsWith("0") ? digits.slice(1) : digits;
  return /^\d{9}$/.test(local) ? `+380${local}` : "";
}
