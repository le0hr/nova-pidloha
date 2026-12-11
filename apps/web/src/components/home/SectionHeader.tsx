import type { ReactNode } from "react";

interface SectionHeaderProps {
  id: string;
  eyebrow: string;
  title: ReactNode;
  mobileTitle?: string;
  description?: ReactNode;
  /** Phones get the desktop look too (red eyebrow, bold title, description) instead of the short title. */
  full?: boolean;
}

export default function SectionHeader({ id, eyebrow, title, mobileTitle, description, full = false }: SectionHeaderProps) {
  return (
    <div data-home-reveal="" className="flex min-w-0 flex-col gap-2">
      {eyebrow && <p className={`${full ? "" : "hidden md:block"} text-xs font-bold uppercase tracking-wide text-[#e53935]`}>{eyebrow}</p>}
      <h2 id={id} className={`${full ? "text-[26px] font-bold" : "text-[22px] font-medium md:font-bold"} leading-tight md:text-[32px] 2xl:text-[36px]`}>
        {mobileTitle ? <><span className="md:hidden">{mobileTitle}</span><span className="hidden md:inline">{title}</span></> : title}
      </h2>
      {description && <p className={`${full ? "" : "hidden md:block"} text-base leading-relaxed text-[#666]`}>{description}</p>}
    </div>
  );
}
