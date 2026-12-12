import { cache } from "react";
import { graphqlFetch, mediaUrl } from "@/lib/client";
import type { Category } from "@/lib/catalog/categories";

export type CatalogBanner = { title: string; text?: string; image?: string; buttonLabel?: string; href?: string; comment?: string };
type Raw = { enabled?: boolean | null; title?: string | null; text?: string | null; image?: { url: string } | null; buttonLabel?: string | null;
  buttonUrl?: string | null; comment?: string | null; categories?: { documentId: string }[] | null };

const getBanners = cache((): Promise<Raw[]> => graphqlFetch<{ global: { catalogBanners?: Raw[] | null } | null }>(
  `query CatalogBanners { global(status: PUBLISHED) { catalogBanners(pagination: {limit: 50}) {
    enabled title text image { url } buttonLabel buttonUrl comment categories(pagination: {limit: 100}) { documentId } } } }`, undefined, { revalidate: 60 },
).then(data => (data.global?.catalogBanners ?? []).filter(item => item.enabled !== false && item.title?.trim())).catch(() => []));

/** Phone banner of a category (CMS Global → "Банери в каталозі"): its own, then of the nearest parent, then one without categories. */
export async function getCatalogBanner(current: Category, ancestors: Category[]): Promise<CatalogBanner | null> {
  const banners = await getBanners();
  const own = [current, ...ancestors.toReversed()]
    .map(category => banners.find(item => item.categories?.some(({ documentId }) => documentId === category.documentId)))
    .find(Boolean);
  const banner = own ?? banners.find(item => !item.categories?.length);
  if (!banner) return null;
  return {
    title: banner.title!.trim(), text: banner.text?.trim() || undefined, image: banner.image?.url ? mediaUrl(banner.image.url) : undefined,
    buttonLabel: banner.buttonLabel?.trim() || undefined, href: banner.buttonUrl?.trim() || undefined, comment: banner.comment?.trim() || undefined,
  };
}
