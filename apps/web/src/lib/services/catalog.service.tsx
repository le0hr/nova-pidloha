import { graphqlFetch, mediaUrl } from '@/lib/client';
import type { CatalogProduct } from '@/types/catalog';
import { isFloorCategory, priceUnit } from '@/lib/catalog/floor';
import { BADGE_FIELDS, productBadges, type RawBadge } from '@/lib/catalog/badges';
import { colorCards, isColorCatalog, sortCards, type ColorCard, type ColorRow } from '@/lib/catalog/floor-cards';
import { buildProductFilters, pageNumber, priceRanges, type CatalogParams, type FilterGroup } from '@/lib/catalog/state';

type PageInfo = { page: number; pageSize: number; pageCount: number; total: number };
/** Divisible by 2, 3 and 4 so every catalog grid layout ends with a full row. */
export const CATALOG_PAGE_SIZE = 24;
/** Must equal graphql maxLimit in apps/cms/config/plugins.ts: a shorter batch means the last one. */
const VARIATION_PAGE = 100;
type ProductItem = { name: string; slug: string; price: string | number | null; image: { url: string } | null;
  category?: { slug: string | null } | null;
  shortDescription?: string | null;
  badges?: RawBadge[] | null;
  product_variations: { active: boolean | null; price: string | number | null; image: { url: string } | null }[] };

export function catalogProduct(product: ProductItem): CatalogProduct {
  const variations = (product.product_variations ?? []).filter(v => v.active !== false);
  const price = product.price == null ? null : Number(product.price);
  const prices = variations.filter(v => v.price != null).map(v => Number(v.price)).filter(p => Number.isFinite(p) && p >= 0);
  const images = [product.image?.url, ...variations.map(v => v.image?.url)].filter((url): url is string => !!url);
  return { name: product.name, slug: product.slug,
    price: price !== null && Number.isFinite(price) ? price : prices.length ? Math.min(...prices) : 0,
    images: [...new Set(images)].map(mediaUrl), unit: priceUnit(product.category?.slug),
    square: isFloorCategory(product.category?.slug),
    description: product.shortDescription?.trim() || undefined,
    badges: productBadges(product.badges) };
}

/** CMS sort for the catalog URL `sort`; price uses product.price (= minimum active variation price). */
function catalogSort(sort: CatalogParams[string]): string[] {
  if (sort === 'newest') return ['createdAt:desc', 'documentId:asc'];
  if (sort === 'price_asc') return ['price:asc', 'documentId:asc'];
  if (sort === 'price_desc') return ['price:desc', 'documentId:asc'];
  return ['popularity:desc', 'documentId:asc'];
}

type FloorItem = Omit<ProductItem, 'product_variations'> & { product_variations: ColorRow[] };
const COLOR_FIELDS = 'slug active price popularity createdAt image { url } decor { name } decor_color { name }';

/** Colours of the floor products matching the filters. The whole list is read (cached like other CMS requests): a page is a mix of collections. */
async function floorCards(params: CatalogParams, groups: FilterGroup[], categorySlugs: string[]): Promise<ColorCard<FloorItem>[]> {
  const filters = buildProductFilters(params, groups, categorySlugs, { price: false });
  const variations = (start: string) => `product_variations(filters: {active: {ne: false}}, pagination: {start: ${start}, limit: ${VARIATION_PAGE}}, sort: ["documentId:asc"]) { ${COLOR_FIELDS} }`;
  const products: FloorItem[] = [];
  for (let start = 0; ; start += VARIATION_PAGE) {
    const { products: batch } = await graphqlFetch<{ products: FloorItem[] }>(`
      query FloorColors($filters: ProductFiltersInput, $start: Int!) {
        products(status: PUBLISHED, filters: $filters, pagination: {start: $start, limit: ${VARIATION_PAGE}}, sort: ["documentId:asc"]) {
          name slug price ${BADGE_FIELDS} image { url } category { slug } ${variations('0')}
        }
      }`, { filters, start });
    products.push(...batch);
    if (batch.length < VARIATION_PAGE) break;
  }
  await Promise.all(products.map(async (product) => {
    let batch = product.product_variations;
    while (batch.length === VARIATION_PAGE) {
      const next = await graphqlFetch<{ products: Pick<FloorItem, 'product_variations'>[] }>(`
        query FloorColorsMore($slug: String!, $start: Int!) {
          products(status: PUBLISHED, filters: {slug: {eq: $slug}}) { ${variations('$start')} }
        }`, { slug: product.slug, start: product.product_variations.length });
      batch = next.products[0]?.product_variations ?? [];
      product.product_variations.push(...batch);
    }
  }));
  const ranges = priceRanges(params, groups);
  return colorCards(products).filter(card => ranges.every(({ lower = 0, upper = Infinity }) => card.price >= lower && card.price <= upper));
}

const floorProduct = ({ product, variation, name, price }: ColorCard<FloorItem>): CatalogProduct => ({
  name, slug: product.slug, variation: variation.slug, price, images: variation.image ? [mediaUrl(variation.image.url)] : [],
  unit: priceUnit(product.category?.slug), square: true, badges: productBadges(product.badges),
});

export async function getProducts(params: CatalogParams, groups: FilterGroup[], categorySlugs: string[]): Promise<{ products: CatalogProduct[]; pagination: PageInfo }> {
  const page = pageNumber(params.page);
  if (isColorCatalog(categorySlugs)) {
    const cards = sortCards(await floorCards(params, groups, categorySlugs), params.sort);
    return { products: cards.slice((page - 1) * CATALOG_PAGE_SIZE, page * CATALOG_PAGE_SIZE).map(floorProduct),
      pagination: { page, pageSize: CATALOG_PAGE_SIZE, pageCount: Math.ceil(cards.length / CATALOG_PAGE_SIZE), total: cards.length } };
  }
  const filters = buildProductFilters(params, groups, categorySlugs);
  const sort = catalogSort(params.sort);
  const data = await graphqlFetch<{ products: ProductItem[]; products_connection: { pageInfo: PageInfo } }>(`
    query GetProducts($filters: ProductFiltersInput, $pagination: PaginationArg, $sort: [String]) {
      products(status: PUBLISHED, filters: $filters, pagination: $pagination, sort: $sort) {
        name slug price shortDescription ${BADGE_FIELDS} image { url } category { slug }
        product_variations(filters: {active: {ne: false}}, pagination: {start: 0, limit: 100}, sort: ["documentId:asc"]) { active price image { url } }
      }
      products_connection(status: PUBLISHED, filters: $filters, pagination: $pagination) {
        pageInfo { page pageSize pageCount total }
      }
    }`, { filters, pagination: { page, pageSize: CATALOG_PAGE_SIZE }, sort });
  // Fetch further variation pages only when a page came back full (100); smaller means it was the last one.
  await Promise.all(data.products.map(async (product) => {
    let batch = product.product_variations;
    while (batch.length === VARIATION_PAGE) {
      const next = await graphqlFetch<{ products: Pick<ProductItem, 'product_variations'>[] }>(`
        query CatalogVariations($slug: String!, $start: Int!) {
          products(status: PUBLISHED, filters: {slug: {eq: $slug}}) {
            product_variations(filters: {active: {ne: false}}, pagination: {start: $start, limit: 100}, sort: ["documentId:asc"]) {
              active price image { url }
            }
          }
        }`, { slug: product.slug, start: product.product_variations.length });
      batch = next.products[0]?.product_variations ?? [];
      product.product_variations.push(...batch);
    }
  }));
  return { products: data.products.map(catalogProduct), pagination: data.products_connection.pageInfo };
}

/** Only the number of products matching the filters (filter preview "Знайдено N"). */
export async function countProducts(params: CatalogParams, groups: FilterGroup[], categorySlugs: string[]): Promise<number> {
  if (isColorCatalog(categorySlugs)) return (await floorCards(params, groups, categorySlugs)).length;
  const data = await graphqlFetch<{ products_connection: { pageInfo: { total: number } } }>(`
    query CountProducts($filters: ProductFiltersInput) {
      products_connection(status: PUBLISHED, filters: $filters, pagination: {pageSize: 1}) { pageInfo { total } }
    }`, { filters: buildProductFilters(params, groups, categorySlugs) });
  return data.products_connection.pageInfo.total;
}

/** `details: false` skips value popularity and price bounds: enough to apply filters, much cheaper ("Показати ще"). */
export async function getFilters(categorySlugs: string[], productCategorySlugs: string[] = categorySlugs, { details = true }: { details?: boolean } = {}): Promise<FilterGroup[]> {
  const groups: FilterGroup[] = [];
  let page = 1;
  while (true) {
    const data = await graphqlFetch<{ filterGroups: (Omit<FilterGroup, 'type'> & { type: FilterGroup['type'] | 'boolean' })[]; filterGroups_connection: { pageInfo: { pageCount: number } } }>(`
      query CategoryFilters($slugs: [String], $page: Int!) {
        filterGroups(status: PUBLISHED, filters: {categories: {slug: {in: $slugs}}}, pagination: {page: $page, pageSize: 100}) {
          name slug type filter_values(pagination: {limit: 100}) { name slug }
        }
        filterGroups_connection(status: PUBLISHED, filters: {categories: {slug: {in: $slugs}}}, pagination: {page: $page, pageSize: 100}) { pageInfo { pageCount } }
      }`, { slugs: categorySlugs, page }, { revalidate: 60 });
    groups.push(...data.filterGroups.map(group => ({ ...group, type: group.type === "boolean" ? "select" as const : group.type })));
    if (page >= data.filterGroups_connection.pageInfo.pageCount) break;
    page += 1;
  }
  if (!details) return groups;
  // The kind of door or vinyl comes first: these groups replaced subcategories.
  const first = (group: FilterGroup) => Number(["konstruktsiia", "typ-vinilu", "typ-dverei"].includes(group.slug));
  groups.sort((a, b) => first(b) - first(a));

  // Rank by published, active products in the current category, independently of selected filters.
  const slugs = [...new Set(groups.flatMap(group => group.filter_values.map(value => value.slug)))];
  const counts = new Map<string, number>();
  for (let start = 0; start < slugs.length; start += 40) {
    const batch = slugs.slice(start, start + 40);
    const variables: Record<string, unknown> = { categories: productCategorySlugs };
    const fields = batch.map((slug, index) => {
      variables[`value${index}`] = slug;
      return `value${index}: products_connection(status: PUBLISHED, filters: {
        category: {slug: {in: $categories}},
        or: [{active: {eq: true}}, {active: {null: true}}],
        filter_values: {slug: {eq: $value${index}}}
      }) { pageInfo { total } }`;
    });
    const data = await graphqlFetch<Record<string, { pageInfo: { total: number } }>>(`
      query FilterPopularity($categories: [String], ${batch.map((_, index) => `$value${index}: String!`).join(', ')}) {
        ${fields.join('\n')}
      }`, variables);
    batch.forEach((slug, index) => counts.set(slug, data[`value${index}`].pageInfo.total));
  }
  const priceGroups = groups.filter(group => group.type === 'price');
  if (priceGroups.length && isColorCatalog(productCategorySlugs)) {
    const prices = (await floorCards({}, [], productCategorySlugs)).map(card => card.price);
    const bounds = prices.length ? { min: Math.floor(Math.min(...prices)), max: Math.ceil(Math.max(...prices)) } : { min: 0, max: 0 };
    for (const group of priceGroups) Object.assign(group, bounds);
  } else if (priceGroups.length) {
    // Cheapest and most expensive product in the category: two single-row queries instead of the whole catalog.
    const filters = { and: [...buildProductFilters({}, [], productCategorySlugs).and, { price: { notNull: true } }] };
    const bounds = await graphqlFetch<{ cheapest: { price: string | number }[]; priciest: { price: string | number }[] }>(`
      query PriceBounds($filters: ProductFiltersInput) {
        cheapest: products(status: PUBLISHED, filters: $filters, sort: ["price:asc"], pagination: {limit: 1}) { price }
        priciest: products(status: PUBLISHED, filters: $filters, sort: ["price:desc"], pagination: {limit: 1}) { price }
      }`, { filters });
    const low = Number(bounds.cheapest[0]?.price), high = Number(bounds.priciest[0]?.price);
    const min = Number.isFinite(low) ? Math.floor(low) : 0;
    const max = Number.isFinite(high) ? Math.ceil(high) : 0;
    for (const group of priceGroups) Object.assign(group, { min, max });
  }
  // Values without products in this category are hidden; a group left empty is dropped (price has no values).
  return groups.map(group => ({
    ...group,
    filter_values: group.filter_values.filter(value => (counts.get(value.slug) ?? 0) > 0)
      .sort((a, b) => (counts.get(b.slug) ?? 0) - (counts.get(a.slug) ?? 0)),
  })).filter(group => group.type === 'price' || group.filter_values.length > 0);
}
