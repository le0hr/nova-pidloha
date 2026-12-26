import { Outfit } from "next/font/google";

/** The site's text font, downloaded at build time and served from our own server. Styles refer to it by name ("Outfit"). */
export const textFont = Outfit({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-text" });
