"use client";

import { useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { scrollCard, cancelCardScroll } from "@/lib/scroll-card";
import { CardAutoplayContext } from "./RandomCardGroup";

/**
 * A column of cards that changes by itself (RandomCardGroup picks a column every few seconds); no buttons.
 * Pauses under the cursor, while a card has focus and off screen. Keyboard: Tab reaches every card
 * (the browser scrolls it into view), ↑/↓/Home/End switch cards. Reduced motion: cards switch without the glide.
 */
export default function VerticalCardCarousel({ slides, label, className = "" }: {
  slides: { key: string; content: ReactNode }[];
  label: string;
  className?: string;
}) {
  const register = useContext(CardAutoplayContext);
  const viewport = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const element = viewport.current;
    const update = () => setHidden(document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.5 });
    if (root.current) observer.observe(root.current);
    return () => {
      document.removeEventListener("visibilitychange", update);
      observer.disconnect();
      if (element) cancelCardScroll(element);
    };
  }, []);

  useEffect(() => {
    if (!register || slides.length < 2 || hovered || focused || !visible || hidden) return;
    return register(() => {
      const element = viewport.current;
      if (element) scrollCard(element, (active + 1) % slides.length);
    });
  }, [register, active, slides.length, hovered, focused, visible, hidden]);
  const multiple = slides.length > 1;
  const select = (index: number) => {
    const element = viewport.current;
    if (!element) return;
    scrollCard(element, index);
  };

  return (
    <div ref={root} data-home-reveal=""
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      className={`relative isolate min-w-0 border border-[#e0e0e0] transition-[border-color,translate] duration-150 ease-out hover:border-[#e53935] motion-safe:hover:-translate-y-1 motion-reduce:transition-none ${className}`}
      role="region" aria-label={label} aria-roledescription={multiple ? "карусель" : undefined}>
      {/* No swipe: a swipe over the cards scrolls the page. */}
      <div ref={viewport} className="h-full snap-y snap-mandatory overflow-hidden"
        onScroll={(event) => {
          const element = event.currentTarget;
          if (element.clientHeight) setActive(Math.round(element.scrollTop / element.clientHeight));
        }}
        onKeyDown={(event) => {
          if (!multiple || !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          select(event.key === "Home" ? 0 : event.key === "End" ? slides.length - 1 : Math.max(0, Math.min(slides.length - 1, active + (event.key === "ArrowDown" ? 1 : -1))));
        }}>
        {slides.map((slide, index) => <div key={slide.key} className="h-full snap-start snap-always" role="group" aria-roledescription="слайд" aria-label={`${index + 1} з ${slides.length}`}>
          {slide.content}
        </div>)}
      </div>
      {multiple && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 flex w-[3px] flex-col gap-0.5">
        {slides.map((slide, index) => <span key={slide.key} className={`flex-1 transition-colors duration-300 ${index === active ? "bg-[#e53935]" : "bg-[#e0e0e0]"}`} />)}
      </div>}
    </div>
  );
}
