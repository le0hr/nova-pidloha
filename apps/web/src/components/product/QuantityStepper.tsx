"use client";

import { useState } from "react";

const format = (value: number, decimals: number) => value.toLocaleString("uk-UA", { maximumFractionDigits: decimals, useGrouping: false });
/** "2,5" and "2.5" are the same; anything else that is not a positive number is null. */
const parse = (text: string) => {
  const value = Number(text.trim().replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(value) && value > 0 ? value : null;
};

/**
 * A quantity: − / + buttons and a field the number can be typed into. While typing nothing is rounded; the typed value is
 * handed to onCommit on Enter or when the field loses focus (the owner rounds it), Escape brings the old value back.
 * ↑ / ↓ in the field work like + / −.
 */
export default function QuantityStepper({ value, suffix, decimals = 0, label, minusLabel, plusLabel, onMinus, onPlus, onCommit, minusDisabled, plusDisabled }: {
  value: number;
  suffix?: string;
  decimals?: number;
  label: string;
  minusLabel: string;
  plusLabel: string;
  onMinus: () => void;
  onPlus: () => void;
  onCommit: (value: number) => void;
  minusDisabled?: boolean;
  plusDisabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? format(value, decimals);
  const commit = () => {
    if (draft === null) return;
    const typed = parse(draft);
    setDraft(null);
    if (typed !== null) onCommit(typed);
  };
  const button = "flex w-14 shrink-0 items-center justify-center text-[#1a1a1a] transition-colors hover:bg-[#f5f5f5] hover:text-[#e53935] active:bg-[#eeeeee] disabled:pointer-events-none disabled:opacity-30 motion-reduce:transition-none";

  return (
    <div className="flex h-14 items-stretch border border-[#d6d6d6] bg-white transition-colors focus-within:border-[#e53935] focus-within:shadow-[0_0_0_1px_#e53935] motion-reduce:transition-none">
      <button type="button" aria-label={minusLabel} disabled={minusDisabled} onClick={() => { commit(); onMinus(); }} className={`${button} border-r border-[#ececec]`}>
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M4 9h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
      <label className="flex min-w-0 flex-1 cursor-text items-baseline justify-center gap-1.5 self-center px-2">
        <input type="text" inputMode={decimals ? "decimal" : "numeric"} enterKeyHint="done" autoComplete="off" aria-label={label} value={shown}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.target.value.replace(/[^\d.,\s]/g, ""))}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            else if (event.key === "Escape") { setDraft(null); event.currentTarget.blur(); }
            else if (event.key === "ArrowUp" && !plusDisabled) { event.preventDefault(); setDraft(null); onPlus(); }
            else if (event.key === "ArrowDown" && !minusDisabled) { event.preventDefault(); setDraft(null); onMinus(); }
          }}
          style={{ width: `${Math.max(2, shown.length) + 0.6}ch` }}
          className="min-w-0 max-w-full bg-transparent text-right font-['Outfit',sans-serif] text-[22px] font-semibold tabular-nums text-[#1a1a1a] outline-none" />
        {suffix && <span aria-hidden="true" className="shrink-0 font-['Outfit',sans-serif] text-fs14 font-medium text-[#9e9e9e]">{suffix}</span>}
      </label>
      <button type="button" aria-label={plusLabel} disabled={plusDisabled} onClick={() => { commit(); onPlus(); }} className={`${button} border-l border-[#ececec]`}>
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M9 4v10M4 9h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
    </div>
  );
}
