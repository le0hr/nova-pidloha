import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import LegalBody from "@/components/legal/LegalBody";
import LegalNav from "@/components/legal/LegalNav";
import { pageMetadata } from "@/lib/seo";
import { getSiteContacts } from "@/lib/site-contacts";
import { getLegalPage, getSeller } from "@/lib/services/legal.service";

/**
 * Legal pages from CMS «Юридична сторінка»: /privacy, /oferta and any other the manager publishes.
 * Fixed addresses (/about, /catalog…) win over this one; anything else at the root is a 404 unless the CMS has it.
 */
type Props = { params: Promise<{ legal: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getLegalPage((await params).legal);
  // Here, not only in the page: search bots get metadata before any HTML, so a wrong address answers a real 404.
  if (!page) notFound();
  return pageMetadata({ title: page.title, description: page.intro || page.title, path: `/${page.slug}` }, page.seo);
}

const focus = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e53935]";
/** "20 грудня 2026" from "2026-12-20". */
const editionDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("uk-UA", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(/\s*р\.$/, "");

export default async function LegalPage({ params }: Props) {
  const [page, contacts, seller] = await Promise.all([getLegalPage((await params).legal), getSiteContacts(), getSeller()]);
  if (!page) notFound();
  const values = { seller, phone: contacts.phone, email: contacts.email, shops: contacts.shops.map(shop => shop.address).filter((address): address is string => Boolean(address)) };
  const sections = page.sections.filter(section => section.title?.trim()).map((section, index) => ({ ...section, id: `rozdil-${index + 1}` }));
  return <div className="content-container page-gutter !pt-5 !pb-14 md:!pt-7 md:!pb-20">
    <nav aria-label="Хлібні крихти" className="flex items-center gap-3 text-xs text-[#666]"><Link href="/" className={`hover:text-[#e53935] ${focus}`}>Головна</Link><span aria-hidden="true">/</span><span aria-current="page" className="font-bold text-[#1a1a1a]">{page.title}</span></nav>
    <div className="max-w-3xl pt-7 pb-8 md:pt-10 md:pb-12">
      {page.editionDate && <p className="mb-5 flex items-center gap-3 text-xs font-bold uppercase tracking-wide text-[#e53935]"><span className="h-0.5 w-8 shrink-0 bg-[#e53935]" />Редакція від {editionDate(page.editionDate)}</p>}
      <h1 className="text-[clamp(34px,4vw,56px)] font-bold leading-[1.1] tracking-[-0.03em]">{page.title}</h1>
      {page.intro && <p className="mt-5 text-base leading-relaxed text-[#666] md:text-lg">{page.intro}</p>}
    </div>

    {/* Jumps to a section stop below the sticky header (html scroll-padding-top) and, on phones, below the contents bar. */}
    <LegalNav items={sections.map(({ id, title }) => ({ id, title }))}>
      {sections.map((section, index) => <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`}
        className="scroll-mt-[52px] border-t border-[#e0e0e0] py-8 first:border-t-0 first:pt-0 md:py-10 lg:scroll-mt-0">
        <h2 id={`${section.id}-title`} className="mb-4 flex items-baseline gap-3 text-[clamp(22px,2vw,28px)] font-bold leading-tight tracking-[-0.02em]">
          <span className="text-sm font-bold text-[#e53935] tabular-nums">{String(index + 1).padStart(2, "0")}</span>{section.title}
        </h2>
        {section.body && <LegalBody blocks={section.body} values={values} />}
      </section>)}
    </LegalNav>
  </div>;
}
