"use client";

import type { ReactNode } from "react";
import DoorDecorSelector from "./DoorDecorSelector";
import { StepHeader } from "./StepHeader";
import ColorSelector from "./ColorSelector";
import AccentSelector from "./AccentSelector";
import { VariationState } from "@/types/product";
import LeadButton from "@/components/lead/LeadButton";
import LineIcon from "@/components/LineIcon";
import type { Dimension, Size, SizeRule } from "@/lib/catalog/sizing";

/** Door size: buttons only; another size is a request to a manager. */
export interface SizeOptions {
  widths: number[];
  heights: number[];
  value: Size;
  rules: Record<Dimension, SizeRule[]>;
  allowed: Record<Dimension, number[]>;
  /** Surcharge of the chosen size, % (width and height added up). */
  percent: number;
  custom: boolean;
  /** Catalog notes for the chosen size. */
  notes: string[];
  onPick: (size: Partial<Size>) => void;
  /** For the "other size" request. */
  productName: string;
}

/** Same look as the decor and glass options above, four to a row. */
const chip = (active: boolean) => `flex min-h-11 items-center justify-center bg-white px-2 py-2 font-['Outfit',sans-serif] product-option-btn transition-colors ${
  active ? "outline outline-2 outline-[#e53935] font-bold text-[#e53935]" : "outline outline-1 outline-[#e0e0e0] font-semibold text-[#1a1a1a] hover:outline-[#bbb]"}`;

interface Props {
  beforeDimensions?: ReactNode;
  /** Door size step; hardware and other non-sized goods have none. */
  sizes?: SizeOptions;
  additionalCount?: number;
  /** Note next to the colour step; omitted when colours are priced differently. */
  colorNote?: string;
  /** Colour name → swatch photo. */
  swatches?: Record<string, string>;
  value: VariationState;
  onChange: (value: Partial<VariationState>) => void;
  options: {
    decor: string[];
    decor_color: string[];
    decor_glass: string[];
  };
}



export default function VariationSelector({ value, onChange, options, beforeDimensions, additionalCount = 0, sizes, colorNote, swatches }: Props) {
  const setValue = (partial: Partial<VariationState>) => onChange(partial);

  const baseCount = Object.values(options).filter((values) => values.length > 0).length;
  const total = baseCount + additionalCount + (sizes ? 1 : 0);

  const dimensions = sizes ? ([
    { key: "width", label: "Ширина, мм", standards: sizes.widths },
    { key: "height", label: "Висота, мм", standards: sizes.heights },
  ] as const).filter((dimension) => dimension.standards.length > 0) : [];

  return (
    <div className="flex flex-col gap-5 w-full">
      {options.decor.length > 0 && <DoorDecorSelector decors={options.decor} value={value} setValue={setValue} step={1} total={total} />}
      {options.decor_color.length > 0 && <ColorSelector decor_colors={options.decor_color} images={swatches} value={value} setValue={setValue} step={Number(options.decor.length > 0) + 1} total={total} note={colorNote} />}
      {options.decor_glass.length > 0 && <AccentSelector accents={options.decor_glass} value={value} setValue={setValue} step={baseCount} total={total} />}
      {beforeDimensions}

      {sizes && <div className="flex flex-col gap-2.5">
        <StepHeader label={`Крок ${total}: Розмір`} step={`${total}/${total}`} />

        {dimensions.map((dimension) => (
          <div key={dimension.key} className="flex flex-col gap-1">
            <span className="font-['Outfit',sans-serif] text-fs12 text-[#9e9e9e]">{dimension.label}</span>
            <div className="grid grid-cols-4 gap-2">
              {dimension.standards.map((size) => (
                <button key={size} type="button" aria-pressed={sizes.value[dimension.key] === size}
                  onClick={() => sizes.onPick({ [dimension.key]: size })} className={chip(sizes.value[dimension.key] === size)}>{size}</button>
              ))}
            </div>
          </div>
        ))}

        <LeadButton request={{ kind: "consultation", source: "product", productName: sizes.productName,
          comment: "Потрібен інший розмір дверей, ширина × висота: " }}
          className="flex w-fit items-center gap-2 font-['Outfit',sans-serif] text-fs12 font-semibold text-[#e53935] underline decoration-[#e53935]/40 underline-offset-4 transition-colors hover:decoration-[#e53935]">
          <LineIcon name="phone" className="w-4" />Потрібен інший розмір? Зв’яжіться з менеджером
        </LeadButton>

        {sizes.notes.map((note) => (
          <div key={note} className="flex items-start gap-2 border-l-[3px] border-[#9e9e9e] bg-[#f5f5f5] px-3 py-2">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="mt-px shrink-0">
              <circle cx="7" cy="7" r="6" stroke="#757575" strokeWidth="1.5" />
              <path d="M7 6.5v3.5M7 4v.25" stroke="#757575" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span className="font-['Outfit',sans-serif] text-fs12 text-[#555]">{note}</span>
          </div>
        ))}

        {sizes.custom && (
          <div className="flex items-center gap-2 border-l-[3px] border-[#e67e22] bg-[#fef5ed] px-3 py-2">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="shrink-0">
              <circle cx="7" cy="7" r="6" stroke="#E67E22" strokeWidth="1.5" />
              <path d="M7 4.5v3M7 9.5v.25" stroke="#E67E22" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span className="font-['Outfit',sans-serif] text-fs12 font-medium text-[#e67e22]">
              {sizes.percent ? `Нестандартний розмір: +${sizes.percent}% до ціни стандартного` : "Нестандартний розмір без націнки"}
            </span>
          </div>
        )}
      </div>}
    </div>
  );
}
