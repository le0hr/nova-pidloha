"use client";

import { useRef } from "react";
import { usePour } from "@/lib/pour";
import Filters from "./Filters";
import { FilterLabel } from "./MobileFilterButton";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function MobileDrawer({ isOpen, onClose }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  usePour(panel, "filters", "left", isOpen, true);

  return (
    <div className="pour-drawer fixed inset-0 z-50 flex overflow-hidden xl:hidden" data-state={isOpen ? "open" : "closed"}>
      {/* Backdrop */}
      <div
        className="pour-backdrop absolute inset-0 bg-[#1a1a1a]/45 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Panel */}
      <div
        ref={panel}
        className="pour relative h-dvh max-h-full w-[300px] max-w-full min-w-0 bg-[#e53935]"
      >
      <div className="pour-sheet relative h-full bg-white">
      <span aria-hidden="true" className="pour-ghost flex items-center gap-[6px] border border-[#e0e0e0] px-[12px]"><FilterLabel /></span>
      <div className="pour-flow h-full overflow-y-auto overflow-x-hidden overscroll-contain p-[16px]">
        <div className="flex items-center justify-between mb-[20px]">
          <span className="font-['Outfit',sans-serif] font-bold text-[#1a1a1a] text-[16px]">
            Фільтри
          </span>
          <button
            aria-label="Закрити фільтри"
            onClick={onClose}
            className="size-[36px] flex items-center justify-center hover:bg-[#f7f7f7] transition-colors duration-150"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
              <path
                d="M15 5L5 15M5 5l10 10"
                stroke="#1A1A1A"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <Filters />
      </div>
      </div>
      </div>
    </div>
  );
}