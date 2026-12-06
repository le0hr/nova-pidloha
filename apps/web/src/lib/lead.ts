/** Requests from the site: free measurement or consultation (the CMS still knows the old "callback"). Saved in CMS → "Заявки", sent to the manager Telegram. */
export type LeadKind = "measure" | "consultation";
export type LeadSource = "popup" | "header" | "menu" | "product" | "cart" | "hero";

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

/** Pop-up offer settings from CMS Global → "Спливаюча пропозиція"; empty fields fall back to these texts. */
export type LeadOffer = {
  enabled: boolean; title: string; text: string; buttonLabel: string; consultationLabel: string;
  /** Small line under the buttons; empty = none. */
  note: string;
  delaySeconds: number;
};
export const DEFAULT_LEAD_OFFER: LeadOffer = {
  enabled: true,
  title: "Не знаєте, що обрати?",
  text: "Підкажемо по телефону або приїдемо й виміряємо безкоштовно. Без передоплати й зобов'язань.",
  buttonLabel: "Безкоштовний замір",
  consultationLabel: "Консультація",
  note: "",
  delaySeconds: 30,
};

/** +380XXXXXXXXX from what a person types ("067 123 45 67", "+38 (067) 123-45-67"); "" when it is not a Ukrainian number. */
export function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const local = digits.startsWith("380") ? digits.slice(3) : digits.startsWith("80") ? digits.slice(2) : digits.startsWith("0") ? digits.slice(1) : digits;
  return /^\d{9}$/.test(local) ? `+380${local}` : "";
}
