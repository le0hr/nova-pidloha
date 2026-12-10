"use client";

import { useEffect } from "react";
import { useLeadStore, type LeadProduct } from "@/store/lead-store";

/** Tells the pop-up offer which product is open. */
export default function LeadProductView({ slug, name, category }: LeadProduct) {
  const viewProduct = useLeadStore((state) => state.viewProduct);
  useEffect(() => {
    viewProduct({ slug, name, category });
    return () => viewProduct(null);
  }, [slug, name, category, viewProduct]);
  return null;
}
