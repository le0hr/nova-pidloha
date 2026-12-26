"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { getImageProps } from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { HeroSlide } from "@/types/home";
import LineIcon from "@/components/LineIcon";
import HomeIcon from "./HomeIcon";
import ShopMap from "./ShopMap";
import type { ShopLocation } from "@/lib/catalog/shop-locations";
import HeroBody from "./HeroBody";
import { optimizable } from "@/lib/image";
import LeadButton from "@/components/lead/LeadButton";
import { LEAD_LINKS } from "@/lib/lead";

function SlideLink({ href, className, label, children, inactive }: { href: string; className: string; label?: string; children?: ReactNode; inactive?: boolean }) {
  const kind = LEAD_LINKS[href.toLowerCase()];
  if (kind) return <LeadButton request={{ kind, source: "hero" }} className={className}>{children}{label && <span className="sr-only">{label}</span>}</LeadButton>;
  if (inactive) return <span className={className}>{children}</span>;
  return <Link href={href} aria-label={label} className={className}>{children}</Link>;
}

/** One photo per screen: a phone downloads only its own version. The slide shown first loads ahead of everything else. */
function SlidePhoto({ slide, first }: { slide: HeroSlide; first: boolean }) {
  const main = slide.mobileImage || slide.image;
  if (!main) return null;
  const photo = (src: string) => getImageProps({
    src, alt: slide.imageAlt ?? (slide.kind === "image" ? slide.title : ""), fill: true, sizes: "100vw", className: "hero-photo object-cover",
    loading: first ? "eager" : "lazy", fetchPriority: first ? "high" : "low", unoptimized: !optimizable(src),
  }).props;
  const desktop = slide.mobileImage && slide.image ? photo(slide.image) : null;
  const { alt, ...props } = photo(main);
  return <picture>
    {desktop && <source media="(min-width: 768px)" srcSet={desktop.srcSet ?? desktop.src} sizes="100vw" />}
    <img alt={alt} {...props} />
  </picture>;
}

export default function Hero({ slides, shops }: { slides: HeroSlide[]; shops?: ShopLocation[] }) {
  // "/?map=1" ("Адреси магазинів" in the cart) opens the shop map right away.
  const searchParams = useSearchParams();
  const mapRequested = searchParams.get("map") === "1";
  const listRequested = searchParams.get("shops") === "1";
  const mapIndex = slides.findIndex((item) => item.kind === "map");
  const openMap = mapRequested && mapIndex >= 0;
  const [active, setActive] = useState(openMap ? mapIndex : 0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [mapInteractive, setMapInteractive] = useState(openMap);
  const [wasOpenMap, setWasOpenMap] = useState(openMap);
  if (openMap !== wasOpenMap) {
    setWasOpenMap(openMap);
    if (openMap) { setActive(mapIndex); setMapInteractive(true); }
  }
  const [firstIndex] = useState(active);
  // The map is heavy, so it is not loaded with the page: it starts during the slide before it (ready by its turn),
  // or at once when the visitor switches slides by hand.
  const [mapNeeded, setMapNeeded] = useState(openMap);
  if (!mapNeeded && mapIndex >= 0 && active === mapIndex) setMapNeeded(true);
  const beforeMap = mapIndex >= 0 && slides.length > 1 && active === (mapIndex - 1 + slides.length) % slides.length;
  useEffect(() => {
    if (!beforeMap || mapNeeded || hidden) return;
    const timer = window.setTimeout(() => setMapNeeded(true), 2000);
    return () => window.clearTimeout(timer);
  }, [beforeMap, mapNeeded, hidden]);
  // Photos of the other slides wait until the page has loaded, so they do not slow down the first one.
  const [pageLoaded, setPageLoaded] = useState(false);
  useEffect(() => {
    const done = () => setPageLoaded(true);
    if (document.readyState === "complete") { const timer = window.setTimeout(done); return () => window.clearTimeout(timer); }
    window.addEventListener("load", done, { once: true });
    return () => window.removeEventListener("load", done);
  }, []);
  const closeMap = () => {
    setMapInteractive(false);
    // So the same link opens the map again.
    if (mapRequested) window.history.replaceState(null, "", window.location.pathname);
  };
  // The map is at the top of the page; when its slide is switched off in the CMS, show the list of shops instead.
  useEffect(() => {
    if (mapRequested && mapIndex >= 0) window.scrollTo({ top: 0 });
    if (!listRequested && !(mapRequested && mapIndex < 0)) return;
    // After the navigation's own scroll to the top and the cart drawer's scroll lock.
    const timer = window.setTimeout(() => {
      document.getElementById("contacts")?.scrollIntoView();
      // So the same link works again.
      window.history.replaceState(null, "", window.location.pathname);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [mapRequested, listRequested, mapIndex]);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const elapsed = useRef(0);
  const progress = useRef<HTMLDivElement>(null);
  const rotating = slides.length > 1 && !hovered && !focused && !hidden && !reducedMotion && !mapInteractive;

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { setReducedMotion(media.matches); setHidden(document.hidden); };
    update();
    media.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => { media.removeEventListener("change", update); document.removeEventListener("visibilitychange", update); };
  }, []);
  useEffect(() => {
    if (!rotating) return;
    let previous = performance.now();
    let frame: number;
    const tick = (now: number) => {
      elapsed.current = Math.min(7000, elapsed.current + now - previous);
      previous = now;
      if (progress.current) progress.current.style.transform = `scaleX(${elapsed.current / 7000})`;
      if (elapsed.current >= 7000) {
        elapsed.current = 0;
        if (progress.current) progress.current.style.transform = "scaleX(0)";
        setActive((current) => (current + 1) % slides.length);
        return;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [rotating, slides.length, active]);

  if (!slides.length) return null;
  const currentIndex = active % slides.length;
  const slide = slides[currentIndex];
  const isMap = slide.kind === "map";
  const isImage = slide.kind === "image";
  const selectSlide = (index: number) => {
    elapsed.current = 0;
    if (progress.current) progress.current.style.transform = "scaleX(0)";
    setActive((index + slides.length) % slides.length);
    setMapNeeded(true);
    setMapInteractive(false);
  };

  /** Text and buttons of a slide; with sizerIndex — its invisible copy that only takes up space. */
  const slideCopy = (item: HeroSlide, sizerIndex?: number) => {
    const sizer = sizerIndex !== undefined;
    const Title = sizer ? "p" : "h1";
    const alignment = item.alignment === "right" ? "md:ml-auto" : item.alignment === "center" ? "mx-auto items-center text-center" : "items-start";
    return (
      <div key={sizer ? `size-${sizerIndex}` : currentIndex} {...(sizer ? { "aria-hidden": true, inert: true } : { "aria-live": rotating ? "off" as const : "polite" as const, "aria-atomic": true })}
        className={`${sizer ? "invisible" : "hero-copy"} col-start-1 row-start-1 flex w-full max-w-[720px] flex-col gap-3 md:gap-4 ${alignment} ${item.kind === "map" ? "md:!max-w-[48%]" : ""}`}>
        {/* Long CMS texts end with "…" so the banner keeps its height: title 3 lines on a phone / 2 on desktop, texts 3 lines. */}
        {item.eyebrow && <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide md:text-sm"><span className="h-[3px] w-8 shrink-0 bg-[#e53935]" /><span className="line-clamp-1">{item.eyebrow}</span></p>}
        {item.badge && <span className="bg-[#e53935] px-3 py-1 text-sm font-bold">{item.badge}</span>}
        <Title className="line-clamp-3 max-w-[320px] pb-[0.08em] text-[28px] font-medium leading-[1.1] md:line-clamp-2 md:max-w-[680px] md:text-[40px] md:font-extrabold md:leading-[1.15] lg:text-[48px]">{item.title}</Title>
        {(item.description || item.mobileDescription) && <p className="text-sm leading-relaxed text-white/90 md:text-base"><span className="line-clamp-3 md:hidden">{item.mobileDescription || item.description}</span><span className="hidden md:line-clamp-3">{item.description}</span></p>}
        {!!item.body?.length && <div className="line-clamp-3"><HeroBody blocks={item.body} /></div>}
        <div className="flex w-full flex-wrap gap-3 pt-1 md:w-auto md:pt-3">
          {item.kind === "map" && <button type="button" onClick={() => setMapInteractive(true)} className="flex min-h-12 items-center justify-center gap-3 bg-[#e53935] px-6 py-3 text-sm font-bold hover:bg-[#c62828] md:px-8 md:py-4 md:text-base">Знайти магазини<LineIcon name="pin" /></button>}
          {item.href && item.label && <SlideLink inactive={sizer} href={item.href} className="flex min-h-12 items-center justify-center gap-3 bg-[#e53935] px-6 py-3 text-sm font-bold hover:bg-[#c62828] md:px-8 md:py-4 md:text-base">{item.label}<HomeIcon name="arrow-white" /></SlideLink>}
          {item.secondaryHref && item.secondaryLabel && <SlideLink inactive={sizer} href={item.secondaryHref} className="flex min-h-12 items-center justify-center gap-3 border-2 border-white px-6 py-3 text-sm font-bold hover:bg-white/15 md:px-8 md:py-4 md:text-base">{item.secondaryLabel}<HomeIcon name="arrow-white" /></SlideLink>}
        </div>
      </div>
    );
  };

  return (
    <section aria-label="Пропозиції та магазини" aria-roledescription="карусель"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      onKeyDown={(event) => {
        if (mapInteractive || (event.target as HTMLElement).closest("input, textarea, select")) return;
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault(); selectSlide(currentIndex + (event.key === "ArrowRight" ? 1 : -1));
        }
      }}
      onTouchStart={(event) => {
        if (!mapInteractive && event.touches.length === 1) touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      }}
      onTouchCancel={() => { touchStart.current = null; }}
      onTouchEnd={(event) => {
        const start = touchStart.current; touchStart.current = null;
        if (!start || mapInteractive) return;
        const dx = event.changedTouches[0].clientX - start.x;
        const dy = event.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) selectSlide(currentIndex + (dx < 0 ? 1 : -1));
      }}
      className="home-hero relative isolate w-full overflow-hidden bg-ink text-white">
      {slides.map((background, index) => <div key={`${index}:${background.title}`} aria-hidden={index !== currentIndex} inert={index !== currentIndex}
        className={`hero-media absolute inset-0 bg-ink ${index === currentIndex ? "opacity-100" : "pointer-events-none opacity-0"}`}>
        {background.kind !== "map" ? (index === firstIndex || index === currentIndex || pageLoaded) && <SlidePhoto slide={background} first={index === firstIndex} />
          : mapNeeded ? <ShopMap shops={shops} interactive={index === currentIndex && mapInteractive} onClose={closeMap} />
          : <div className="absolute inset-0 bg-[#dfe3dc]" />}
      </div>)}
      {!mapInteractive && !isImage && <div className={`pointer-events-none absolute inset-0 z-[1] ${isMap ? "bg-gradient-to-r from-black/85 via-black/55 to-transparent" : "bg-black/45"}`} />}
      <div className={`content-container page-gutter relative z-[2] flex min-h-[340px] items-center !pt-8 !pb-24 md:min-h-[400px] md:!pt-10 lg:min-h-[440px] ${mapInteractive ? "pointer-events-none" : ""}`}>
        <div className="grid w-full grid-cols-1 items-center">
          {!mapInteractive && !isImage && slideCopy(slide)}
          {/* Invisible copies of every slide's text: the banner is always as tall as the tallest slide and does not jump on a switch. */}
          {slides.map((item, index) => item.kind !== "image" && slideCopy(item, index))}
        </div>
      </div>
      {isImage && slide.href && <SlideLink href={slide.href} label={slide.title} className="absolute inset-0 z-[2] cursor-pointer" />}
      {slides.length > 1 && !mapInteractive && <div className="absolute bottom-7 left-0 right-0 z-[3] flex items-center justify-center gap-2 px-3">
        <button type="button" aria-label="Попередній слайд" onClick={() => selectSlide(currentIndex - 1)} className="flex size-10 items-center justify-center border border-white/40 bg-black/40 hover:bg-black/60"><HomeIcon name="chevron-left" /></button>
        <div className="flex flex-wrap justify-center px-2">
          {slides.map((item, index) => <button key={`${index}-${item.title}`} type="button" onClick={() => selectSlide(index)} aria-label={`Слайд ${index + 1}: ${item.title}`} aria-current={currentIndex === index ? "true" : undefined} className="flex size-9 items-center justify-center"><span className={`h-1 w-3 transition-colors ${currentIndex === index ? "bg-[#e53935]" : "bg-white/70"}`} /></button>)}
        </div>
        <button type="button" aria-label="Наступний слайд" onClick={() => selectSlide(currentIndex + 1)} className="flex size-10 items-center justify-center border border-white/40 bg-black/40 hover:bg-black/60"><HomeIcon name="chevron-right" /></button>

      </div>}
      {slides.length > 1 && !reducedMotion && <div aria-hidden="true" className="absolute inset-x-0 bottom-0 z-[4] h-[3px] bg-white/20">
        <div ref={progress} className="hero-progress h-full origin-left bg-[#e53935]" style={{ transform: "scaleX(0)" }} />
      </div>}
    </section>
  );
}
