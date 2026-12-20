import LineIcon from "@/components/LineIcon";
import Image from "next/image";
import Link from "next/link";
import { MAIN_CATEGORIES, categoryHref } from "@/lib/catalog/categories";
import { telHref, type SiteContacts } from "@/lib/site-contacts";
import { sellerLine, type LegalLink, type Seller } from "@/lib/services/legal.service";

const PRODUCTS = [
  ...MAIN_CATEGORIES,
  { label: "Фурнітура", slug: "furnitura" },
];

/**
 * Contacts and seller details come from CMS Global (phone, email, showrooms, «Реквізити продавця»), the legal links
 * from CMS «Юридична сторінка»; nothing is shown for empty fields.
 */
export default function Footer({ contacts, seller, legal = [] }: { contacts?: SiteContacts; seller?: Seller | null; legal?: LegalLink[] }) {
  const addresses = (contacts?.shops ?? []).map(shop => shop.address).filter((address): address is string => Boolean(address));
  return (
    <footer className="site-footer">
      <div className="content-container px-4 lg:px-[var(--desktop-page-gutter)]">
      <div className="footer-inner">
        <div>
          <div className="footer-brand">
            <img src="/nova-pidloha.png" alt="" />
            <b>
              НОВА ПІДЛОГА <em>ТА ДВЕРІ</em>
            </b>
          </div>
          <p>
            Ламінат, вінілова підлога, лінолеум, ковролін, міжкімнатні та вхідні двері — у виставкових залах
            у Черкасах і з доставкою по Україні.
          </p>
        </div>
        <nav className="footer-links" aria-label="Продукція">
          <b>ПРОДУКЦІЯ</b>
          {PRODUCTS.map(item => <Link key={item.slug} href={categoryHref(item.slug)}>{item.label}</Link>)}
        </nav>
        <div className="footer-links">
          <b>КОНТАКТИ</b>
          {contacts?.phone && <a href={telHref(contacts.phone)} className="flex items-start gap-2"><LineIcon name="phone" className="w-[1.2em]" />{contacts.phone}</a>}
          {contacts?.email && <a href={`mailto:${contacts.email}`} className="flex items-start gap-2"><LineIcon name="mail" className="w-[1.2em]" />{contacts.email}</a>}
          {addresses.map(address => <span key={address} className="flex items-start gap-2"><LineIcon name="pin" className="w-[1.2em]" />{address}</span>)}
          <Link href="/#contacts">Магазини на мапі</Link>
          <Link href="/about">Про нас</Link>
        </div>
      </div>
      <div className="copyright flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="flex flex-col gap-1">
          <span>© {new Date().getFullYear()} Нова Підлога та Двері. Всі права захищені.</span>
          {seller && <span className="text-[#8c8c8c]">{sellerLine(seller, " · ")}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
          {legal.length > 0 && <nav aria-label="Правова інформація" className="flex flex-wrap gap-x-6 gap-y-2">
            {legal.map(page => <Link key={page.slug} href={`/${page.slug}`} className="transition-colors hover:text-white">{page.title}</Link>)}
          </nav>}
          {/* LiqPay brand book: the colour logo with white lettering on a dark background, at least 12 px high, nothing glued to it. */}
          <Image src="/images/payments/liqpay.svg" alt="Оплата через LiqPay" width={500} height={104} className="h-[18px] w-auto sm:h-[22px]" />
        </div>
      </div>
      </div>
    </footer>
  );
}
