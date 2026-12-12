import Image from "next/image";
import Link from "next/link";
import LeadButton from "@/components/lead/LeadButton";
import { LEAD_LINKS } from "@/lib/lead";
import { optimizable } from "@/lib/image";
import type { CatalogBanner as Banner } from "@/lib/services/catalog-banner.service";

/** Static phone banner above the products (the categories are in the side menu there). The whole banner is one button or link. */
export default function CatalogBanner({ banner }: { banner: Banner }) {
  const { title, text, image, buttonLabel, href, comment } = banner;
  const className = "relative isolate flex min-h-[148px] w-full items-center overflow-hidden bg-[#35332e] p-4 text-left text-white md:hidden";
  const content = <>
    {image && <Image src={image} alt="" fill sizes="(min-width: 768px) 1px, 100vw" unoptimized={!optimizable(image)} className="-z-20 object-cover" />}
    {image && <span className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/60 to-black/25" />}
    <span className="flex max-w-[300px] flex-col items-start gap-2">
      <span className="line-clamp-2 text-[20px] leading-tight font-bold">{title}</span>
      {text && <span className="line-clamp-2 text-sm leading-snug font-normal text-white/90">{text}</span>}
      {buttonLabel && href && <span className="mt-1 flex min-h-10 items-center bg-[#e53935] px-4 text-sm font-bold">{buttonLabel}</span>}
    </span>
  </>;
  const kind = href && LEAD_LINKS[href.toLowerCase()];
  if (kind) return <LeadButton request={{ kind, source: "catalog", comment }} className={className}>{content}</LeadButton>;
  return href ? <Link href={href} className={className}>{content}</Link> : <div className={className}>{content}</div>;
}
