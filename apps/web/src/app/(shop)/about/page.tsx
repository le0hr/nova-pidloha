import type { Metadata } from "next";
import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import HomeMotion from "@/components/home/HomeMotion";
import HomeIcon from "@/components/home/HomeIcon";
import About from "@/components/home/About";
import Promotion from "@/components/home/Promotion";
import SectionHeader from "@/components/home/SectionHeader";
import Stores from "@/components/home/Stores";
import LeadButton from "@/components/lead/LeadButton";
import JsonLd from "@/components/seo/JsonLd";
import { getAboutPage } from "@/lib/services/about.service";
import { getHomeAbout, getPromoTicker } from "@/lib/services/home.service";
import { getShopLocations } from "@/lib/services/shop.service";
import { cmsStructuredData, pageMetadata } from "@/lib/seo";
import { optimizable } from "@/lib/image";

export async function generateMetadata(): Promise<Metadata> {
  const page = await getAboutPage();
  return pageMetadata({
    title: "Про нас",
    description: "15 років допомагаємо обрати та встановити підлогу й двері: 200 000 м² покриття, 37 000 дверних полотен, два виставкові зали у Черкасах.",
    path: "/about",
  }, page.seo);
}

const focus = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e53935]";
const eyebrow = "text-xs font-bold uppercase tracking-wide text-[#e53935]";
/** The same spacing between sections as on the home page. */
const section = "content-container page-gutter !py-8 md:!py-16 lg:!py-20";

/** CMS title: a new line is a line break, *word* is the red accent. */
function Rich({ text, accent = "text-[#e53935]" }: { text: string; accent?: string }) {
  return text.split("\n").map((line, index) => <Fragment key={index}>
    {index > 0 && <br />}
    {line.split(/(\*[^*]+\*)/).map((part, i) => /^\*[^*]+\*$/.test(part) ? <span key={i} className={accent}>{part.slice(1, -1)}</span> : part)}
  </Fragment>);
}

/** First line in the main colour, the rest muted (two-tone section titles). */
function TwoTone({ text, muted }: { text: string; muted: string }) {
  const [first, ...rest] = text.split("\n");
  return <><Rich text={first} />{rest.length > 0 && <><br /><span className={muted}><Rich text={rest.join("\n")} /></span></>}</>;
}

const paragraphs = (text: string) => text.split(/\n\s*\n/).map(part => part.trim()).filter(Boolean);

export default async function AboutPage() {
  // Company text, numbers and the offer are the same as on the home page (CMS Global).
  const [page, shops, about, promo] = await Promise.all([getAboutPage(), getShopLocations(), getHomeAbout(), getPromoTicker()]);
  return <HomeMotion>
    <JsonLd data={cmsStructuredData(page.seo)} />
    <section aria-labelledby="about-heading" className="content-container page-gutter !pt-5 !pb-0 md:!pt-7">
      <nav aria-label="Хлібні крихти" className="flex items-center gap-3 text-xs text-[#666]"><Link href="/" className={`hover:text-[#e53935] ${focus}`}>Головна</Link><span aria-hidden="true">/</span><span aria-current="page" className="font-bold text-[#1a1a1a]">Про нас</span></nav>
      <div className="grid gap-7 pt-7 pb-7 md:pt-10 md:pb-10 lg:grid-cols-[1.35fr_0.65fr] lg:items-end lg:gap-16">
        <div><p className={`${eyebrow} mb-5 flex items-center gap-3`}><span className="h-0.5 w-8 shrink-0 bg-[#e53935]" />{page.heroEyebrow}</p><h1 id="about-heading" className="text-[clamp(34px,4vw,60px)] font-bold leading-[1.1] tracking-[-0.03em]"><Rich text={page.heroTitle} /></h1></div>
        <div className="max-w-md"><p className="text-base leading-relaxed text-[#666] md:text-lg">{page.heroText}</p><a href={about ? "#company" : "#our-approach"} className={`mt-6 inline-flex min-h-11 items-center gap-5 text-sm font-bold ${focus}`}>Познайомимось ближче <span className="text-lg text-[#e53935]" aria-hidden="true">↓</span></a></div>
      </div>
      <div className="relative overflow-hidden bg-[#e8e4de]">
        <div suppressHydrationWarning className="img-shell relative aspect-video w-full lg:aspect-auto lg:h-[510px]"><Image src={page.heroImage} unoptimized={!optimizable(page.heroImage)} alt={page.heroImageAlt} fill priority sizes="(min-width: 1760px) 1584px, 100vw" className="object-cover" /></div>
        {page.heroNote && <div className="bg-[#e53935] px-5 py-4 text-white sm:absolute sm:right-0 sm:bottom-0 sm:w-[330px] sm:p-7"><p className="text-lg font-semibold leading-snug"><Rich text={page.heroNote} accent="" /></p></div>}
      </div>
      <div className={`grid divide-y divide-[#e0e0e0] border-b border-[#e0e0e0] sm:divide-x sm:divide-y-0 ${["sm:grid-cols-1", "sm:grid-cols-2", "sm:grid-cols-3", "sm:grid-cols-4"][Math.min(page.highlights.length, 4) - 1]}`}>
        {page.highlights.map(item => <div key={item.title} className="flex items-center gap-4 px-2 py-5 sm:justify-center sm:px-5 md:py-7"><HomeIcon name={item.icon} size={24} /><div><p className="text-sm font-bold">{item.title}</p>{item.text && <p className="mt-1 text-xs text-[#666]">{item.text}</p>}</div></div>)}
      </div>
    </section>

    {about && <div id="company" className="scroll-mt-6"><About about={about} /></div>}

    <section aria-labelledby="materials-heading" className="bg-[#f5f5f5]">
      <div className={section}>
        <div className="mb-5 md:mb-10"><SectionHeader id="materials-heading" eyebrow={page.materialsEyebrow} title={page.materialsTitle} description={page.materialsText} full /></div>
        <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">{page.materials.map((item, index) => {
          const body = <>
            <div suppressHydrationWarning className="img-shell relative aspect-[4/3] overflow-hidden sm:aspect-[3/4] sm:w-[46%] sm:max-w-[360px] sm:shrink-0"><Image src={item.image} unoptimized={!optimizable(item.image)} alt={item.imageAlt ?? item.title} fill sizes="(min-width: 640px) 360px, 100vw" className="object-cover motion-safe:transition-transform motion-safe:duration-700 motion-safe:group-hover:scale-105" /><span className="absolute top-4 left-4 flex size-10 items-center justify-center bg-white text-xs font-bold">{String(index + 1).padStart(2, "0")}</span></div>
            <div className="flex min-w-0 flex-1 flex-col justify-center p-5 sm:p-6 xl:p-8"><h3 className="text-lg font-bold leading-snug md:text-2xl">{item.title}</h3>{item.text && <p className="mt-3 text-sm leading-relaxed text-[#666]">{item.text}</p>}{item.url && <span className="mt-6 flex items-center justify-between border-t border-[#e0e0e0] pt-5 text-sm font-bold text-[#e53935]">{item.linkLabel ?? "Детальніше"}<HomeIcon name="arrow-red" size={20} /></span>}</div>
          </>;
          return item.url
            ? <Link data-home-reveal="" href={item.url} key={index} className={`group flex flex-col border border-[#e0e0e0] bg-white sm:flex-row ${focus}`}>{body}</Link>
            : <div data-home-reveal="" key={index} className="group flex flex-col border border-[#e0e0e0] bg-white sm:flex-row">{body}</div>;
        })}</div>
      </div>
    </section>

    <section id="our-approach" aria-labelledby="approach-heading" className={`${section} grid gap-5 md:gap-8 lg:grid-cols-[0.65fr_1.35fr] lg:gap-20`}>
      <div data-home-reveal=""><p className={eyebrow}>{page.approachEyebrow}</p><p className="mt-3 max-w-xs text-base leading-relaxed text-[#666]">{page.approachLead}</p></div>
      <div data-home-reveal=""><h2 id="approach-heading" className="text-[26px] font-bold leading-tight md:text-[32px] 2xl:text-[36px]"><TwoTone text={page.approachTitle} muted="text-[#777]" /></h2>
        <div className="mt-5 grid gap-4 text-sm leading-relaxed text-[#666] sm:grid-cols-2 sm:gap-8">{paragraphs(page.approachText).map((text, index) => <p key={index}>{text}</p>)}</div>
        <a href="#contacts" className={`mt-7 inline-flex min-h-11 items-center gap-3 text-sm font-bold text-[#e53935] ${focus}`}>{page.approachLink}<HomeIcon name="arrow-red" size={18} /></a>
      </div>
    </section>

    <Promotion promo={promo} />
    <section aria-labelledby="steps-heading" className="bg-ink text-white">
      <div className={section}>
        <div data-home-reveal="" className="grid gap-3 lg:grid-cols-2 lg:gap-20"><div><p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#ff7773]">{page.stepsEyebrow}</p><h2 id="steps-heading" className="text-[26px] font-bold leading-tight md:text-[32px] 2xl:text-[36px]"><Rich text={page.stepsTitle} accent="text-[#ff7773]" /></h2></div><p className="max-w-lg self-end text-sm leading-7 text-[#bdbdbd]">{page.stepsText}</p></div>
        <ol className="mt-7 grid gap-6 sm:grid-cols-2 md:mt-10 lg:grid-cols-4">{page.steps.map((step, index) => <li data-home-reveal="" key={index} className="border-t border-[#484848] pt-4"><span className="text-sm font-semibold text-[#ff7773]">{String(index + 1).padStart(2, "0")}<span aria-hidden="true" className="ml-3 text-[#666]">/</span></span><h3 className="mt-3 text-lg font-bold md:mt-5">{step.title}</h3>{step.text && <p className="mt-2 text-sm leading-relaxed text-[#bdbdbd]">{step.text}</p>}</li>)}</ol>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row md:mt-10">
          <LeadButton request={{ kind: "consultation", source: "about" }} className={`inline-flex min-h-12 items-center justify-center gap-4 bg-[#e53935] px-6 py-3 text-sm font-bold transition-colors hover:bg-[#c62828] ${focus}`}><span className="font-bold">{page.stepsButton}</span><HomeIcon name="arrow-white" size={18} /></LeadButton>
          <LeadButton request={{ kind: "measure", source: "about" }} className={`inline-flex min-h-12 items-center justify-center border border-white px-6 py-3 text-sm font-bold transition-colors hover:bg-white hover:text-[#1a1a1a] ${focus}`}><span className="font-bold">Безкоштовний замір дверей</span></LeadButton>
        </div>
      </div>
    </section>
    <Stores shops={shops} />
    <section aria-labelledby="closing-heading" className="content-container page-gutter flex flex-col items-start justify-between gap-5 !py-8 md:flex-row md:items-center md:!py-12">
      <div><p className={`${eyebrow} mb-2`}>{page.closingEyebrow}</p><h2 id="closing-heading" className="text-[22px] font-bold leading-tight md:text-[28px]">{page.closingTitle}</h2></div>
      <Link href="/#categories" className={`inline-flex min-h-12 shrink-0 items-center gap-6 border border-[#d0d0d0] px-6 py-3 text-sm font-bold transition-colors hover:border-[#e53935] hover:text-[#e53935] ${focus}`}>{page.closingButton}<HomeIcon name="arrow-red" size={18} /></Link>
    </section>
  </HomeMotion>;
}
