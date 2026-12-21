"use client";

import { useEffect } from "react";

/**
 * A wrong one-part address ("/abc") gets a 404 drawn in the browser, where React does not run inline scripts:
 * starts the container there, so a visitor who goes on to the catalog is still counted. Elsewhere it is already running.
 */
export default function TagManagerFallback({ code }: { code: string }) {
  useEffect(() => {
    if (window.dataLayer?.some(item => (item as { event?: string }).event === "gtm.js")) return;
    const script = document.createElement("script");
    script.text = code;
    document.head.append(script);
  }, [code]);
  return null;
}
