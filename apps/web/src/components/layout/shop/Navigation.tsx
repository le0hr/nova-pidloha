"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { MAIN_CATEGORIES, categoryHref, categoryScope, type Category } from "@/lib/catalog/categories";

/** Головна, the six main categories (lib/catalog/categories.ts) and Про нас: the strip under the header and the phone menu. */
export default function Navigation({ categories, mobile = false, onNavigate }: {
  categories: Category[];
  mobile?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const links = MAIN_CATEGORIES.flatMap(({ slug, label }) => {
    const category = categories.find(item => item.slug === slug);
    if (!category) return [];
    const active = categoryScope(categories, category).some(item => pathname === categoryHref(item.slug));
    return [{ label, href: categoryHref(slug), active }];
  });

  const items = [{ label: "Головна", href: "/", active: pathname === "/" }, ...links, { label: "Про нас", href: "/about", active: pathname === "/about" }];

  if (mobile) {
    return (
      <nav aria-label="Каталог та меню" className="flex flex-col gap-2">
        {items.map(link => (
          <Link key={link.href} href={link.href} onClick={onNavigate} aria-current={link.active ? "page" : undefined}
            className={`flex min-h-12 items-center border px-4 py-3 text-sm font-semibold transition-colors duration-150 ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-[#e53935] ${link.active ? "border-[#e53935] bg-white text-[#e53935]" : "border-[#e0e0e0] bg-white text-[#1a1a1a] hover:border-[#e53935] hover:bg-[#fafafa] hover:text-[#e53935]"}`}>
            {link.label}
          </Link>
        ))}
      </nav>
    );
  }

  return (
    <nav aria-label="Каталог та меню" className="flex w-full items-center justify-between gap-x-4">
      {items.map((link, index) => (
        <Link key={link.href} href={link.href} onClick={onNavigate} aria-current={link.active ? "page" : undefined} aria-label={index ? undefined : link.label}
          className={`flex h-12 items-center font-['Outfit',sans-serif] text-fs14 whitespace-nowrap text-white transition-[color,box-shadow] duration-150 ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white ${
            link.active ? "font-bold shadow-[inset_0_-3px_#e53935]" : "font-medium text-white/80 hover:text-white hover:shadow-[inset_0_-3px_#ffffff40]"}`}>
          {/* Головна is the house icon: the logo leads home too, the strip stays light. */}
          {index ? link.label : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>}
        </Link>
      ))}
    </nav>
  );
}
