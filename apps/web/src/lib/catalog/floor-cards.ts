/** Floors in the catalog: every colour is its own card (the product page still offers all colours of the collection). */
import { isFloorCategory } from "./floor";

type Named = { name: string | null } | null;
export type ColorRow = {
  slug: string; active: boolean | null; price: string | number | null; popularity?: number | null; createdAt?: string | null;
  image: { url: string } | null; decor?: Named; decor_color?: Named;
};
export type ColorCard<P> = { product: P; variation: ColorRow; name: string; price: number; popularity: number; createdAt: string };

/** A category page shows colours when everything in it is floor. */
export const isColorCatalog = (categorySlugs: string[]) => categorySlugs.length > 0 && categorySlugs.every(isFloorCategory);

/** "Ковролін AW Arran" + "Arran 31" → "Ковролін AW Arran 31"; otherwise "Egger Medium Aqua Дуб Баронія сірий". */
export function colorName(product: string, color: string | null | undefined): string {
  const words = product.trim().split(/\s+/), own = (color ?? "").trim().split(/\s+/).filter(Boolean);
  let overlap = Math.min(words.length, own.length);
  while (overlap > 0 && words.slice(-overlap).join(" ").toLowerCase() !== own.slice(0, overlap).join(" ").toLowerCase()) overlap -= 1;
  return [...words, ...own.slice(overlap)].join(" ");
}

/** One card per colour; variations of one colour (carpet: another price for another roll width) share the card at the lowest price. */
export function colorCards<P extends { name: string; product_variations: ColorRow[] }>(products: P[]): ColorCard<P>[] {
  return products.flatMap((product) => {
    const byColor = new Map<string, ColorCard<P>>();
    for (const variation of product.product_variations) {
      const price = Number(variation.price);
      if (variation.active === false || !(price > 0)) continue;
      const key = JSON.stringify([variation.decor?.name, variation.decor_color?.name]);
      const card = byColor.get(key), popularity = variation.popularity ?? 0;
      if (!card) {
        byColor.set(key, { product, variation, name: colorName(product.name, variation.decor_color?.name), price, popularity, createdAt: variation.createdAt ?? "" });
        continue;
      }
      const image = card.variation.image ?? variation.image;
      if (price < card.price) Object.assign(card, { variation, price });
      card.variation = { ...card.variation, image };
      card.popularity = Math.max(card.popularity, popularity);
    }
    return [...byColor.values()];
  });
}

/** The catalog `sort` value; by popularity colours without a photo come last. */
export function sortCards<P>(cards: ColorCard<P>[], sort: string | string[] | undefined): ColorCard<P>[] {
  const order: (a: ColorCard<P>, b: ColorCard<P>) => number = sort === "price_asc" ? (a, b) => a.price - b.price
    : sort === "price_desc" ? (a, b) => b.price - a.price
    : sort === "newest" ? (a, b) => b.createdAt.localeCompare(a.createdAt)
    : (a, b) => Number(!a.variation.image) - Number(!b.variation.image) || b.popularity - a.popularity;
  return [...cards].sort((a, b) => order(a, b) || a.variation.slug.localeCompare(b.variation.slug));
}
