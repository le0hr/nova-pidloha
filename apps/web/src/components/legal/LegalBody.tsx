import type { ReactNode } from "react";
import Link from "next/link";
import { SITE_NAME } from "@/lib/seo";
import { telHref } from "@/lib/site-contacts";
import { sellerCode, sellerLine, type LegalBlock, type Seller } from "@/lib/services/legal.service";

export type LegalValues = { seller: Seller | null; phone?: string; email?: string; shops: string[] };

const link = "font-semibold text-[#1a1a1a] underline decoration-[#e53935] decoration-2 underline-offset-4 hover:text-[#e53935] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e53935]";
const TOKEN = /\{(реквізити|продавець|код|адреса|телефон|пошта|магазини)\}/gu;

/** {телефон}, {реквізити}… in the CMS text → today's data from Global; a field not filled in yet reads "—". */
function fill(text: string, values: LegalValues, inLink: boolean): ReactNode {
  if (!text.includes("{")) return text;
  const { seller, phone, email, shops } = values;
  const shop = `«${SITE_NAME}»`;
  return text.split(TOKEN).map((part, index) => {
    if (index % 2 === 0) return part;
    if (part === "реквізити") return seller ? sellerLine(seller) : shop;
    if (part === "продавець") return seller?.name || shop;
    if (part === "код") return (seller && sellerCode(seller.code)) || "—";
    if (part === "адреса") return seller?.address || "—";
    if (part === "магазини") return shops.join("; ") || "—";
    const [value, href] = part === "телефон" ? [phone, phone && telHref(phone)] : [email, email && `mailto:${email}`];
    if (!value) return "—";
    return inLink ? value : <a key={index} href={href} className={`${link} whitespace-nowrap`}>{value}</a>;
  });
}

function Node({ node, values, inLink = false }: { node: LegalBlock; values: LegalValues; inLink?: boolean }): ReactNode {
  const children = node.children?.map((child, index) => <Node key={index} node={child} values={values} inLink={inLink || node.type === "link"} />);
  switch (node.type) {
    case "text": {
      let result: ReactNode = fill(node.text ?? "", values, inLink);
      if (node.bold) result = <strong className="font-semibold text-[#1a1a1a]">{result}</strong>;
      if (node.italic) result = <em>{result}</em>;
      if (node.underline) result = <u>{result}</u>;
      if (node.strikethrough) result = <s>{result}</s>;
      return result;
    }
    case "link": {
      const url = node.url?.trim() ?? "";
      if (/^\/(?!\/)|^#/.test(url)) return <Link href={url} className={link}>{children}</Link>;
      if (/^(https?:|mailto:|tel:)/.test(url)) return <a href={url} className={link} {...(url.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{children}</a>;
      return <>{children}</>;
    }
    case "list":
      return node.format === "ordered"
        ? <ol className="flex list-decimal flex-col gap-2.5 pl-6 marker:font-bold marker:text-[#e53935]">{children}</ol>
        : <ul className="flex flex-col gap-2.5">{children}</ul>;
    case "list-item":
      return <li className="relative pl-5 before:absolute before:top-[0.75em] before:left-0 before:h-0.5 before:w-2.5 before:bg-[#e53935] [ol>&]:pl-1 [ol>&]:before:hidden">{children}</li>;
    case "heading":
      return <h3 className="pt-2 text-lg font-bold leading-snug text-[#1a1a1a]">{children}</h3>;
    case "quote":
      return <blockquote className="border-l-2 border-[#e53935] bg-[#fafafa] px-4 py-3">{children}</blockquote>;
    case "paragraph":
      return node.children?.some(child => child.text || child.children?.length) ? <p>{children}</p> : null;
    default:
      return null;
  }
}

/** Text of one section of a legal page from the CMS editor. */
export default function LegalBody({ blocks, values }: { blocks: LegalBlock[]; values: LegalValues }) {
  return <div className="flex flex-col gap-4 text-base leading-relaxed text-[#444]">
    {blocks.map((block, index) => <Node key={index} node={block} values={values} />)}
  </div>;
}
