import { ensure } from './domain';

/** Linoleum and carpet cut from a roll: same rules as apps/web/src/lib/catalog/roll.ts. */
const CUT_MIN = 1;
const CUT_MAX = 50;

export const rollWidths = (variation: any): number[] =>
  [...new Set(String(variation?.rollWidths ?? '').split(/[,;\s]+/).map(Number).filter((width) => width > 0))];

/** The checked cut, or an error; area in m². */
export function rollCut(variation: any, cut: any): { width: number; length: number; area: number } {
  ensure(cut && typeof cut === 'object', 'Вкажіть ширину й довжину відрізу');
  const width = Number(cut.width), length = Number(cut.length);
  ensure(rollWidths(variation).includes(width), 'Такої ширини рулону немає');
  const max = Math.min(CUT_MAX, Number(variation.rollLength) > 0 ? Number(variation.rollLength) : CUT_MAX);
  ensure(Number.isFinite(length) && length >= CUT_MIN && length <= max && Math.abs(length * 10 - Math.round(length * 10)) < 1e-9, 'Некоректна довжина відрізу');
  return { width, length, area: Math.round(width * length * 1000) / 1000 };
}
