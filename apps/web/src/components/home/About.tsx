import type { HomeAbout } from "@/types/home";
import SectionHeader from "./SectionHeader";
import RollingNumber from "./RollingNumber";

/** Approximate width in em, as RollingNumber draws it: a digit takes 0.65em. */
const widthEm = (value: string) => [...value].reduce((sum, character) => sum + (/\d/.test(character) ? 0.65 : character === " " ? 0.3 : 0.8), 0);

/** *word* in a CMS text is the accent: red in the title (as on the page «Про нас»), bold in the texts. */
const accented = (text: string, className: string) => text.split(/(\*[^*\n]+\*)/).map((part, index) =>
  /^\*[^*]+\*$/.test(part) ? <span key={index} className={className}>{part.slice(1, -1)}</span> : part);
const BOLD = "font-bold text-[#1a1a1a]";

/** Block «Про компанію»; texts and numbers come from CMS Global → «Про компанію на головній». */
export default function About({ about }: { about: HomeAbout }) {
  // One size for all numbers: 40px, or smaller when the longest one would not fit its card.
  const size = `min(40px, calc(100cqi / ${Math.max(1, ...about.stats.map((stat) => widthEm(stat.value))).toFixed(2)}))`;
  return (
    <section aria-labelledby="about-title" className="bg-white">
      <div className={`content-container page-gutter grid gap-5 !py-8 md:gap-10 md:!py-16 lg:gap-16 lg:!py-20 ${about.stats.length ? "lg:grid-cols-[1.4fr_1fr]" : ""}`}>
        <div className="flex flex-col justify-center gap-3 md:gap-4">
          <SectionHeader id="about-title" eyebrow={about.eyebrow} title={accented(about.title, "text-[#e53935]")} description={about.description && accented(about.description, BOLD)} full />
          {about.text.map((text, index) => <p key={index} className="text-sm leading-relaxed whitespace-pre-line text-[#666]">{accented(text, BOLD)}</p>)}
          {about.note && <p className="text-xs text-[#666] md:pt-2">{accented(about.note, BOLD)}</p>}
        </div>
        {about.stats.length > 0 && <dl className="grid grid-cols-2 gap-3 md:gap-4">
          {about.stats.map((stat, index) => <div data-home-reveal="" key={index} className="border border-[#e0e0e0] bg-white p-4 odd:last:col-span-2 md:p-6">
            <div className="@container flex flex-col gap-2">
              <dt className="order-2 text-sm leading-snug font-semibold">{stat.label}</dt>
              <dd className="leading-none font-extrabold whitespace-nowrap text-[#e53935]" style={{ fontSize: size }}><RollingNumber value={stat.value} /></dd>
            </div>
          </div>)}
        </dl>}
      </div>
    </section>
  );
}
