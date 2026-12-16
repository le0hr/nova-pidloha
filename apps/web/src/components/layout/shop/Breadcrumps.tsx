type BreadcrumbItem = {
  label: string;
  href?: string;
};

export default function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Хлібні крихти" className="w-full bg-[#f7f7f7] md:bg-transparent animate-fade-in">
      <ol className="content-container page-gutter mx-auto flex w-full max-w-[1760px] flex-wrap items-center gap-x-2 gap-y-1 text-fs12 md:text-fs13">
        {items.map((item, index) => {
          // The last item is the page itself: bold and dark, not a link.
          const current = index === items.length - 1;
          return (
            <li key={`${item.href ?? item.label}:${index}`} className="flex min-w-0 items-center gap-2">
              {current || !item.href
                ? <span aria-current={current ? "page" : undefined} className={`catalog-additional font-['Outfit',sans-serif] ${current ? "font-bold text-[#1a1a1a]" : "text-[#757575]"}`}>{item.label}</span>
                : <a href={item.href} className="catalog-additional font-['Outfit',sans-serif] font-normal text-[#757575] transition-colors hover:text-[#e53935]">{item.label}</a>}
              {!current && <span aria-hidden="true" className="text-[#9e9e9e]">&gt;</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
