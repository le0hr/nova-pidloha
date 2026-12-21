import type { Rule } from './filters';
import { slugify } from './filters';
import { alike, id, same, tokens } from './text';

/**
 * Something the site has never had: a category, a filter, a value of a filter, and which goods get it. The chat proposes,
 * this checks it against the site — the same name is reused, a similar one is a question — and the plan shows it.
 */
export type SiteStructure = {
  categories: { name: string; slug: string; parent: string }[];
  groups: { name: string; slug: string; type: string; categories: string[]; values: { name: string; goods: number }[] }[];
  /** Names the goods are made of; colours belong to their covering. */
  names: { type: string[]; glass: string[]; edge: string[]; side: string[]; color: Record<string, string[]> };
  /** Rules agreed in earlier catalogs. */
  rules: Rule[];
  products: string[];
};
export type NewCategory = { name: string; parent: string; slug: string };
/** `existing`: the filter is on the site, it is only shown in more categories. */
export type NewGroup = { name: string; slug: string; categories: string[]; existing?: boolean };
export type Link = { product: string; group: string; value: string };
export type Proposal = { categories: NewCategory[]; groups: NewGroup[]; rules: Rule[]; links: Link[] };
export const emptyProposal = (): Proposal => ({ categories: [], groups: [], rules: [], links: [] });

export const RULE_FIELDS: Record<string, string> = { color: 'колір', glass: 'скло', edge: 'кромка', type: 'покриття', side: 'відкривання', construction: 'конструкція', product: 'модель', brand: 'бренд', thickness: 'товщина', class: 'клас' };
export type Input = {
  categories?: { name: string; parent: string }[];
  groups?: { name: string; categories: string[] }[];
  filters?: { group: string; value: string; field?: string; match?: string; products?: string[] }[];
  /** Names the person confirmed as new although the site has similar ones. */
  confirmed?: string[];
  remove?: string[];
};
export type Verdict = { what: 'категорія' | 'фільтр' | 'значення' | 'товари'; name: string; state: 'new' | 'exists' | 'added' | 'similar' | 'error' | 'removed'; text: string };

export function propose(proposal: Proposal, input: Input, site: SiteStructure, catalogProducts: string[]): Verdict[] {
  const verdicts: Verdict[] = [], confirmed = new Set((input.confirmed ?? []).map(id));
  const say = (what: Verdict['what'], name: string, state: Verdict['state'], text: string) => verdicts.push({ what, name, state, text });
  const near = (name: string, names: string[]) => [...new Set(names.filter((other) => !same(tokens(other), tokens(name)) && alike(tokens(other), tokens(name))))];
  const categories = () => [...site.categories, ...proposal.categories];
  const category = (text: string) => categories().find((item) => item.slug === text?.trim() || same(tokens(item.name), tokens(text)));
  const up = (slug: string) => { const all = [slug]; for (let item = categories().find((one) => one.slug === slug); item?.parent; item = categories().find((one) => one.slug === item!.parent)) all.push(item.parent); return all; };
  const root = (slug: string) => up(slug).at(-1)!;
  const groups = () => [...site.groups.map((group) => {
    const own = proposal.groups.find((item) => item.existing && item.slug === group.slug);
    return { ...group, categories: [...group.categories, ...own?.categories ?? []] };
  }), ...proposal.groups.filter((group) => !group.existing).map((group) => ({ ...group, type: 'select', values: [] as SiteStructure['groups'][number]['values'] }))];
  const valuesOf = (slug: string) => [...groups().find((group) => group.slug === slug)?.values.map((value) => value.name) ?? [], ...proposal.rules.filter((rule) => rule.group === slug).map((rule) => rule.to), ...proposal.links.filter((link) => link.group === slug).map((link) => link.value)];

  for (const name of input.remove ?? []) {
    const gone = (text: string) => same(tokens(text), tokens(name));
    const before = JSON.stringify(proposal);
    proposal.categories = proposal.categories.filter((item) => !gone(item.name));
    const groupsLeft = proposal.groups.filter((item) => !gone(item.name)), dropped = new Set(proposal.groups.filter((item) => !item.existing && !groupsLeft.includes(item)).map((item) => item.slug));
    proposal.groups = groupsLeft;
    proposal.rules = proposal.rules.filter((rule) => !dropped.has(rule.group) && !gone(rule.to) && !gone(rule.value));
    proposal.links = proposal.links.filter((link) => !dropped.has(link.group) && !gone(link.value) && !gone(link.product));
    say('значення', name, before === JSON.stringify(proposal) ? 'error' : 'removed', before === JSON.stringify(proposal) ? 'такого в пропозиції немає' : 'прибрано з пропозиції');
  }

  for (const { name, parent } of input.categories ?? []) {
    const clean = (name ?? '').trim().slice(0, 80), tops = site.categories.filter((item) => !item.parent);
    const top = tops.find((item) => item.slug === parent?.trim() || same(tokens(item.name), tokens(parent)));
    if (!clean || !top) { say('категорія', clean, 'error', clean ? `розділ «${parent}» не знайдено, є: ${tops.map((item) => item.name).join(', ')}` : 'немає назви'); continue; }
    const twin = category(clean);
    if (twin) { say('категорія', clean, 'exists', `уже є «${twin.name}» (${twin.slug}), нова не потрібна`); continue; }
    // «Розсувні» may already be a value of a door filter rather than a category of its own.
    const close = [...near(clean, categories().filter((item) => root(item.slug) === top.slug).map((item) => item.name)),
      ...groups().filter((group) => group.categories.some((slug) => root(slug) === top.slug)).flatMap((group) => group.values.map((value) => value.name).filter((value) => alike(tokens(value), tokens(clean))).map((value) => `${value} (фільтр «${group.name}»)`))];
    if (close.length && !confirmed.has(id(clean))) { say('категорія', clean, 'similar', `схоже на: ${close.slice(0, 6).join(', ')}`); continue; }
    let slug = `${top.slug}-${slugify(clean)}`;
    while (categories().some((item) => item.slug === slug)) slug += '-2';
    proposal.categories.push({ name: clean, parent: top.slug, slug });
    say('категорія', clean, 'new', `нова категорія в «${top.name}»`);
  }

  for (const { name, categories: wanted } of input.groups ?? []) {
    const clean = (name ?? '').trim().slice(0, 80), slugs: string[] = [], unknown: string[] = [];
    for (const text of wanted ?? []) { const found = category(text); if (found) slugs.push(found.slug); else unknown.push(text); }
    if (!clean || unknown.length || !slugs.length) { say('фільтр', clean, 'error', !clean ? 'немає назви' : unknown.length ? `немає категорій: ${unknown.join(', ')}` : 'вкажіть категорії, де фільтр буде видно'); continue; }
    // Doors and floors have filters of the same name («Колір») that are not the same filter.
    const roots = new Set(slugs.map(root)), mine = groups().filter((group) => group.categories.some((slug) => roots.has(root(slug))));
    const twin = mine.find((group) => same(tokens(group.name), tokens(clean)));
    if (twin) {
      // A filter of «Двері» is already seen in «Міжкімнатні».
      const extra = slugs.filter((slug) => !up(slug).some((one) => twin.categories.includes(one)));
      if (!extra.length) { say('фільтр', clean, 'exists', `уже є «${twin.name}» у цих категоріях`); continue; }
      const own = proposal.groups.find((group) => group.slug === twin.slug);
      if (own) own.categories = [...new Set([...own.categories, ...extra])]; else proposal.groups.push({ name: twin.name, slug: twin.slug, categories: extra, existing: true });
      say('фільтр', clean, 'added', `«${twin.name}» уже є, його буде видно ще в: ${extra.join(', ')}`);
      continue;
    }
    const close = near(clean, mine.map((group) => group.name));
    if (close.length && !confirmed.has(id(clean))) { say('фільтр', clean, 'similar', `схоже на: ${close.join(', ')}`); continue; }
    let slug = slugify(clean) || 'filtr';
    while (groups().some((group) => group.slug === slug)) slug += '-2';
    proposal.groups.push({ name: clean, slug, categories: [...new Set(slugs)] });
    say('фільтр', clean, 'new', `новий фільтр у: ${[...new Set(slugs)].join(', ')}`);
  }

  for (const item of input.filters ?? []) {
    const value = (item.value ?? '').trim().slice(0, 80), label = `${item.group}: ${value}`;
    const named = groups().filter((group) => group.slug === item.group?.trim() || same(tokens(group.name), tokens(item.group)));
    if (!value || named.length !== 1) { say('значення', label, 'error', !value ? 'немає значення' : named.length ? `фільтрів «${item.group}» кілька: ${named.map((group) => `${group.slug} (${group.categories.slice(0, 3).join(', ')})`).join('; ')}. Вкажіть slug` : `немає фільтра «${item.group}»: спершу додайте його`); continue; }
    const [group] = named, values = valuesOf(group.slug), exact = values.find((one) => same(tokens(one), tokens(value)));
    const close = exact ? [] : near(value, values);
    if (close.length && !confirmed.has(id(value))) { say('значення', label, 'similar', `у фільтрі «${group.name}» уже є: ${close.join(', ')}`); continue; }
    const to = exact ?? value, fresh = exact ? '' : ' (нове значення)';
    if (!item.match?.trim() && !item.products?.length) { say('значення', label, 'error', 'вкажіть, яким товарам: field і match або products'); continue; }
    if (item.match?.trim()) {
      const field = item.field ?? '';
      if (!RULE_FIELDS[field]) { say('значення', label, 'error', `field: ${Object.keys(RULE_FIELDS).join(', ')}`); continue; }
      const rule = { group: group.slug, field, value: item.match.trim().slice(0, 120), to };
      proposal.rules = [...proposal.rules.filter((one) => !(one.group === rule.group && one.field === field && same(tokens(one.value), tokens(rule.value)))), rule];
      say('значення', label, exact ? 'exists' : 'new', `${RULE_FIELDS[field]} «${rule.value}» → «${group.name}: ${to}»${fresh}`);
    }
    for (const product of item.products ?? []) {
      const onSite = site.products.find((name) => same(tokens(name), tokens(product))), inCatalog = catalogProducts.find((name) => same(tokens(name), tokens(product)));
      if (onSite) proposal.links = [...proposal.links.filter((link) => !(link.product === onSite && link.group === group.slug && link.value === to)), { product: onSite, group: group.slug, value: to }];
      else if (inCatalog) proposal.rules = [...proposal.rules.filter((one) => !(one.group === group.slug && one.field === 'product' && one.value === inCatalog)), { group: group.slug, field: 'product', value: inCatalog, to }];
      say('товари', product, onSite || inCatalog ? (exact ? 'exists' : 'new') : 'error', onSite || inCatalog ? `→ «${group.name}: ${to}»${fresh}` : 'немає такого товару ні на сайті, ні в каталозі');
    }
  }
  return verdicts;
}
