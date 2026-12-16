import SectionHeader from "./SectionHeader";
import VerticalCardCarousel from "./VerticalCardCarousel";
import RandomCardGroup from "./RandomCardGroup";
import HomeCard, { categoryCardCarousel } from "./HomeCard";

import type { HomeCategory, HomeCategoryColumn } from "@/types/home";
import { homeCardColumns } from "@/lib/catalog/home-cards";

// Design previews are shown until the columns are filled in CMS Global → «Категорії на головній».
const previews: HomeCategory[] = [
  { parentName: "Підлога", name: "Ламінат", description: "Зносостійкі покриття відомих європейських брендів", image: "/images/home/laminate.webp", href: "/catalog/pidloha" },
  { parentName: "Підлога", name: "SPC підлога", description: "100% водостійка мінерально-композитна основа", image: "/images/home/spc.webp", href: "/catalog/pidloha" },
  { parentName: "Підлога", name: "Вінілова підлога", description: "Тихе, тепле та стійке покриття для будь-якої кімнати", image: "/images/home/vinyl.webp", href: "/catalog/pidloha" },
  { parentName: "Міжкімнатні двері", name: "Класичні", description: "Сучасні та класичні моделі з надійною фурнітурою", image: "/images/home/doors.webp", href: "/catalog/dveri-mizhkimnatni" },
];

export default function Categories({ columns: cmsColumns }: { columns: HomeCategoryColumn[] }) {
  // CMS columns as chosen there; design previews keep the original layout (every column scrolls through all of them).
  const columns = cmsColumns.length
    ? cmsColumns
    : homeCardColumns(previews, category => category.name).map(categories => ({ title: categories[0].parentName ?? "", categories }));
  return (
    <section id="categories" aria-labelledby="categories-title" className="content-container page-gutter flex scroll-mt-6 flex-col gap-4 !py-6 md:gap-10 md:!py-16 lg:!py-20">
      <SectionHeader id="categories-title" eyebrow="Каталог продукції" title="Наші категорії" mobileTitle="Категорії" description="Оберіть найкращі матеріали для ремонту" />
      <RandomCardGroup className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-4">
        {columns.map((column) => (
          <VerticalCardCarousel key={column.categories[0].href + column.categories[0].name} label={`Категорії: ${column.title}`} {...categoryCardCarousel} slides={column.categories.map(category => ({ key: category.href + category.name, content: (
            // Only the button navigates to the subcategory.
            <HomeCard title={category.name} href={category.href} image={category.image} badge={category.parentName}
              description={category.description} actionLabel="Переглянути" />
          ) }))} />
        ))}
      </RandomCardGroup>
    </section>
  );
}
