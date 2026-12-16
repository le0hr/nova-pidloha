import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import HomeIcon from "./HomeIcon";
import { optimizable } from "@/lib/image";
import ProductBadges from "@/components/product/ProductBadges";
import type { Badge } from "@/lib/catalog/badges";

/** Carousel sizes: the photo plus exactly the text lines reserved below, so no empty gap is left. */
export const productCardCarousel = { className: "h-[368px] bg-white md:h-[442px]" };
export const categoryCardCarousel = { className: "h-[326px] bg-white md:h-[442px]" };

/** Homepage card used by both "Популярні товари" and "Наші категорії". */
export default function HomeCard({ title, href, image, imagePortrait, badge, badges, description, footer, actionLabel, linkContent = false }: {
  title: string;
  href: string;
  image: string | null;
  /** Tall photos (doors) are shown whole instead of cropped. */
  imagePortrait?: boolean;
  /** Plain red plate (category cards: the class name). */
  badge?: string;
  /** CMS badges (product cards); shown instead of `badge` when there are any. */
  badges?: Badge[];
  description?: string;
  /** Left side of the bottom row, e.g. the price. */
  footer?: ReactNode;
  actionLabel: string;
  /** Also link the photo and title; otherwise only the button navigates. */
  linkContent?: boolean;
}) {
  const media = <>
    {image
      ? <Image src={image} alt={title} fill sizes="(min-width: 1024px) 24vw, 48vw" unoptimized={!optimizable(image)} className={imagePortrait ? "object-contain py-2" : "object-cover"} />
      : <span className="flex h-full items-center justify-center bg-[#f5f5f5] text-sm text-[#666]">Фото готується</span>}
    {badges?.length
      ? <ProductBadges badges={badges} size="home" className="absolute top-2 left-2 flex-col md:top-3 md:left-3" />
      : badge && <span className="absolute top-2 left-2 bg-[#e53935] px-2 py-1 text-fs10 font-bold text-white md:top-3 md:left-3 md:text-xs">{badge}</span>}
  </>;
  const mediaClass = `${image ? "img-shell " : ""}relative block h-[180px] shrink-0 overflow-hidden md:h-[264px]`;

  return (
    <article className="flex h-full min-w-0 flex-col bg-white">
      {linkContent
        ? <Link href={href} suppressHydrationWarning className={`group ${mediaClass} focus-visible:outline-2 focus-visible:outline-[#e53935]`}>{media}</Link>
        : <div suppressHydrationWarning className={mediaClass}>{media}</div>}
      <div className="flex flex-1 flex-col px-3 pt-3 pb-3 max-[359px]:px-2 md:px-4 md:pt-4 md:pb-5">
        <h3 className="line-clamp-2 text-[15px] leading-[1.25] font-bold text-[#1a1a1a] md:line-clamp-1 md:text-lg md:leading-[1.3]" title={title}>
          {linkContent ? <Link href={href} className="hover:text-[#e53935]">{title}</Link> : title}
        </h3>
        {description && <p className="mt-1 line-clamp-2 text-xs leading-[1.4] text-[#666] md:mt-1.5 md:text-sm md:leading-[1.45]">{description}</p>}
        <div className={`mt-auto flex flex-col gap-2 pt-2 md:flex-row md:gap-2 md:pt-4 md:items-center md:justify-between`}>
          {footer}
          <Link href={href} aria-label={`${actionLabel}: ${title}`} className="flex min-h-11 items-center justify-center gap-2 shrink-0 bg-[#e53935] px-2 py-2 text-[13px] font-bold md:px-3.5 md:text-sm text-white transition-colors hover:bg-[#c62828] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e53935]"><span>{actionLabel}</span><span className="max-[359px]:hidden"><HomeIcon name="arrow-white" size={14} /></span></Link>
        </div>
      </div>
    </article>
  );
}
