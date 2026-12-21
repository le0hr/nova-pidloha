/** Catalog filter values of new goods: the same rules as apps/catalog-importer/scripts (rebuild_floor_filters.py, door_filter_rules.py). */
import { CATEGORIES } from './categories';
import type { NewRow } from './match';
import { same, tokens } from './text';

/** A person's answer: goods whose `field` is `value` get `to` in the filter `group` (its slug). */
export type Rule = { group: string; field: string; value: string; to: string };

type Words = [string, RegExp];
const COLOR: Words[] = [ // family by priority, on the outer side of the door
  ['Бетон / камінь', /бетон|оксид|кварцит|краст|кортен|онікс|мармур|мрамор|цемент/],
  ['Світле дерево', /вайт-рівер|білен|нордік|ясен|еш-вайт|молочн|модрин(?!.*сір)|bianco|дуб біл|перлинн|сканді|жасмін|ангора|меренго|дуб світл|світлий дуб|шале|сієрра|орегон|бостон|авіньйон|платина|попеляст|полярн|альба|ivory|айворі|латте|альпійськ|лайкленд|сноу|світле дерево|урбан лайт|меренга/],
  ['Сірий', /сір|грей|grey|тауп|срібл|сільвер|металев|парма|смокі|ral 70(37|47|36)/],
  ['Чорний / антрацит', /антрацит|чорн|графіт|ral 70(16|21|24)|ral 9005/],
  ['Темне дерево', /венге|горіх|тобакко|марсала|каштан|бордо|роял|кендал|бургун|шоколад|розвуд|ral 8019|портов|темн|какао|коньячн|ral 1450|трюфель|браун|мокко/],
  ['Натуральне дерево', /дуб|вільх|медов|золот|дорато|шато|монако|лоренцо|севілья|п'ємонт|мускат|денвер|небраска|акаці|мадагаскар|ламеціо|бронзов|мерсо|сансет|сепія|шервуд|ескада|пвх|б-\d|сандал|клен|вуд|карамель|сосна|кедр/],
  ['Білий', /біл|white|аляска|перламутр|емаліт|емалекс|діамант|silk|сніжн|монблан|ral 9003|ral 9016/],
  ['Кремовий / бежевий', /крем|беж|магнолі|котон|атлантік|шампань|капучино|пастельн|дюна/],
];
const GLASS: Words[] = [['Дзеркало', /дзеркал/], ['Склопакет', /склопакет/], ['Чорне скло', /^чорне$|чорне скло|lacobel|триплекс чорний|вузьке чорне/],
  ['Сатин', /сатин|скло з малюнком|скло бронза|під скло/], ['Молдинг / вставка', /молдинг|вставка/], ['Глухе', /^глух/]];
const EDGE: Words[] = [['Алюмінієва чорна', /чорн\S* алюмін|алюмін\S* чорн/], ['Алюмінієва сіра', /сір\S* алюмін|алюмін\S* сір/], ['Алюмінієва', /алюмін/], ['Чорна матова', /чорна/], ['Звичайна', /звичайна/]];
const COATING: Record<string, string> = { 'pp elbegy': 'PP', pp: 'PP', sincrolam: 'Sincrolam', pvc: 'PVC', пвх: 'PVC', 'super pet': 'Super PET', екошпон: 'Екошпон', 'еко-touch': 'Еко-touch',
  uniflex: 'Uniflex', 'мдф/мдф': 'МДФ', 'метал/мдф': 'Метал / МДФ', 'метал/метал': 'Метал', 'метал/дсп': 'Метал / ДСП', cortex: 'Cortex', фарба: 'Фарба', 'акрилова фарба': 'Фарба',
  nanoflex: 'NanoFlex', 'шпон ясена + фарба': 'Шпон', 'масив сосни': 'Масив', ґрунтоване: 'Під фарбування', 'ґрунт під фарбування': 'Під фарбування' };
const CONSTRUCTIONS = ['Збірні', 'Каркасно-щитові', 'Соснові', 'Приховані'];

const family = (rules: Words[], text = '') => { const value = text.toLowerCase(); return value ? rules.find(([, rule]) => rule.test(value))?.[0] : undefined; };
export const yes = (text = '') => !['', '-', '–', 'ні', 'no', 'none', 'без', 'без фаски'].includes(text.trim().toLowerCase());

/** Where a rule looks: the catalog column, or the model's name. */
const field = (row: NewRow, name: string) => (name === 'product' ? [row.productName, row.product] : [(row as Record<string, unknown>)[name] as string | undefined]);
export const ruleFits = (rule: Rule, row: NewRow) => field(row, rule.field).some((value) => !!value && same(tokens(value), tokens(rule.value)));

/** [group slug, value name] of one new row. The person's rules come first: they replace what the words alone suggest. */
export function filterValues(row: NewRow, categorySlug: string, rules: Rule[] = []): [string, string][] {
  const ruled = new Map<string, string[]>();
  for (const rule of rules) if (ruleFits(rule, row)) ruled.set(rule.group, [...new Set([...ruled.get(rule.group) ?? [], rule.to])]);
  return [...guess(row, categorySlug).filter(([group]) => !ruled.has(group)), ...[...ruled].flatMap(([group, names]) => names.map((name): [string, string] => [group, name]))];
}
function guess(row: NewRow, categorySlug: string): [string, string][] {
  const values: [string, string | undefined | false][] = [];
  const own = CATEGORIES[row.category ?? '']?.filter;
  if (own && CATEGORIES[row.category!].slug === categorySlug) values.push(own);
  if (categorySlug.startsWith('pidloha')) {
    const thickness = Number(row.thickness?.replace(',', '.').match(/[\d.]+/)?.[0]), grade = row.class?.match(/\d{2}/)?.[0];
    values.push(['vyrobnyk', row.brand], ['klas', grade && `${grade} клас`], ['tovshchyna', thickness > 0 && `${thickness} мм`], ['faska', yes(row.bevel) && 'З фаскою'],
      ['volohostiikist', (yes(row.water) || categorySlug.includes('vinilova') || /aqua|hydro|\bwr\b|zero/i.test(row.productName)) && 'Вологостійкий']);
  } else if (categorySlug.startsWith('dveri')) {
    values.push(['kolir', family(COLOR, row.color?.split(/[/+,]/)[0].replace(/\(.*?\)/g, ' '))], ['sklo', family(GLASS, row.glass)], ['pokryttia', COATING[row.type?.trim().toLowerCase() ?? '']], ['kromka', family(EDGE, row.edge)],
      ['konstruktsiia', CONSTRUCTIONS.find((name) => row.construction?.toLowerCase().startsWith(name.toLowerCase().slice(0, 6)))]);
  }
  return values.filter((item): item is [string, string] => !!item[1]);
}

const LETTERS = Object.fromEntries([...'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя'].map((letter, index) => [letter,
  ['a', 'b', 'v', 'h', 'g', 'd', 'e', 'ie', 'zh', 'z', 'y', 'i', 'i', 'i', 'k', 'l', 'm', 'n', 'o', 'p', 'r', 's', 't', 'u', 'f', 'kh', 'ts', 'ch', 'sh', 'shch', '', 'iu', 'ia'][index]]));
export const slugify = (name: string) => [...name.toLowerCase()].map((letter) => LETTERS[letter] ?? letter).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const filterSlug = (group: string, name: string) => `${group}-${slugify(name)}`;
