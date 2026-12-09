/** Query inputs for category product listings. */
export type FilterGroup = {
  name: string;
  slug: string;
  type: 'select' | 'color' | 'price';
  filter_values: { name: string; slug: string; hex?: string }[];
  min?: number;
  max?: number;
};
export type CatalogParams = Record<string, string | string[] | undefined>;
export function pageNumber(value: string | string[] | null | undefined): number {
  const number = Number(Array.isArray(value) ? value[0] : value);
  return Number.isSafeInteger(number) && number > 0 ? number : 1;
}
function numberValue(value: string | null | undefined): number | undefined {
  if (value == null || value.trim() === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}
/** Chosen price ranges (one per price group). */
export function priceRanges(params: CatalogParams, groups: FilterGroup[]): { lower?: number; upper?: number }[] {
  const first = (value: CatalogParams[string]) => Array.isArray(value) ? value[0] : value;
  const slugs = new Set(['price', ...groups.filter(group => group.type === 'price').map(group => group.slug)]);
  return [...slugs].flatMap(slug => {
    const min = numberValue(first(params[`${slug}_min`]));
    const max = numberValue(first(params[`${slug}_max`]));
    if (min === undefined && max === undefined) return [];
    const [lower, upper] = min !== undefined && max !== undefined ? [Math.min(min, max), Math.max(min, max)] : [min, max];
    return [{ lower, upper }];
  });
}
/** `price: false` leaves the price out: floor colours are compared with it one by one. */
export function buildProductFilters(params: CatalogParams, groups: FilterGroup[], categorySlugs: string[], { price = true }: { price?: boolean } = {}) {
  const and: Record<string, unknown>[] = [
    { category: { slug: { in: categorySlugs } } },
    { or: [{ active: { eq: true } }, { active: { null: true } }] },
  ];
  for (const group of groups) {
    if (group.type === 'price') continue;
    const raw = params[group.slug];
    const allowed = new Set(group.filter_values.map(v => v.slug));
    const values = (Array.isArray(raw) ? raw : [raw ?? '']).flatMap(v => v.split(',')).filter(v => allowed.has(v));
    if (values.length) and.push({ filter_values: { slug: { in: values }, filter_group: { slug: { eq: group.slug } } } });
  }
  // Product price is the minimum active variation price (set by the importer), so the CMS can filter on it.
  for (const { lower, upper } of price ? priceRanges(params, groups) : []) {
    and.push({ price: { ...(lower !== undefined ? { gte: lower } : {}), ...(upper !== undefined ? { lte: upper } : {}) } });
  }
  return { and };
}
