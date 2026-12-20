"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

export type LegalNavItem = { id: string; title: string };

const number = (index: number) => String(index + 1).padStart(2, "0");
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e53935]";

/**
 * Contents of a legal page next to its text: the section being read is highlighted while scrolling.
 * Wide screens: a sticky column on the left. Phones: a sticky bar under the site header with the current section
 * and a reading line; a tap opens the list. Sections need the ids given in `items`. On phones the layout is plain
 * flow, not a grid: a sticky grid item would stick only inside its own row.
 */
export default function LegalNav({ items, children }: { items: LegalNavItem[]; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [progress, setProgress] = useState(0);
  const [header, setHeader] = useState<number | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      // The site header is sticky: sections count as "reached" once they pass under it (and under the phone bar).
      const top = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      setHeader(Math.round(top));
      const line = top + (bar.current?.offsetHeight ?? 0) + 32;
      let current = 0;
      items.forEach((item, index) => {
        const section = document.getElementById(item.id);
        if (section && section.getBoundingClientRect().top <= line) current = index;
      });
      // The last sections are short and may never reach the line: at the very bottom the last one is current.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = items.length - 1;
      setActive(current);
      const box = root.current?.getBoundingClientRect();
      if (box) setProgress(Math.min(1, Math.max(0, (line - box.top) / Math.max(1, box.height - (window.innerHeight - line)))));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => { window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); cancelAnimationFrame(frame); };
  }, [items]);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !bar.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => { document.removeEventListener("keydown", close); document.removeEventListener("pointerdown", close); };
  }, [open]);

  const link = (item: LegalNavItem, index: number, className: string) =>
    <a href={`#${item.id}`} aria-current={index === active ? "location" : undefined} onClick={() => setOpen(false)}
      className={`group ${className} ${focus}`} data-active={index === active || undefined}>
      <span className="w-6 shrink-0 font-bold tabular-nums text-[#c4c4c4] group-data-[active]:text-[#e53935]">{number(index)}</span><span>{item.title}</span>
    </a>;

  const style = { "--legal-top": header === null ? undefined : `${header}px` } as CSSProperties;
  return <div ref={root} style={style} className="lg:grid lg:grid-cols-[260px_minmax(0,760px)] lg:gap-x-16 xl:gap-x-24">
    <nav aria-label="Зміст" className="hidden lg:block">
      <div className="sticky top-[calc(var(--legal-top,132px)+32px)]">
        <p className="mb-3 text-xs font-bold uppercase tracking-wide text-[#999]">Зміст</p>
        <ol className="flex flex-col border-l border-[#e0e0e0] text-sm">
          {items.map((item, index) => <li key={item.id}>
            {link(item, index, "-ml-px flex gap-2 border-l-2 border-transparent py-2 pr-2 pl-4 leading-snug text-[#777] transition-colors hover:text-[#1a1a1a] data-[active]:border-[#e53935] data-[active]:font-semibold data-[active]:text-[#1a1a1a]")}
          </li>)}
        </ol>
      </div>
    </nav>

    <div ref={bar} className="sticky top-[var(--legal-top,65px)] z-20 -mx-[var(--desktop-page-gutter)] mb-6 border-y border-[#e0e0e0] bg-white/95 backdrop-blur-md lg:hidden">
      <button type="button" aria-expanded={open} aria-controls="legal-contents" onClick={() => setOpen(value => !value)}
        className={`flex min-h-12 w-full items-center gap-3 px-[var(--desktop-page-gutter)] text-left text-sm ${focus}`}>
        <span className="shrink-0 text-xs font-bold uppercase tracking-wide text-[#999]">Зміст</span>
        <span className="min-w-0 flex-1 truncate font-semibold text-[#1a1a1a]"><span className="mr-2 text-[#e53935] tabular-nums">{number(active)}</span>{items[active]?.title}</span>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className={`shrink-0 text-[#666] transition-transform ${open ? "rotate-180" : ""}`}><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-0.5 origin-left bg-[#e53935]" style={{ transform: `scaleX(${progress})` }} />
      <ol id="legal-contents" hidden={!open} className="absolute inset-x-0 top-full max-h-[70dvh] overflow-y-auto border-b border-[#e0e0e0] bg-white py-2 shadow-[0_16px_32px_#0000001f]">
        {items.map((item, index) => <li key={item.id}>
          {link(item, index, "flex gap-2 px-4 py-3 text-sm leading-snug text-[#555] data-[active]:bg-[#fff3f2] data-[active]:font-semibold data-[active]:text-[#1a1a1a]")}
        </li>)}
      </ol>
    </div>

    <div className="min-w-0 lg:col-start-2 lg:row-start-1">{children}</div>
  </div>;
}
