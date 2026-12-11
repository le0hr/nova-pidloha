import { normalizeHero } from "@/lib/catalog/hero";
import { categoryHref, categoryImage, categoryRoot, type Category } from "@/lib/catalog/categories";
import { getCategories } from "@/lib/services/category.service";
import { priceUnit } from "@/lib/catalog/floor";
import { BADGE_FIELDS, productBadges, type RawBadge } from "@/lib/catalog/badges";
import { graphqlFetch, mediaUrl } from "@/lib/client";
import { clip } from "@/lib/seo";
import type { HomeAbout, HomeCategory, HomeCategoryColumn, HomeProduct, HomeProductColumn } from "@/types/home";

type CmsProduct = {
  name: string;
  slug: string;
  shortDescription: string | null;
  price: string | number | null;
  image: Media | null;
  category: { name: string | null; slug: string | null } | null;
  badges: RawBadge[] | null;
  product_variations: { price: string | number | null; image: Media | null }[];
};
type Media = { url: string; width: number | null; height: number | null };

function cardCaption(description: string | null | undefined): string {
  const first = plainText(String(description ?? "").split(/\n\s*\n/)[0]) ?? "";
  return clip(first.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? first, 90);
}

const PRODUCT_FIELDS = `
  name slug shortDescription price ${BADGE_FIELDS} image { url width height } category { name slug }
  # Media fields are not filterable and variation price is a string, so pick price/image in JS.
  product_variations(filters: {active: {ne: false}}, pagination: {limit: 50}, sort: ["documentId:asc"]) {
    price image { url width height }
  }`;

function homeProduct(product: CmsProduct): HomeProduct {
  const variations = product.product_variations ?? [];
  const variationPrices = variations
    .filter(variation => variation.price != null && variation.price !== "")
    .map(variation => Number(variation.price))
    .filter(value => Number.isFinite(value) && value >= 0);
  const price = product.price != null ? Number(product.price) : variationPrices.length ? Math.min(...variationPrices) : null;
  const image = product.image?.url ? product.image : variations.find(variation => variation.image?.url)?.image;
  return {
    name: product.name,
    href: `/product/${encodeURIComponent(product.slug)}`,
    image: image ? mediaUrl(image.url) : null,
    imagePortrait: !!image?.width && !!image.height && image.height / image.width > 1.15,
    price: price !== null && Number.isFinite(price) && price >= 0 ? price : null,
    unit: priceUnit(product.category?.slug),
    description: product.shortDescription?.trim() || undefined,
    badges: productBadges(product.badges),
    badge: "Рекомендуємо",
  };
}

/**
 * Columns of «Популярні товари» from CMS Global, exactly as chosen there (in the CMS order).
 * Switched-off products are skipped; empty columns are dropped.
 */
export async function getHomeProducts(): Promise<HomeProductColumn[]> {
  try {
    const data = await graphqlFetch<{ global: { homeProducts: { title: string | null; products: CmsProduct[] }[] | null } | null }>(`
      query GetHomeProducts {
        global(status: PUBLISHED) {
          homeProducts { title products(filters: {active: {ne: false}}, pagination: {limit: 100}) { ${PRODUCT_FIELDS} } }
        }
      }
    `, undefined, { revalidate: 60 });
    return (data.global?.homeProducts ?? []).map(column => {
      const products = column.products.filter(product => product.slug && product.name);
      return { title: column.title?.trim() || products[0]?.category?.name?.trim() || "", products: products.map(homeProduct) };
    }).filter(column => column.products.length);
  } catch (error) {
    console.error("Unable to load homepage products:", error instanceof Error ? error.message : error);
    return [];
  }
}

/** Richtext (markdown) description to a short plain line for the card. */
function plainText(markdown: string | null): string | undefined {
  const text = (markdown ?? "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s*(?:[-+]|\d+\.)\s+/gm, "")
    .replace(/[#>*_`~|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text || undefined;
}

/**
 * Columns of «Наші категорії» from CMS Global, exactly as chosen there (any class or subcategory, in the CMS order).
 * Categories that are unpublished or in a technical branch are skipped; empty columns are dropped.
 */
export async function getHomeCategories(): Promise<HomeCategoryColumn[]> {
  try {
    const [data, tree] = await Promise.all([
      graphqlFetch<{ global: { homeCategories: { title: string | null; categories: { documentId: string }[] }[] | null } | null }>(`
        query GetHomeCategories {
          global(status: PUBLISHED) { homeCategories { title categories(pagination: {limit: 100}) { documentId } } }
        }
      `, undefined, { revalidate: 60 }),
      getCategories(), // published, visible categories with photo and text
    ]);
    const byId = new Map(tree.map(category => [category.documentId, category]));
    return (data.global?.homeCategories ?? []).map(column => {
      const categories = column.categories.map(({ documentId }) => byId.get(documentId)).filter((item): item is Category => !!item)
        .map((category): HomeCategory => {
          const root = categoryRoot(tree, category);
          return {
            name: category.name,
            href: categoryHref(category.slug),
            image: categoryImage(category, tree),
            // Badge: the class of a subcategory.
            parentName: root.documentId !== category.documentId ? root.name : undefined,
            // The card shows a caption: the first sentence of the category text (the full text is on the category page).
            description: cardCaption(category.description),
          };
        });
      const first = categories[0];
      return { title: column.title?.trim() || first?.parentName || first?.name || "", categories };
    }).filter(column => column.categories.length);
  } catch (error) {
    console.error("Unable to load homepage categories:", error instanceof Error ? error.message : error);
    return [];
  }
}
 
/** Promo ticker from CMS Global; null when switched off or not filled in (or the CMS is older than the field). */
export async function getPromoTicker(): Promise<import("@/components/home/Promotion").PromoTicker | null> {
  try {
    const data = await graphqlFetch<{ global: { promoTicker: ({ enabled?: boolean | null } & Record<string, string | boolean | null | undefined>) | null } | null }>(`
      query PromoTicker { global(status: PUBLISHED) { promoTicker { enabled label highlight text note url } } }`, undefined, { revalidate: 60 });
    const promo = data.global?.promoTicker;
    if (!promo?.enabled) return null;
    const value = (key: string) => (typeof promo[key] === "string" ? (promo[key] as string).trim() : "") || undefined;
    return { label: value("label"), highlight: value("highlight"), text: value("text"), note: value("note"), url: value("url") };
  } catch {
    return null;
  }
}

export async function getHomeHero(): Promise<import("@/types/home").HeroSlide[]> {
  try {
    const data = await graphqlFetch<{ global: import("@/lib/catalog/hero").HeroSettings | null }>(`
      query GetHomeHero {
        global {
          heroEnabled
          heroSlides {
            enabled kind title eyebrow description mobileDescription body badge alignment
            mobileImage { url }
            image { url }
            imageAlt buttonLabel buttonUrl secondaryButtonLabel secondaryButtonUrl
            mapEmbedUrl mapTitle
          }
        }
      }
    `, undefined, { revalidate: 60 });
    return normalizeHero(data.global);
  } catch (error) {
    console.error("Unable to load homepage hero:", error instanceof Error ? error.message : error);
    return normalizeHero(null);
  }
}

const DEFAULT_ABOUT: HomeAbout = {
  eyebrow: "Про компанію",
  title: "Професіонали своєї справи",
  description: "Ми створюємо простір, в якому хочеться жити. Кожен рулон вінілу та кожне дверне полотно підібрані з думкою про довговічність.",
  text: ["За 15 років роботи ми допомогли жителям Черкас та області створити бездоганні підлоги та встановити надійні міжкімнатні двері. Ми не просто продаємо матеріали — ми забезпечуємо комплексний супровід від вибору до монтажу."],
  note: "Офіційний дилер брендів Kronospan, Classen, Rocko, Porta.",
  stats: [
    { value: "15", label: "Років роботи" },
    { value: "200 000", label: "м² підлогового покриття вкладено" },
    { value: "37 000", label: "Дверних полотен встановлено" },
    { value: "2", label: "Великі магазини у Черкасах" },
  ],
};

/** Block «Про компанію» from CMS Global; not filled (or the CMS is older than the field) → the default texts, switched off → null. */
export async function getHomeAbout(): Promise<HomeAbout | null> {
  type Raw = { [key in "eyebrow" | "title" | "description" | "text" | "note"]?: string | null } & { enabled?: boolean | null; stats?: { value?: string | null; label?: string | null }[] | null };
  const raw = await graphqlFetch<{ global: { homeAbout?: Raw | null } | null }>(`
    query HomeAbout { global(status: PUBLISHED) { homeAbout { enabled eyebrow title description text note stats { value label } } } }`, undefined, { revalidate: 60 },
  ).then(data => data.global?.homeAbout).catch(() => null);
  if (!raw) return DEFAULT_ABOUT;
  if (raw.enabled === false) return null;
  return {
    eyebrow: raw.eyebrow?.trim() ?? "",
    title: raw.title?.trim() || DEFAULT_ABOUT.title,
    description: raw.description?.trim() || undefined,
    text: (raw.text ?? "").split(/\n\s*\n/).map(part => part.trim()).filter(Boolean),
    note: raw.note?.trim() || undefined,
    stats: (raw.stats ?? []).map(stat => ({ value: stat.value?.trim() ?? "", label: stat.label?.trim() ?? "" })).filter(stat => stat.value),
  };
}
