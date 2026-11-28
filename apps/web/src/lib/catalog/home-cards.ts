const COLUMNS = 4;
const MIN_SLIDES = 2;

/**
 * Builds the homepage carousel columns (same format as the static design):
 * up to 4 columns, each a vertical carousel with several cards.
 * - Few items: every column shows the whole list, starting from its own offset.
 * - Enough items: categories are interleaved, then dealt so each column scrolls through different cards.
 */
export function homeCardColumns<T>(items: T[], groupKey: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = groupKey(item);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  const ordered: T[] = [];
  const queues = [...groups.values()];
  for (let row = 0; ordered.length < items.length; row += 1) {
    for (const queue of queues) if (row < queue.length) ordered.push(queue[row]);
  }

  const count = Math.min(COLUMNS, ordered.length);
  if (ordered.length < COLUMNS * MIN_SLIDES) {
    return Array.from({ length: count }, (_, column) => ordered.map((_, offset) => ordered[(column + offset) % ordered.length]));
  }
  const columns: T[][] = Array.from({ length: count }, () => []);
  ordered.forEach((item, index) => columns[index % count].push(item));
  return columns;
}
