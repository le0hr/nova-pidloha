import type { Badge } from "@/lib/catalog/badges";

/** Badge plates (CMS «Значок»): stacked on cards, in a row on the product page. */
export default function ProductBadges({ badges, className = "", size = "card" }: { badges: Badge[]; className?: string; size?: "card" | "page" | "home" }) {
  if (!badges.length) return null;
  const text = size === "page" ? "text-fs12 md:text-fs13" : size === "home" ? "text-fs10 md:text-xs" : "text-xs";
  return (
    <span className={`flex items-start gap-1.5 ${className}`}>
      {badges.map((badge) => (
        <span key={badge.name} style={{ backgroundColor: badge.background, color: badge.text }}
          className={`px-2 py-1 font-outfit font-bold uppercase leading-none tracking-wide ${text}`}>{badge.name}</span>
      ))}
    </span>
  );
}
