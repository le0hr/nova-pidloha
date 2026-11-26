import type { ProductVariation } from "@/types/product";

/**
 * Linoleum and carpet: cut from a roll. The customer picks one of the roll widths and the length; the price is per m².
 * Keep in sync with apps/cms/src/checkout/roll.ts.
 */
export const CUT_MIN = 1;
export const CUT_STEP = 0.1;
export const CUT_MAX = 50;

/** "1.5, 2, 2.5" → [1.5, 2, 2.5]; empty when the item is not sold from a roll. */
export function rollWidths(variation: Pick<ProductVariation, "rollWidths"> | undefined): number[] {
  return [...new Set(String(variation?.rollWidths ?? "").split(/[,;\s]+/).map(Number).filter((width) => width > 0))].sort((a, b) => a - b);
}
export const maxLength = (variation?: Pick<ProductVariation, "rollLength">) =>
  Math.min(CUT_MAX, variation?.rollLength && variation.rollLength > 0 ? variation.rollLength : CUT_MAX);
/** Length rounded to the 10 cm step and kept within the roll. */
export const snapLength = (length: number, max: number) =>
  Math.min(max, Math.max(CUT_MIN, Math.round((Number(length) || CUT_MIN) * 10) / 10));
export const cutArea = (width: number, length: number) => Math.round(width * length * 1000) / 1000;
/** "3 × 4,2 м = 12,6 м²" */
export const cutLabel = (width: number, length: number) =>
  `${width.toLocaleString("uk-UA")} × ${length.toLocaleString("uk-UA")} м = ${cutArea(width, length).toLocaleString("uk-UA")} м²`;
