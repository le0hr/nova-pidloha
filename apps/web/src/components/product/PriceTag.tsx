"use client";

import { useEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { money } from "@/lib/catalog/receipt";

type Props = {
  /** The total in the receipt: while it is on screen the tag is hidden. */
  target: RefObject<HTMLElement | null>;
  total: number;
  label: string;
  added: boolean;
  disabled: boolean;
  onAdd: (button: HTMLElement) => void;
};

/** Floating price in the corner. The price scrolls to the receipt, the cart button adds the chosen configuration. */
export default function PriceTag({ target, total, label, added, disabled, onAdd }: Props) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    // The site footer hides it too: the tag would cover the links there.
    const places = [target.current, document.querySelector("body footer")].filter((element) => element !== null);
    const visible = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) visible.add(entry.target); else visible.delete(entry.target);
      setShown(visible.size === 0);
    });
    for (const element of places) observer.observe(element);
    return () => observer.disconnect();
  }, [target]);

  // In <body>: the animated column would otherwise become the containing block of a fixed element.
  return createPortal(
    <div role="group" aria-label="Ціна" data-shown={shown} inert={!shown}
      className="price-tag fixed bottom-[max(12px,env(safe-area-inset-bottom))] left-3 z-30 flex h-14 border-2 border-[#e53935] bg-white shadow-[0_8px_24px_#00000033] sm:bottom-5 sm:left-5">
      <button type="button" onClick={() => target.current?.scrollIntoView({ block: "center" })} aria-label={`Разом ${money(total)}, показати розрахунок`}
        className="px-3 whitespace-nowrap text-[#e53935] outline-none transition-colors hover:bg-[#f7f7f7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a1a] sm:px-4">
        <span className="text-[20px] font-bold tabular-nums sm:text-[24px]">{money(total)}</span>
      </button>
      <button type="button" onClick={(event) => onAdd(event.currentTarget)} disabled={disabled} aria-label={label} title={label}
        className={`flex w-13 items-center justify-center text-white outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a1a] disabled:cursor-not-allowed disabled:bg-[#bdbdbd] ${added ? "bg-[#43a047]" : "bg-[#e53935] hover:bg-[#c62828]"}`}>
        <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {added ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : <><path d="M3 4h2.2l2.3 11.2h10.3L20 7.5H6" /><circle cx="9" cy="19" r="1.4" /><circle cx="16.5" cy="19" r="1.4" /></>}
        </svg>
      </button>
    </div>, document.body);
}
