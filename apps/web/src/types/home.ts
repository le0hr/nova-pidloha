export interface HomeCategory {
  name: string;
  href: string;
  image: string | null;
  parentName?: string;
  description?: string;
}

/** One carousel column of «Наші категорії», as set in CMS Global. */
export interface HomeCategoryColumn {
  title: string;
  categories: HomeCategory[];
}

export interface HomeProduct {
  name: string;
  href: string;
  image: string | null;
  /** Tall photos (doors) are shown whole instead of cropped. */
  imagePortrait?: boolean;
  /** Short product description from the CMS, if filled in. */
  description?: string;
  price: number | null;
  /** Price unit, e.g. "м²" for floor coverings. */
  unit?: string;
  /** Fallback plate when the product has no CMS badges. */
  badge?: string;
  badges?: import("@/lib/catalog/badges").Badge[];
}

/** One carousel column of «Популярні товари», as set in CMS Global. */
export interface HomeProductColumn {
  title: string;
  products: HomeProduct[];
}

export interface HeroBlock {
  type: string;
  text?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  url?: string;
  format?: string;
  children?: HeroBlock[];
}

export interface HeroSlide {
  body?: HeroBlock[];
  badge?: string;
  mobileImage?: string;
  alignment?: "left" | "center" | "right";
  /** "image": a ready-made banner picture only (no overlay, no text), linked to `href`. */
  kind: "promotion" | "map" | "image";
  title: string;
  eyebrow?: string;
  description?: string;
  mobileDescription?: string;
  image?: string;
  imageAlt?: string;
  label?: string;
  href?: string;
  secondaryLabel?: string;
  secondaryHref?: string;
  mapEmbedUrl?: string;
  mapTitle?: string;
}

/** Block «Про компанію» on the home page (CMS Global → homeAbout). */
export type HomeAbout = {
  eyebrow: string;
  title: string;
  description?: string;
  /** Paragraphs. */
  text: string[];
  note?: string;
  stats: { value: string; label: string }[];
};
