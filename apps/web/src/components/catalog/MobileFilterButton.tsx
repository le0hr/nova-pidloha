"use client";

import { useFilterDrawer } from "./FilterDrawerContext";

export function FilterLabel() {
  return (
    <>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M2 4h12M4 8h8M6 12h4"
          stroke="#1A1A1A"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <span className="font-['Outfit',sans-serif] font-medium text-[#1a1a1a] text-fs13">
        Фільтри
      </span>
    </>
  );
}

export default function MobileFilterButton() {
  const { open } = useFilterDrawer();

  return (
    <button
      data-pour="filters"
      onClick={open}
      className="flex items-center gap-[6px] border border-[#e0e0e0] px-[12px] py-[8px] hover:border-[#1a1a1a] transition-colors duration-200"
    >
      <FilterLabel />
    </button>
  );
}