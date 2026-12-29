import type { CustomPlaylist, PlayerPreferences, VideoItem } from '../types/video';

const STORAGE_KEYS = {
  bookmarks: 'layarbebas:bookmarks:v2',
  history: 'layarbebas:history:v2',
  queue: 'layarbebas:queue:v2',
  playlists: 'layarbebas:playlists:v2',
  preferences: 'layarbebas:preferences:v2',
  searchHistory: 'ssup:search-history:v1',
} as const;

export const MAX_SEARCH_HISTORY = 10;

export const DEFAULT_PREFERENCES: PlayerPreferences = {
  autoplayNext: true,
  theaterMode: false,
  loopVideo: false,
  shuffleQueue: false,
  playbackRate: 1,
  playbackQuality: 'auto',
  subtitleLang: 'off',
  autoSkipSponsor: true,
  enabledSponsorCategories: {
    sponsor: true,
    intro: true,
    outro: true,
    interaction: true,
    selfpromo: false,
  },
  audioMode: false,
  volume: 100,
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function loadBookmarks(): VideoItem[] {
  const data = safeReadJson<VideoItem[]>(STORAGE_KEYS.bookmarks, []);
  return Array.isArray(data) ? data : [];
}

export function saveBookmarks(items: VideoItem[]): void {
  safeWriteJson(STORAGE_KEYS.bookmarks, items);
}

export function loadHistory(): VideoItem[] {
  const data = safeReadJson<VideoItem[]>(STORAGE_KEYS.history, []);
  return Array.isArray(data) ? data : [];
}

export function saveHistory(items: VideoItem[]): void {
  safeWriteJson(STORAGE_KEYS.history, items.slice(0, 60));
}

export function loadQueue(): VideoItem[] {
  const data = safeReadJson<VideoItem[]>(STORAGE_KEYS.queue, []);
  return Array.isArray(data) ? data : [];
}

export function saveQueue(items: VideoItem[]): void {
  safeWriteJson(STORAGE_KEYS.queue, items);
}

export function loadPlaylists(): CustomPlaylist[] {
  const data = safeReadJson<CustomPlaylist[]>(STORAGE_KEYS.playlists, []);
  return Array.isArray(data) ? data : [];
}

export function savePlaylists(items: CustomPlaylist[]): void {
  safeWriteJson(STORAGE_KEYS.playlists, items);
}

export function loadPreferences(): PlayerPreferences {
  const parsed = safeReadJson<Partial<PlayerPreferences>>(STORAGE_KEYS.preferences, {});
  const rawVolume = typeof parsed.volume === 'number' && Number.isFinite(parsed.volume) ? parsed.volume : 100;
  return {
    ...DEFAULT_PREFERENCES,
    ...parsed,
    volume: Math.min(100, Math.max(0, Math.round(rawVolume))),
    enabledSponsorCategories: {
      ...DEFAULT_PREFERENCES.enabledSponsorCategories,
      ...(parsed.enabledSponsorCategories ?? {}),
    },
  };
}

export function savePreferences(prefs: PlayerPreferences): void {
  safeWriteJson(STORAGE_KEYS.preferences, prefs);
}

export function loadSearchHistory(): string[] {
  const data = safeReadJson<unknown>(STORAGE_KEYS.searchHistory, []);
  if (!Array.isArray(data)) return [];
  return data
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .slice(0, MAX_SEARCH_HISTORY);
}

export function saveSearchHistory(items: string[]): void {
  safeWriteJson(STORAGE_KEYS.searchHistory, items.slice(0, MAX_SEARCH_HISTORY));
}
