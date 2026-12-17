"use client";

import { useState } from "react";
import { ProductVariation } from "@/types/product";
import QuantityStepper from "./QuantityStepper";
import ColorSelector from "./ColorSelector";
import { CUT_MIN, CUT_STEP, cutArea } from "@/lib/catalog/roll";
import { VariationState } from "@/types/product";

interface FloorConfiguratorProps {
  variations: ProductVariation[];
  options: {
    decor: string[];
    decor_color: string[];
    decor_glass: string[];
  };
  /** Colour name → swatch photo. */
  swatches?: Record<string, string>;
  value: VariationState;
  onChange: (value: Partial<VariationState>) => void;
  qtyM2: number;
  onQtyChange: (v: number) => void;
  unit: "m2" | "pack";
  onUnitChange: (u: "m2" | "pack") => void;
  packArea: number;
  stockM2: number;
  pricePerM2: number;
  totalPrice: number;
  packsApprox: number;
  /** False for items sold by piece/roll (no pack area): only a piece counter is shown. */
  byPack?: boolean;
  boardSize?: string;
  /** Linoleum / carpet cut from a roll: the widths, the chosen cut and the longest one. */
  roll?: { widths: number[]; width: number; length: number; max: number; onChange: (cut: { width?: number; length?: number }) => void };
}

export default function FloorConfigurator({
  value,
  options,
  swatches,
  onChange,
  qtyM2,
  onQtyChange,
  unit: unitProp,
  onUnitChange,
  packArea,
  stockM2,
  pricePerM2,
  totalPrice,
  packsApprox,
  byPack = true,
  boardSize,
  roll,
}: FloorConfiguratorProps) {
  const unit = byPack ? unitProp : "pack";

  // Everything is sold by whole packs: in m² the step is one pack's area, the unit only changes how it is shown.
  const packs = Math.max(1, Math.round(qtyM2 / packArea));
  /** What was typed when it had to be rounded ("you asked for 20 m², that is 9 packs"), until the next change. */
  const [rounded, setRounded] = useState<string | null>(null);
  const setPacks = (next: number) => onQtyChange(+(Math.max(1, next) * packArea).toFixed(4));
  const handleQtyChange = (delta: number) => { setRounded(null); setPacks(packs + delta); };
  // A typed area becomes the whole packs that cover it; typed packs or pieces are rounded to a whole number.
  const commitQty = (typed: number) => {
    const next = Math.max(1, unit === "m2" && byPack ? Math.ceil(typed / packArea - 1e-6) : Math.round(typed));
    const exact = unit === "m2" && byPack ? Math.abs(next * packArea - typed) < 0.0005 : next === typed;
    setRounded(exact ? null : unit === "m2" && byPack
      ? `${typed.toLocaleString("uk-UA")} м² → ${next} уп. (${(+(next * packArea).toFixed(3)).toLocaleString("uk-UA")} м²), продаємо цілими упаковками`
      : `Округлено до ${next}`);
    setPacks(next);
  };
  const [lengthNote, setLengthNote] = useState<string | null>(null);
  const setValue = (partial: Partial<VariationState>) => onChange(partial);

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* ===== Крок 1: Колір ===== */}
      <div className="flex flex-col gap-3">
        <ColorSelector
          decor_colors={options.decor_color}
          images={swatches}
          value={value}
          setValue={setValue}
          step={1}
          />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="font-['Outfit',sans-serif] font-bold text-[#1a1a1a] text-fs15">
            Крок 2: Кількість
          </span>
          <span className="font-['Outfit',sans-serif] font-medium text-[#b0b0b0] text-fs13">
            2/3
          </span>
        </div>

        {roll && <>
        <div className="bg-[#fff8f0] border-l-[3px] border-[#e67e22] px-3 py-2">
          <span className="font-['Outfit',sans-serif] text-fs13 font-medium text-[#e67e22]">
            Відріз із рулону: ширина × довжина, ціна {pricePerM2.toLocaleString("uk-UA")} грн/м²
          </span>
        </div>
        <div role="radiogroup" aria-label="Ширина рулону" className="flex flex-col gap-1.5">
          <span className="font-['Outfit',sans-serif] text-fs13 text-[#666]">Ширина рулону</span>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {roll.widths.map((width) => (
              <button key={width} type="button" role="radio" aria-checked={roll.width === width} onClick={() => roll.onChange({ width })}
                className={`h-11 border font-['Outfit',sans-serif] text-fs14 font-semibold transition-colors motion-reduce:transition-none ${roll.width === width
                  ? "border-[#e53935] bg-[#fff5f5] text-[#e53935] shadow-[inset_0_0_0_1px_#e53935]" : "border-[#d6d6d6] bg-white text-[#1a1a1a] hover:border-[#1a1a1a]"}`}>
                {width.toLocaleString("uk-UA")} м
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="font-['Outfit',sans-serif] text-fs13 text-[#666]">Довжина відрізу</span>
          <QuantityStepper value={roll.length} suffix="м" decimals={1} label="Довжина відрізу, м"
            minusLabel="Коротше на 10 см" plusLabel="Довше на 10 см"
            minusDisabled={roll.length <= CUT_MIN} plusDisabled={roll.length >= roll.max}
            onMinus={() => { setLengthNote(null); roll.onChange({ length: +(roll.length - CUT_STEP).toFixed(1) }); }}
            onPlus={() => { setLengthNote(null); roll.onChange({ length: +(roll.length + CUT_STEP).toFixed(1) }); }}
            onCommit={(typed) => {
              const next = Math.min(roll.max, Math.max(CUT_MIN, Math.round(typed * 10) / 10));
              setLengthNote(next === typed ? null : typed > roll.max ? `Найдовший відріз — ${roll.max.toLocaleString("uk-UA")} м`
                : typed < CUT_MIN ? `Найкоротший відріз — ${CUT_MIN} м` : `Ріжемо з кроком 10 см: ${next.toLocaleString("uk-UA")} м`);
              roll.onChange({ length: next });
            }} />
          {lengthNote && <span role="status" className="font-['Outfit',sans-serif] text-fs12 text-[#e67e22]">{lengthNote}</span>}
        </div>
        <div className="flex items-center justify-between text-fs13">
          <span className="font-['Outfit',sans-serif] text-[#1a1a1a]">Площа: {cutArea(roll.width, roll.length).toLocaleString("uk-UA")} м²</span>
          <span className="font-['Outfit',sans-serif] text-[#5c5c5c]">Від {CUT_MIN} м до {roll.max.toLocaleString("uk-UA")} м</span>
        </div>
        </>}

        {byPack && <>
        {/* Info*/}
        <div className="bg-[#fff8f0] border-l-[3px] border-[#e67e22] px-3 py-2">
          <span className="font-['Outfit',sans-serif] text-fs13 font-medium text-[#e67e22]">
            Упаковка: {packArea.toLocaleString("uk-UA")} м²{boardSize ? ` / дошка ${boardSize} мм` : ""}
          </span>
        </div>

        {/* Switcher */}
        <div role="radiogroup" aria-label="Рахувати в" className="grid grid-cols-2 gap-1 bg-[#f2f2f2] p-1">
          {([["m2", "м²"], ["pack", "упаковки"]] as const).map(([key, text]) => (
            <button key={key} type="button" role="radio" aria-checked={unit === key} onClick={() => { setRounded(null); onUnitChange(key); }}
              className={`h-10 font-['Outfit',sans-serif] text-fs14 font-semibold transition-colors motion-reduce:transition-none ${unit === key
                ? "bg-white text-[#e53935] shadow-[0_1px_3px_#0000001f]" : "text-[#666] hover:text-[#1a1a1a]"}`}>
              {text}
            </button>
          ))}
        </div>
        </>}

        {/* Quantity: typed or − / + by one pack (piece) */}
        {!roll && <div className="flex flex-col gap-1.5">
          <QuantityStepper
            value={unit === "m2" && byPack ? +(packs * packArea).toFixed(3) : packs}
            suffix={!byPack ? "шт." : unit === "m2" ? "м²" : "уп."}
            decimals={unit === "m2" && byPack ? 3 : 0}
            label={!byPack ? "Кількість, шт." : unit === "m2" ? "Площа, м²" : "Кількість упаковок"}
            minusLabel={byPack ? "Менше на одну упаковку" : "Менше на одну штуку"}
            plusLabel={byPack ? "Більше на одну упаковку" : "Більше на одну штуку"}
            minusDisabled={packs <= 1}
            onMinus={() => handleQtyChange(-1)} onPlus={() => handleQtyChange(1)} onCommit={commitQty} />
          {rounded && <span role="status" className="font-['Outfit',sans-serif] text-fs12 text-[#e67e22]">{rounded}</span>}
        </div>}

        {byPack && <div className="flex items-center justify-between text-fs13">
          <span className="font-['Outfit',sans-serif] font-semibold text-[#1a1a1a]">
            {unit === "m2" ? `${packsApprox} уп.` : `${(+(packsApprox * packArea).toFixed(3)).toLocaleString("uk-UA")} м²`}
          </span>
          <span className="font-['Outfit',sans-serif] text-[#5c5c5c]">
            Мінімальне замовлення: 1 уп. ({packArea.toLocaleString("uk-UA")} м²)
          </span>
        </div>}
      </div>

      
    </div>
  );
}