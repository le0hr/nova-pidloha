"use client";

import { useEffect, useState } from "react";
import LineIcon from "@/components/LineIcon";
import type { LeadAction, LeadSource } from "@/lib/lead";
import { useLeadStore } from "@/store/lead-store";

const PERIOD_MS = 5000;

/**
 * The main button with phrases from CMS Global → "Кнопка в шапці": every 5 seconds the phrase slides out to the left and
 * the next one comes in from the right. A click opens the form of the phrase on screen. It waits under the mouse, with
 * keyboard focus and in a hidden tab. Every change comes with a double flash, a shine moving left with the phrase and a ring (.lead-flash); with reduced motion the phrase changes without sliding (see .lead-phrase).
 */
export default function RotatingLeadButton({ actions, source, className, onClick }: { actions: LeadAction[]; source: LeadSource; className?: string; onClick?: () => void }) {
  const openLead = useLeadStore((state) => state.openLead);
  const [step, setStep] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const count = actions.length;
  const current = step % count;
  const paused = count < 2 || hovered || focused;

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => { if (!document.hidden) setStep((value) => value + 1); }, PERIOD_MS);
    return () => clearInterval(timer);
  }, [paused]);

  const { label, kind, comment } = actions[current];
  return (
    <button type="button" aria-label={label} className={`relative ${className ?? ""}`}
      onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }} onPointerLeave={() => setHovered(false)}
      onFocus={(event) => setFocused(event.currentTarget.matches(":focus-visible"))} onBlur={() => setFocused(false)}
      onClick={() => { onClick?.(); openLead({ kind, source, comment }); }}>
      {/* A new key restarts the flash together with the phrase. */}
      <span key={step} aria-hidden="true" className="lead-flash" />
      {/* All phrases share one cell: the button is as wide as the longest one and does not jump. */}
      <span aria-hidden="true" className="relative grid w-full overflow-hidden">
        {actions.map((action, index) => {
          const state = index === current ? (step ? "in" : "still") : step && index === (step - 1) % count ? "out" : "off";
          return (
            <span key={index} data-state={state} className="lead-phrase col-start-1 row-start-1 flex items-center justify-center gap-2 px-4 text-fs13 font-semibold whitespace-nowrap">
              <LineIcon name={action.kind === "measure" ? "ruler" : "phone"} className="w-5" />{action.label}
            </span>
          );
        })}
      </span>
    </button>
  );
}
