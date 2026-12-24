/*
 * Neighbor Postcard Favorites ("Bookmark / Save to Favorites").
 *
 * Persisted locally in an additive localStorage key so players can bookmark favorite
 * Iowa postcards from any view and filter by "Favorites" in the Neighbors' Postcards album.
 */
import { STORAGE_PREFIX } from './brand';

export const POSTCARD_FAVORITES_STORAGE_KEY = `${STORAGE_PREFIX}:postcard-favorites:v1`;

function readFavoriteIds(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(POSTCARD_FAVORITES_STORAGE_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

function writeFavoriteIds(ids: string[]): void {
  try {
    localStorage.setItem(POSTCARD_FAVORITES_STORAGE_KEY, JSON.stringify(Array.from(new Set(ids)).slice(-300)));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function favoritePostcardIds(): string[] {
  return readFavoriteIds();
}

export function favoritePostcardCount(): number {
  return readFavoriteIds().length;
}

export function isFavoritePostcard(id: string): boolean {
  if (!id) return false;
  return readFavoriteIds().includes(id);
}

/** Toggles bookmark state for a postcard id and returns the new favorited status + full list. */
export function toggleFavoritePostcard(id: string): { favorited: boolean; ids: string[] } {
  if (!id) return { favorited: false, ids: readFavoriteIds() };
  const current = readFavoriteIds();
  const exists = current.includes(id);
  const next = exists ? current.filter((item) => item !== id) : [id, ...current];
  writeFavoriteIds(next);
  return { favorited: !exists, ids: next };
}

/** Removes any saved favorite IDs that are no longer present in the active published gallery/archive. */
export function pruneStaleFavorites(validIds: ReadonlySet<string>): string[] {
  const current = readFavoriteIds();
  const next = current.filter((id) => validIds.has(id));
  if (next.length !== current.length) {
    writeFavoriteIds(next);
  }
  return next;
}
