"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import CartButton from "../../cart/CartButton";
import Navigation from "./Navigation";
import SearchBox from "./SearchBox";
import LeadButton from "../../lead/LeadButton";
import RotatingLeadButton from "../../lead/RotatingLeadButton";
import LineIcon from "../../LineIcon";
import type { Category } from "@/lib/catalog/categories";
import type { LeadAction } from "@/lib/lead";
import { Inter } from "next/font/google";

const logoFont = Inter({
  subsets: ["latin", "cyrillic"],
  weight: "900",
  variable: "--font-logo",
});

function Brand({ onNavigate }: { onNavigate?: () => void }) {
  return <Link href="/" onClick={onNavigate} aria-label="Нова Підлога та Двері — головна" className="flex px-4 py-2 shrink-0 items-center gap-3 max-[399px]:gap-2 max-[399px]:px-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e53935] bg-[#e11e28]">
    <Image src="/nova-pidloha.png" alt="" width={42} height={42} className="logo-img size-8 max-[349px]:hidden -scale-y-100 rotate-180 object-cover sm:size-10" />
    <span className="flex flex-col items-center text-center {logoFont.veriable}">
      <span className={`logo-title block whitespace-nowrap text-sm font-black leading-[1.05] text-neutral-100 sm:text-base lg:text-lg ${logoFont.className}`}>НОВА ПІДЛОГА</span>
      <span className={`logo-title block whitespace-nowrap text-sm font-black leading-[1.05] text-neutral-100 sm:text-base lg:text-lg ${logoFont.className}`}>та ДВЕРІ</span>
    </span>
  </Link>;
}

function SearchToggle({ open, onClick }: { open: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label={open ? "Закрити пошук" : "Пошук по каталогу"} aria-expanded={open} aria-controls="site-search"
    className={`flex size-11 shrink-0 items-center justify-center transition-colors duration-150 hover:text-[#e53935] focus-visible:outline-2 focus-visible:outline-[#e53935] ${open ? "text-[#e53935]" : "text-[#1a1a1a]"}`}>
    {/* Both icons stay in place and cross-fade with a quarter turn: no jump between the magnifier and the cross. */}
    <span className="search-toggle-icon relative size-[21px]" data-open={open}>
      <svg className="search-toggle-close" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      <svg className="search-toggle-open" width="21" height="21" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.8" /><path d="m14 14 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
    </span>
  </button>;
}

/** Three lines; inside the open menu they fold into a cross (globals.css .menu-lines). */
function MenuLines() {
  return <svg width="32" height="32" viewBox="0 0 22 22" fill="none" aria-hidden="true" className="menu-lines -my-0.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M3 6h16" /><path d="M3 11h12" /><path d="M3 16h16" />
  </svg>;
}

export default function Header({ categories, actions }: { categories: Category[]; actions: LeadAction[] }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // The panel grows smoothly; once open, the suggestions may overflow it (they hang below the header).
  const [searchSettled, setSearchSettled] = useState(false);
  const searchPanel = useRef<HTMLDivElement>(null);
  const toggleSearch = () => { setSearchSettled(false); setSearchOpen(value => !value); };
  const closeSearch = () => { setSearchSettled(false); setSearchOpen(false); };
  const dialog = useRef<HTMLDialogElement>(null);
  const closeMenu = () => dialog.current?.close();
  const menuButton = useRef<HTMLButtonElement>(null);
  /** The menu pours out of the button: its cross and logo stand exactly over the burger and the logo of the page. */
  const openMenu = () => {
    const button = menuButton.current?.getBoundingClientRect();
    const brand = menuButton.current?.nextElementSibling?.getBoundingClientRect();
    if (button && brand && dialog.current) {
      const width = Math.min(window.innerWidth * 0.88, 380);
      const style = dialog.current.style;
      style.setProperty("--menu-x", `${button.left}px`);
      style.setProperty("--menu-y", `${button.top}px`);
      style.setProperty("--brand-x", `${brand.right + 8 <= width ? brand.left : button.right + 12}px`);
    }
    setMenuOpen(true);
  };

  useEffect(() => {
    if (!menuOpen || !dialog.current) return;
    const element = dialog.current;
    element.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onResize = () => { if (desktop.matches) element.close(); };
    desktop.addEventListener("change", onResize);
    return () => {
      desktop.removeEventListener("change", onResize);
      document.body.style.overflow = previousOverflow;
      if (element.open) element.close();
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const frame = requestAnimationFrame(() => searchPanel.current?.querySelector("input")?.focus({ preventScroll: true }));
    const timer = setTimeout(() => setSearchSettled(true), 320);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [searchOpen]);

  return (
    <header className="sticky top-0 z-40 w-full shrink-0 border-b border-[#e0e0e0] bg-white/95 shadow-[0_2px_12px_#00000005] backdrop-blur-md">
      <div className="content-container flex h-16 items-center justify-between gap-2 px-4 max-[399px]:gap-1 max-[399px]:px-3 max-[374px]:px-2 lg:hidden">
        <button ref={menuButton} type="button" aria-label="Меню: відкрити" aria-expanded={menuOpen} aria-controls="mobile-category-navigation" onClick={openMenu}
          className={`flex h-14 w-[52px] shrink-0 flex-col items-center justify-center transition-colors duration-150 hover:text-[#e53935] focus-visible:outline-2 focus-visible:outline-[#e53935] ${menuOpen ? "text-[#e53935]" : "text-[#1a1a1a]"}`}>
          <MenuLines />
          <span className="text-sm leading-none font-bold">Меню</span>
        </button>
        <Brand />
        <div className="flex shrink-0 items-center">
          <SearchToggle open={searchOpen} onClick={toggleSearch} />
          <CartButton />
        </div>
      </div>
      <div className="desktop-header hidden h-[84px] items-center lg:flex">
        <div className="content-container page-gutter flex w-full items-center justify-between gap-6 !py-0">
          <Brand />
          {/* On a computer the search is a field of its own; the magnifier and the panel are for the phone. */}
          <div className="min-w-0 max-w-[600px] flex-1"><SearchBox placeholder="Пошук товарів" /></div>
          <div className="flex shrink-0 items-center gap-2">
            {/* the main action of the site while online checkout is off. */}
            <RotatingLeadButton actions={actions} source="header"
              className="hidden h-11 items-center bg-[#e53935] text-white transition-colors hover:bg-[#c62828] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e53935] lg:flex" />
            <CartButton />
          </div>
        </div>
      </div>
      {/* Головна, the six categories and Про нас: a dark strip of their own under the logo row. */}
      <div className="desktop-nav hidden bg-ink lg:block">
        <div className="content-container page-gutter flex h-12 items-center !py-0">
          <Navigation categories={categories} />
        </div>
      </div>
      <div id="site-search" ref={searchPanel} className="unroll search-panel lg:hidden" data-state={searchOpen ? "open" : "closed"} inert={!searchOpen}>
        <div className={`min-h-0 ${searchOpen && searchSettled ? "overflow-visible" : "overflow-hidden"}`}>
          <div className="search-panel-body border-t border-[#e0e0e0] bg-white">
            <div className="content-container page-gutter mx-auto max-w-[920px] !py-3 lg:!py-4">
              <SearchBox onNavigate={closeSearch} />
            </div>
          </div>
        </div>
      </div>

      <dialog ref={dialog} id="mobile-category-navigation" aria-labelledby="mobile-menu-title" onClose={() => setMenuOpen(false)}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeMenu();
        }}
        className="mobile-shop-menu fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-[min(88vw,380px)] max-w-none border-0 bg-[#e53935] p-0 text-[#1a1a1a] backdrop:bg-[#1a1a1a]/45 backdrop:backdrop-blur-sm">
        <div className="menu-sheet flex h-full flex-col bg-white">
          <div className="relative h-[65px] shrink-0 border-b border-[#e0e0e0]">
            <button autoFocus type="button" onClick={closeMenu} aria-label="Закрити меню"
              className="absolute top-[var(--menu-y,4px)] left-[var(--menu-x,16px)] flex h-14 w-[52px] flex-col items-center justify-center transition-colors hover:text-[#e53935] focus-visible:outline-2 focus-visible:outline-[#e53935]">
              <MenuLines />
              <span aria-hidden="true" className="menu-label grid justify-items-center text-sm leading-none font-bold whitespace-nowrap"><span>Меню</span><span>Закрити</span></span>
            </button>
            <div className="absolute inset-y-0 left-[var(--brand-x,80px)] flex h-16 items-center"><Brand onNavigate={closeMenu} /></div>
          </div>
          <div className="menu-flow min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-6">
            <p className="mb-2 flex items-center gap-2 text-fs10 font-bold uppercase tracking-[0.16em] text-[#e53935]"><span className="h-0.5 w-5 bg-[#e53935]" />Для вашого дому</p>
            <h2 id="mobile-menu-title" className="mb-6 text-2xl font-bold">Каталог та меню</h2>
            <Navigation categories={categories} mobile onNavigate={closeMenu} />
          </div>
          <div className="menu-flow border-t border-[#e0e0e0] bg-[#f5f5f5] px-5 pt-5 pb-[max(20px,env(safe-area-inset-bottom))]">
            <RotatingLeadButton actions={actions} source="menu" onClick={closeMenu}
              className="flex min-h-11 w-full items-center bg-[#e53935] text-white transition-colors hover:bg-[#c62828]" />
            <LeadButton request={{ kind: "consultation", source: "menu" }} onClick={closeMenu}
              className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 border border-[#e53935]/50 bg-white px-4 text-sm font-semibold text-[#e53935] transition-colors hover:border-[#e53935] hover:bg-[#fff5f5]">
              <LineIcon name="phone" className="w-5" />Консультація
            </LeadButton>
          </div>
        </div>
      </dialog>
    </header>
  );
}
