import type { MediaItem } from '../types';
import { mergeCustomOrder, sortItems, type SortOption } from './sort';

export interface DisplayOptions {
  sortOption: SortOption;
  customOrder: string[];
  favoritesOnly: boolean;
  favorites: string[];
}

/**
 * The list the user actually sees: sorted, optionally filtered to favorites.
 * Playback queues are built from this list at the moment a row is tapped (R19).
 */
export function computeDisplayedItems(items: MediaItem[], options: DisplayOptions): MediaItem[] {
  const sorted = sortItems(items, options.sortOption, options.customOrder);
  if (!options.favoritesOnly) return sorted;
  const favorites = new Set(options.favorites);
  return sorted.filter((item) => favorites.has(item.id));
}

/** Custom order with all current items included (used after scans and edits). */
export function reconcileCustomOrder(customOrder: string[], items: MediaItem[]): string[] {
  return mergeCustomOrder(customOrder, items);
}

export { moveInOrder } from './sort';
