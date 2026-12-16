import Link from "next/link";
import type { HomeProduct, HomeProductColumn } from "@/types/home";
import HomeIcon from "./HomeIcon";
import SectionHeader from "./SectionHeader";
import VerticalCardCarousel from "./VerticalCardCarousel";
import RandomCardGroup from "./RandomCardGroup";
import HomeCard, { productCardCarousel } from "./HomeCard";

import { homeCardColumns } from "@/lib/catalog/home-cards";

// Design previews link to the catalog; shown until the columns are filled in CMS Global → «Популярні товари».
const previews: HomeProduct[] = [
  { name: "Ламінат Kronospan Castello Classic Oak", href: "/catalog/pidloha", image: "/images/home/product-laminate.webp", price: null },
  { name: "SPC підлога Rocko Vinyl Toffee Oak", href: "/catalog/pidloha", image: "/images/home/product-spc.webp", price: null },
  { name: "Вінілова плитка IVC Camino Wood", href: "/catalog/pidloha", image: "/images/home/product-vinyl.webp", price: null },
  { name: "Двері міжкімнатні Porta Loft Grau", href: "/catalog/dveri-mizhkimnatni", image: "/images/home/product-door.webp", price: null },
];

export default function PopularProducts({ columns: cmsColumns }: { columns: HomeProductColumn[] }) {
  // CMS columns as chosen there; design previews: every column scrolls through all of them.
  const columns = cmsColumns.length
    ? cmsColumns
    : homeCardColumns(previews, product => product.name).map(products => ({ title: "Підлога та двері", products }));

  return (
    <section aria-labelledby="popular-title" className="bg-white md:bg-[#f5f5f5]">
      <div className="content-container page-gutter flex flex-col gap-4 !pt-0 !pb-6 md:gap-10 md:!py-16 lg:!py-20">
        <div className="flex items-center justify-between gap-4">
          <SectionHeader id="popular-title" eyebrow="Тренди сезону" title="Популярні товари" description="Обирайте підлогу та двері для вашого дому" />
          <Link href="#categories" className="hidden items-center gap-2 text-sm font-bold text-[#e53935] hover:underline md:flex">Всі товари<HomeIcon name="arrow-red" size={16} /></Link>
        </div>
        <RandomCardGroup className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-4">
          {columns.map((column) => (
            <VerticalCardCarousel key={column.products[0].name + column.products[0].href} label={`Товари: ${column.title}`} {...productCardCarousel} slides={column.products.map((product) => ({ key: product.name + product.href, content: (
              <HomeCard title={product.name} href={product.href} image={product.image} imagePortrait={product.imagePortrait} badge={product.badge} badges={product.badges}
                description={product.description} actionLabel="Обрати" linkContent
                footer={<p className="text-[17px] leading-tight font-bold whitespace-nowrap text-[#1a1a1a] md:text-lg">{product.price !== null ? <><span className="text-xs font-normal text-[#666] md:text-sm">від </span>₴ {product.price.toLocaleString("uk-UA")}{product.unit && <span className="text-xs font-normal text-[#666] md:text-sm"> /{product.unit}</span>}</> : <span className="text-fs11 font-normal text-[#666] md:text-xs">Ціну уточнюйте в каталозі</span>}</p>} />
            ) }))} />
          ))}
        </RandomCardGroup>
      </div>
    </section>
  );
}
