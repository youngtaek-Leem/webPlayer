export type SortOption = 'name' | 'fileSize' | 'creationDate' | 'custom';

export const SORT_OPTIONS: SortOption[] = ['name', 'fileSize', 'creationDate', 'custom'];

export const SORT_LABELS: Record<SortOption, string> = {
  name: '이름순',
  fileSize: '파일 크기순',
  creationDate: '생성 날짜순',
  custom: '사용자화',
};

export function isSortOption(value: unknown): value is SortOption {
  return typeof value === 'string' && (SORT_OPTIONS as string[]).includes(value);
}

interface Sortable {
  id: string;
  title: string;
  fileSizeBytes?: number;
  modifiedAt?: number;
}

export function compareByName(a: Sortable, b: Sortable): number {
  return a.title.localeCompare(b.title, 'ko', { numeric: true, sensitivity: 'base' }) || a.id.localeCompare(b.id);
}

export function sortByName<T extends Sortable>(items: T[]): T[] {
  return [...items].sort(compareByName);
}

/**
 * Applies the user's custom order: ids present in `order` come first in that
 * order; items not listed yet (newly scanned) are appended in name order.
 */
export function applyCustomOrder<T extends Sortable>(items: T[], order: string[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const result: T[] = [];
  const used = new Set<string>();
  for (const id of order) {
    const item = byId.get(id);
    if (item && !used.has(id)) {
      result.push(item);
      used.add(id);
    }
  }
  const rest = items.filter((item) => !used.has(item.id));
  result.push(...sortByName(rest));
  return result;
}

/**
 * Reconciled order for persistence: existing order is kept, entries for items
 * that disappeared are dropped, and new items are appended (name order).
 */
export function mergeCustomOrder(order: string[], items: Sortable[]): string[] {
  const ids = new Set(items.map((item) => item.id));
  const keptSet = new Set<string>();
  const kept: string[] = [];
  for (const id of order) {
    // Duplicate entries (possible only through corrupted storage) are dropped
    // so the persisted order stays idempotent.
    if (!ids.has(id) || keptSet.has(id)) continue;
    keptSet.add(id);
    kept.push(id);
  }
  const added = sortByName(items)
    .filter((item) => !keptSet.has(item.id))
    .map((item) => item.id);
  return [...kept, ...added];
}

export function sortItems<T extends Sortable>(items: T[], option: SortOption, customOrder: string[]): T[] {
  switch (option) {
    case 'name':
      return sortByName(items);
    case 'fileSize':
      return [...items].sort((a, b) => (b.fileSizeBytes ?? 0) - (a.fileSizeBytes ?? 0) || compareByName(a, b));
    case 'creationDate':
      return [...items].sort((a, b) => (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0) || compareByName(a, b));
    case 'custom':
      return applyCustomOrder(items, customOrder);
  }
}

/** Moves `id` to `toIndex` within the custom order, returning the new order array. */
export function moveInOrder(order: string[], id: string, toIndex: number): string[] {
  const from = order.indexOf(id);
  if (from < 0) return order;
  const next = [...order];
  next.splice(from, 1);
  const clamped = Math.max(0, Math.min(toIndex, next.length));
  next.splice(clamped, 0, id);
  return next;
}
