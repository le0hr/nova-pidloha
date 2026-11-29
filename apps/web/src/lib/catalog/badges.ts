/** Product badges from the CMS collection «Значок»: any label with a preset or custom background and white/black text. */
export type Badge = { name: string; background: string; text: string };
export type RawBadge = { name?: string | null; color?: string | null; customColor?: string | null; textColor?: string | null };

/** GraphQL selection for a product's badges (in the CMS order). */
export const BADGE_FIELDS = "badges(pagination: {limit: 10}) { name color customColor textColor }";

const PRESETS: Record<string, string> = {
  red: "#e53935", black: "#1a1a1a", green: "#2e7d32", orange: "#ef6c00", blue: "#1565c0", yellow: "#fbc02d", gray: "#757575",
};

export function productBadges(raw: RawBadge[] | null | undefined): Badge[] {
  return (raw ?? []).flatMap((badge) => {
    const name = badge.name?.trim();
    if (!name) return [];
    const custom = /^#[0-9a-f]{6}$/i.test(badge.customColor ?? "") ? badge.customColor! : null;
    return [{ name, background: custom ?? PRESETS[badge.color ?? ""] ?? PRESETS.red, text: badge.textColor === "black" ? "#1a1a1a" : "#ffffff" }];
  });
}
