"use client"

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const navClass = "flex items-start border border-[#E0E0E0] px-4 py-2 text-[#1A1A1A] font-['Outfit'] text-fs13 font-normal leading-normal";

/** Real links (not buttons), so search engines can walk every catalog page. */
export default function Pagination({
        lastPage=8,
    }: {
        lastPage: number;
    }) {
    const pathname = usePathname();
    const searchParams = useSearchParams();

    const currentPage = Number(searchParams.get("page")) || 1;
    const pageHref = (page: number) => {
        const params = new URLSearchParams(searchParams.toString());

        if (page === 1) {
            params.delete("page");
        } else {
            params.set("page", String(page));
        }

        return params.size ? `${pathname}?${params.toString()}` : pathname;
    };

    /** First, last, the current page and both its neighbours (so the next page is always one click away);
     *  a gap of one page shows that page instead of "...". */
    const getPages = () => {
        const from = Math.max(1, Math.min(currentPage - 1, lastPage - 2));
        const to = Math.min(lastPage, Math.max(currentPage + 1, 3));
        const shown = new Set([1, lastPage]);
        for (let page = from; page <= to; page++) shown.add(page);
        const sorted = [...shown].sort((a, b) => a - b);
        const pages: (number | string)[] = [];
        sorted.forEach((page, index) => {
            const gap = index ? page - sorted[index - 1] : 1;
            if (gap === 2) pages.push(page - 1);
            else if (gap > 2) pages.push("...");
            pages.push(page);
        });
        return pages;
    };

    const pages = getPages();
    if (lastPage <= 1) return null;
    return(

        <nav aria-label="Сторінки каталогу" className="flex flex-wrap items-center justify-between gap-y-3 self-stretch border-t border-[#E0E0E0] py-4">
            {/* Previous */}
            {currentPage === 1 ? (
                <span aria-disabled="true" className={`${navClass} cursor-not-allowed opacity-40`}>Назад</span>
            ) : (
                <Link href={pageHref(currentPage - 1)} rel="prev" className={navClass}>Назад</Link>
            )}

            {/* Pages: on phones a row of their own above the two buttons */}
            <div className="flex items-center gap-2 max-sm:order-first max-sm:w-full max-sm:justify-center max-sm:gap-1">
                {pages.map((page, index) => {
                if (typeof page === "string") {
                    return (
                    <span
                        key={`dots-${index}`}
                        className="px-1 text-[#1A1A1A] font-['Outfit'] text-fs13"
                    >
                        ...
                    </span>
                    );
                }

                const isActive = page === currentPage;

                return (
                    <Link
                    key={page}
                    href={pageHref(page)}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex min-w-8 items-start justify-center px-3 py-2 font-['Outfit'] text-fs13 leading-normal ${
                        isActive
                        ? "bg-[#E53935] font-bold text-white"
                        : "text-[#1A1A1A] font-normal hover:bg-[#F5F5F5]"
                    }`}
                    >
                    {page}
                    </Link>
                );
                })}
            </div>

            {/* Next */}
            {currentPage >= lastPage ? (
                <span aria-disabled="true" className={`${navClass} cursor-not-allowed opacity-40`}>Вперед</span>
            ) : (
                <Link href={pageHref(currentPage + 1)} rel="next" className={navClass}>Вперед</Link>
            )}
        </nav>
    )
    
}
