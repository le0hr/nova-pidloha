import { cache } from "react";
import { graphqlFetch } from "@/lib/client";
import { SEO_FIELDS, type CmsSeo } from "@/lib/seo";

/** Rich text of the CMS editor (Strapi "blocks"): paragraphs, lists, headings, links, bold… */
export type LegalBlock = {
  type: string;
  children?: LegalBlock[];
  text?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  url?: string;
  format?: "ordered" | "unordered";
  level?: number;
};
export type LegalSection = { title: string; body: LegalBlock[] | null };
export type LegalPage = {
  title: string;
  slug: string;
  editionDate: string | null;
  intro: string | null;
  sections: LegalSection[];
  seo: CmsSeo | null;
};
export type LegalLink = { title: string; slug: string };
/** CMS Global → «Реквізити продавця». */
export type Seller = { name: string; code: string; address: string };

/** Addresses of legal pages: /privacy, /oferta… Anything else at the site root is not looked up in the CMS. */
export const LEGAL_SLUG = /^[a-z0-9-]{2,60}$/;

/** One published page of CMS «Юридична сторінка»; null when there is none (or the CMS does not know the type yet). */
export const getLegalPage = cache(async (slug: string): Promise<LegalPage | null> => {
  if (!LEGAL_SLUG.test(slug)) return null;
  const data = await graphqlFetch<{ legalPages: LegalPage[] }>(`
    query LegalPage($slug: String!) {
      legalPages(status: PUBLISHED, filters: { slug: { eq: $slug } }, pagination: { limit: 1 }) {
        title slug editionDate intro sections { title body } ${SEO_FIELDS}
      }
    }`, { slug }, { revalidate: 300, tags: ["legal"] }).catch(() => null);
  return data?.legalPages[0] ?? null;
});

/** Published legal pages for the footer and the sitemap. */
export const getLegalLinks = cache(async (): Promise<LegalLink[]> =>
  graphqlFetch<{ legalPages: LegalLink[] }>(
    `query LegalLinks { legalPages(status: PUBLISHED, sort: ["title:asc"], pagination: { limit: 20 }) { title slug } }`,
    undefined, { revalidate: 300, tags: ["legal"] },
  ).then(data => data.legalPages.filter(page => LEGAL_SLUG.test(page.slug))).catch(() => []));

/** A separate query: a CMS without the field yet must not hide the phone, email and shops. */
export const getSeller = cache(async (): Promise<Seller | null> => {
  const raw = await graphqlFetch<{ global: { seller?: Partial<Record<keyof Seller, string | null>> | null } | null }>(
    `query Seller { global(status: PUBLISHED) { seller { name code address } } }`, undefined, { revalidate: 300 },
  ).then(data => data.global?.seller).catch(() => null);
  const name = raw?.name?.trim();
  return name ? { name, code: raw?.code?.trim() ?? "", address: raw?.address?.trim() ?? "" } : null;
});

/** "РНОКПП 1234567890" (10 digits, a ФОП) or "ЄДРПОУ 12345678" (8 digits, a company). */
export const sellerCode = (code: string) => (code ? `${code.length === 8 ? "ЄДРПОУ" : "РНОКПП"} ${code}` : "");

/** Name, code and address in one line. */
export const sellerLine = (seller: Seller, separator = ", ") =>
  [seller.name, sellerCode(seller.code), seller.address].filter(Boolean).join(separator);
