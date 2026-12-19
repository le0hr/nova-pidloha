import Image from "next/image";
import Link from "next/link";
import LeadButton from "@/components/lead/LeadButton";
import { LEAD_LINKS } from "@/lib/lead";
import { optimizable } from "@/lib/image";
import type { CatalogBanner as Banner } from "@/lib/services/catalog-banner.service";

/** Static banner above the products, on every screen. The whole banner is one button or link. */
export default function CatalogBanner({ banner }: { banner: Banner }) {
  const { title, text, image, buttonLabel, href, comment } = banner;
  const className = "group relative isolate flex min-h-[148px] w-full items-center overflow-hidden bg-ink p-4 text-left text-white md:min-h-[180px] md:p-8 xl:min-h-[200px] xl:px-12";
  const content = <>
    {image && <Image src={image} alt="" fill sizes="(min-width: 1760px) 1760px, 100vw" unoptimized={!optimizable(image)} className="-z-20 object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03] motion-reduce:transition-none" />}
    {image && <span className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/60 to-black/25 md:via-black/45 md:to-transparent" />}
    <span className="flex max-w-[300px] flex-col items-start gap-2 md:max-w-[520px] md:gap-3">
      <span className="line-clamp-2 text-[20px] leading-tight font-bold md:text-[28px] xl:text-[32px]">{title}</span>
      {text && <span className="line-clamp-2 text-sm leading-snug font-normal text-white/90 md:text-base">{text}</span>}
      {buttonLabel && href && <span className="mt-1 flex min-h-10 items-center bg-[#e53935] px-4 text-sm font-bold transition-colors group-hover:bg-[#c62828] md:min-h-12 md:px-6">{buttonLabel}</span>}
    </span>
  </>;
  const kind = href && LEAD_LINKS[href.toLowerCase()];
  if (kind) return <LeadButton request={{ kind, source: "catalog", comment }} className={className}>{content}</LeadButton>;
  return href ? <Link href={href} className={className}>{content}</Link> : <div className={className}>{content}</div>;
}
