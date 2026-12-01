"use client";

import type { ReactNode } from "react";
import { useLeadStore, type LeadRequest } from "@/store/lead-store";

/** Any button that opens the request form; onClick runs first (e.g. closes the menu or the cart). */
export default function LeadButton({ request, className, children, onClick }: { request: LeadRequest; className?: string; children: ReactNode; onClick?: () => void }) {
  const openLead = useLeadStore((state) => state.openLead);
  return <button type="button" className={className} onClick={() => { onClick?.(); openLead(request); }}>{children}</button>;
}
