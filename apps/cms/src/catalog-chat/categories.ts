/** Where new goods go; floors: `type` is the first choice on the product page, `filter` a value of the category filter. */
export const CATEGORIES: Record<string, { slug: string; name: string; type?: string; prefix?: string; filter?: [string, string] }> = {
  laminate: { slug: 'pidloha-laminat', name: 'Ламінат', type: 'Ламінат' },
  'vinyl-spc': { slug: 'pidloha-vinilova-pidloha', name: 'Вінілова підлога', type: 'Замкова SPC', filter: ['typ-vinilu', 'Замкова SPC'] },
  'vinyl-lvt': { slug: 'pidloha-vinilova-pidloha', name: 'Вінілова підлога', type: 'Клейова LVT', filter: ['typ-vinilu', 'Клейова LVT'] },
  linoleum: { slug: 'pidloha-linoleum', name: 'Лінолеум', type: 'Лінолеум', prefix: 'Лінолеум' },
  carpet: { slug: 'pidloha-kovrolin', name: 'Ковролін', type: 'Ковролін', prefix: 'Ковролін' },
  interior: { slug: 'dveri-mizhkimnatni', name: 'Міжкімнатні двері' },
  'entrance-apartment': { slug: 'dveri-vhidni', name: 'Вхідні двері', filter: ['typ-dverei', 'Квартирні'] },
  'entrance-street': { slug: 'dveri-vhidni', name: 'Вхідні двері', filter: ['typ-dverei', 'Вуличні'] },
};
