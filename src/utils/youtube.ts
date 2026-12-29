import type { SortOption, SponsorCategory, SponsorSegment, VideoCategory, VideoItem } from '../types/video';

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/**
 * Validates whether a string is a valid 11-character YouTube video ID.
 */
export function isValidYouTubeId(id: string): boolean {
  return YOUTUBE_ID_REGEX.test(id.trim());
}

/**
 * Detects whether a URL points to a YouTube Short (/shorts/...).
 */
export function isShortUrl(rawInput: string): boolean {
  const trimmed = rawInput.trim();
  if (!trimmed) return false;

  const candidateUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidateUrl);
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YOUTUBE_HOSTS.has(host)) return false;
    const segments = parsed.pathname.split('/').filter(Boolean);
    return segments.length >= 1 && segments[0].toLowerCase() === 'shorts';
  } catch {
    return false;
  }
}

/**
 * Extracts a safe 11-character YouTube video ID from a URL or raw ID string.
 * STRICTLY REJECTS YouTube Shorts URLs, non-YouTube domains, and malformed inputs.
 */
export function extractYouTubeId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  if (isShortUrl(trimmed)) {
    return null;
  }

  const candidateUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidateUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    return YOUTUBE_ID_REGEX.test(seg) ? seg : null;
  }

  const vParam = parsed.searchParams.get('v');
  if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
    return vParam;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  const pathPrefixes = new Set(['embed', 'live', 'v', 'e']);
  if (segments.length >= 2 && pathPrefixes.has(segments[0].toLowerCase())) {
    const candidate = segments[1];
    return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
  }

  return null;
}

export interface PlaylistLinkInfo {
  platform: 'youtube' | 'spotify';
  id: string;
  entityType: 'playlist' | 'album';
  canonicalUrl: string;
}

const YOUTUBE_PLAYLIST_ID_REGEX = /^[A-Za-z0-9_-]{10,120}$/;
const SPOTIFY_ID_REGEX = /^[A-Za-z0-9]{15,30}$/;
const SPOTIFY_HOSTS = new Set(['open.spotify.com']);

/**
 * Detects a public YouTube playlist URL or Spotify playlist/album URL.
 * Rejects private system lists (WL/LL) and non-playlist domains.
 */
export function detectPlaylistUrl(rawInput: string): PlaylistLinkInfo | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const candidateUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidateUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();

  // YouTube playlist URL (playlist?list=... or watch?v=...&list=...)
  if (ALLOWED_YOUTUBE_HOSTS.has(host)) {
    const listParam = parsed.searchParams.get('list')?.trim() ?? '';
    if (
      listParam &&
      listParam !== 'WL' &&
      listParam !== 'LL' &&
      YOUTUBE_PLAYLIST_ID_REGEX.test(listParam)
    ) {
      // Treat standalone playlist URLs, or watch URLs carrying a non-radio playlist
      if (!listParam.startsWith('RD') || parsed.pathname.toLowerCase().includes('/playlist')) {
        return {
          platform: 'youtube',
          id: listParam,
          entityType: 'playlist',
          canonicalUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(listParam)}`,
        };
      }
    }
    return null;
  }

  // Spotify playlist or album URL (supports optional /intl-xx/ locale prefix)
  if (SPOTIFY_HOSTS.has(host)) {
    const segments = parsed.pathname.split('/').filter(Boolean);
    const cleaned =
      segments.length >= 3 && /^intl-[a-z]{2}(?:-[a-z]{2})?$/i.test(segments[0])
        ? segments.slice(1)
        : segments;
    if (cleaned.length >= 2) {
      const entity = cleaned[0].toLowerCase();
      const id = cleaned[1];
      if ((entity === 'playlist' || entity === 'album') && SPOTIFY_ID_REGEX.test(id)) {
        return {
          platform: 'spotify',
          id,
          entityType: entity,
          canonicalUrl: `https://open.spotify.com/${entity}/${id}`,
        };
      }
    }
  }

  return null;
}

export interface ParsedBatchItem {
  raw: string;
  videoId: string;
  startSeconds: number;
}

export interface BatchParseResult {
  valid: ParsedBatchItem[];
  playlists: PlaylistLinkInfo[];
  shortsBlocked: string[];
  invalid: string[];
  duplicatesSkipped: number;
}

/**
 * Parses a multi-line or comma/space separated list of YouTube URLs, IDs, and
 * YouTube/Spotify playlist URLs while strictly blocking Shorts URLs.
 */
export function parseBatchYouTubeLinks(rawText: string): BatchParseResult {
  const tokens = rawText
    .split(/[\r\n,;]+|\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const valid: ParsedBatchItem[] = [];
  const playlists: PlaylistLinkInfo[] = [];
  const shortsBlocked: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  const seenPlaylists = new Set<string>();
  let duplicatesSkipped = 0;

  for (const token of tokens) {
    if (isShortUrl(token)) {
      shortsBlocked.push(token);
      continue;
    }

    const playlistInfo = detectPlaylistUrl(token);
    if (playlistInfo) {
      const pKey = `${playlistInfo.platform}:${playlistInfo.entityType}:${playlistInfo.id}`;
      if (!seenPlaylists.has(pKey)) {
        seenPlaylists.add(pKey);
        playlists.push(playlistInfo);
      }
      // If it's a watch?v=...&list=... URL, let the playlist handle the full list
      // without double-flagging it as invalid.
      continue;
    }

    const id = extractYouTubeId(token);
    if (!id) {
      invalid.push(token);
      continue;
    }

    if (seen.has(id)) {
      duplicatesSkipped += 1;
      continue;
    }

    seen.add(id);
    valid.push({
      raw: token,
      videoId: id,
      startSeconds: parseStartSeconds(token),
    });
  }

  return { valid, playlists, shortsBlocked, invalid, duplicatesSkipped };
}

/**
 * Parses YouTube start timestamp values like "90", "90s", "1m30s", or "1h2m3s".
 */
export function parseStartSeconds(rawInput: string): number {
  const trimmed = rawInput.trim();
  if (!trimmed) return 0;

  let rawTime = '';
  try {
    const urlStr = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(urlStr);
    rawTime = parsed.searchParams.get('t') || parsed.searchParams.get('start') || '';
  } catch {
    rawTime = trimmed;
  }

  if (!rawTime) return 0;

  if (/^\d+$/.test(rawTime)) {
    return Math.max(0, parseInt(rawTime, 10));
  }

  const match = rawTime.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (!match) return 0;

  const hours = parseInt(match[1] ?? '0', 10);
  const minutes = parseInt(match[2] ?? '0', 10);
  const seconds = parseInt(match[3] ?? '0', 10);

  return Math.max(0, hours * 3600 + minutes * 60 + seconds);
}

/**
 * Parses ISO-8601 YouTube API duration strings like "PT4M13S" or "PT1H2M10S" into seconds.
 */
export function parseIsoDurationSeconds(isoDuration: string): number {
  if (!isoDuration || typeof isoDuration !== 'string') return 0;
  const match = isoDuration.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const hours = parseInt(match[1] ?? '0', 10);
  const minutes = parseInt(match[2] ?? '0', 10);
  const seconds = parseInt(match[3] ?? '0', 10);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Determines whether a video should be strictly excluded as a Short.
 * Shorts are <= 60 seconds (non-live) or explicitly labeled #shorts / #short.
 */
export function isShortVideo(video: {
  title: string;
  duration?: string;
  durationSeconds?: number;
  url?: string;
}): boolean {
  if (video.url && isShortUrl(video.url)) return true;

  if (/#shorts?\b/i.test(video.title)) return true;

  if (video.duration && video.duration.toUpperCase() === 'LIVE') return false;

  if (typeof video.durationSeconds === 'number' && video.durationSeconds > 0 && video.durationSeconds <= 65) {
    return true;
  }

  if (video.duration && /^\d+:\d{2}$/.test(video.duration.trim())) {
    const [m, s] = video.duration.trim().split(':').map(Number);
    const total = m * 60 + s;
    if (total > 0 && total <= 65) return true;
  }

  return false;
}

export interface EmbedOptions {
  autoplay?: boolean;
  loop?: boolean;
  startSeconds?: number;
  enableJsApi?: boolean;
  origin?: string;
  subtitleLang?: string;
  quality?: string;
}

/**
 * Builds a privacy-enhanced youtube-nocookie.com embed URL designed to minimize
 * tracking, related video clutter, and inline annotations, with optional
 * subtitle/caption and preferred quality settings.
 */
export function buildNoCookieEmbedUrl(videoId: string, options: EmbedOptions = {}): string {
  if (!isValidYouTubeId(videoId)) {
    throw new Error('Invalid YouTube video ID.');
  }

  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    iv_load_policy: '3',
    playsinline: '1',
    color: 'white',
    autoplay: options.autoplay === false ? '0' : '1',
    enablejsapi: options.enableJsApi === false ? '0' : '1',
  });

  if (options.startSeconds && options.startSeconds > 0) {
    params.set('start', String(Math.floor(options.startSeconds)));
  }

  if (options.loop) {
    params.set('loop', '1');
    params.set('playlist', videoId);
  }

  if (options.subtitleLang) {
    if (options.subtitleLang === 'off') {
      params.set('cc_load_policy', '0');
    } else {
      params.set('cc_load_policy', '1');
      if (options.subtitleLang !== 'auto') {
        params.set('cc_lang_pref', options.subtitleLang);
        params.set('hl', options.subtitleLang);
      }
    }
  }

  if (options.quality && options.quality !== 'auto') {
    params.set('vq', options.quality);
  }

  if (options.origin && /^https?:\/\//i.test(options.origin)) {
    params.set('origin', options.origin);
  }

  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

/**
 * Formats seconds into mm:ss or hh:mm:ss with zero-padded fields.
 */
export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${mins}:${pad(secs)}`;
}

/**
 * Finds the active SponsorBlock segment covering the current playback timestamp.
 */
export function findActiveSponsorSegment(
  currentTime: number,
  segments: SponsorSegment[],
  enabledCategories: Record<SponsorCategory, boolean>
): SponsorSegment | null {
  if (!Number.isFinite(currentTime) || currentTime < 0) return null;

  for (const seg of segments) {
    if (!enabledCategories[seg.category]) continue;
    const [start, end] = seg.segment;
    if (end > start && currentTime >= start && currentTime < end - 0.5) {
      return seg;
    }
  }
  return null;
}

/**
 * Filters a list of videos by selected category, optional text query,
 * and strictly removes any Shorts.
 */
export function filterVideos(
  videos: VideoItem[],
  category: VideoCategory,
  query: string
): VideoItem[] {
  const normalizedQuery = query.trim().toLowerCase();

  return videos.filter((video) => {
    if (isShortVideo(video)) return false;

    const matchesCategory = category === 'All' || video.category === category;
    if (!matchesCategory) return false;

    if (!normalizedQuery) return true;

    const haystack = `${video.title} ${video.channel} ${video.category} ${video.description ?? ''}`.toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}

/**
 * Safely normalizes thumbnail URLs to block unexpected URI schemes.
 */
export function getSafeThumbnailUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('/src/assets/') || url.startsWith('/assets/')) {
    return url;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Moves an item in an array from one index to another without mutating the source array.
 */
export function reorderArray<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return [...list];
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

export interface LyricLine {
  start: number;
  duration: number;
  text: string;
}

/**
 * Parses standard time-synced LRC lyric text into sorted timestamped lines.
 */
export function parseLrcLyrics(lrc: string): LyricLine[] {
  if (!lrc || typeof lrc !== 'string') return [];
  const rawLines = lrc.split(/\r?\n/);
  const entries: Array<{ start: number; text: string }> = [];
  for (const rawLine of rawLines) {
    const match = rawLine.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
    if (!match) continue;
    const mins = Number(match[1]);
    const secs = Number(match[2]);
    const fracRaw = match[3] ?? '0';
    const frac = Number(fracRaw) / Math.pow(10, fracRaw.length);
    const text = match[4].trim();
    if (!text) continue;
    entries.push({ start: mins * 60 + secs + frac, text });
  }
  entries.sort((a, b) => a.start - b.start);
  return entries.map((entry, idx) => ({
    start: entry.start,
    duration: idx + 1 < entries.length ? Math.max(0.5, entries[idx + 1].start - entry.start) : 4,
    text: entry.text,
  }));
}

/**
 * Returns the index of the active lyric/subtitle line for a given playback time.
 */
export function findActiveLyricIndex(lines: LyricLine[], currentTime: number): number {
  if (!Array.isArray(lines) || lines.length === 0 || !Number.isFinite(currentTime)) return -1;
  let activeIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.start < 0) continue;
    if (currentTime >= line.start) {
      activeIdx = i;
    } else {
      break;
    }
  }
  return activeIdx;
}

/**
 * Parses human-readable view strings like "4.2M views", "695K", or "12,340 views" into a number.
 */
export function parseViewCount(rawViews?: string): number {
  if (!rawViews) return 0;
  const cleaned = rawViews.replace(/,/g, '').trim();
  const match = cleaned.match(/([\d.]+)\s*([KMB])?/i);
  if (!match) return 0;
  const base = Number(match[1]);
  if (!Number.isFinite(base)) return 0;
  const suffix = (match[2] ?? '').toUpperCase();
  if (suffix === 'B') return base * 1_000_000_000;
  if (suffix === 'M') return base * 1_000_000;
  if (suffix === 'K') return base * 1_000;
  return base;
}

/**
 * Extracts duration seconds from either numeric metadata or formatted mm:ss / hh:mm:ss string.
 */
export function getVideoDurationSeconds(video: Pick<VideoItem, 'duration' | 'durationSeconds'>): number {
  if (typeof video.durationSeconds === 'number' && video.durationSeconds > 0) {
    return video.durationSeconds;
  }
  const raw = (video.duration ?? '').trim();
  if (!raw || raw.toUpperCase() === 'LIVE' || raw.toUpperCase() === 'HD') return 0;
  const parts = raw.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

/**
 * Immutably sorts videos by views, duration, or title.
 */
export function sortVideos(videos: VideoItem[], sortBy: SortOption): VideoItem[] {
  const copy = [...videos];
  switch (sortBy) {
    case 'views':
      return copy.sort((a, b) => parseViewCount(b.views) - parseViewCount(a.views));
    case 'longest':
      return copy.sort((a, b) => getVideoDurationSeconds(b) - getVideoDurationSeconds(a));
    case 'shortest':
      return copy.sort((a, b) => {
        const da = getVideoDurationSeconds(a) || Number.MAX_SAFE_INTEGER;
        const db = getVideoDurationSeconds(b) || Number.MAX_SAFE_INTEGER;
        return da - db;
      });
    case 'title':
      return copy.sort((a, b) => a.title.localeCompare(b.title));
    case 'default':
    default:
      return copy;
  }
}

/**
 * Scores a video/track for how strongly it resembles a pure music/audio Art Track
 * (such as YouTube Music "- Topic" uploads or "Provided to YouTube by" tracks).
 * Never hard-blocks non-Topic live, cover, or indie songs.
 */
export function computeMusicScore(item: {
  title?: string;
  channel?: string;
  description?: string;
  category?: string;
  mediaFormat?: string;
  categoryId?: string;
}): { score: number; isTopicTrack: boolean } {
  const title = (item.title ?? '').trim();
  const channel = (item.channel ?? '').trim();
  const description = (item.description ?? '').trim();

  let score = 0;
  let isTopicTrack = false;

  if (/\s-\s*Topic$/i.test(channel)) {
    score += 60;
    isTopicTrack = true;
  }

  if (/auto-generated by youtube|provided to youtube by/i.test(description)) {
    score += 50;
    isTopicTrack = true;
  }

  if (item.category === 'Music' || item.mediaFormat === 'music' || item.categoryId === '10') {
    score += 25;
  }

  if (/\b(official\s*audio|lyric\s*video|lyrics|full\s*album|album\s*audio|audio\s*only|single)\b/i.test(title)) {
    score += 18;
  } else if (/\b(audio|music|song|track|ost|soundtrack)\b/i.test(title)) {
    score += 8;
  }

  if (/\b(vevo|records|recordings|music|audio|label|sounds?)\b/i.test(channel)) {
    score += 10;
  }

  if (/\b(lofi|lo-fi|beats|piano|jazz|synth|acoustic|cover|live\s+session|tiny\s+desk|album|mix|symphony|radio)\b/i.test(title)) {
    score += 8;
  }

  if (
    !isTopicTrack &&
    /\b(podcast|episode|ep\.\s*\d+|interview|review|tutorial|unboxing|vlog|reaction|commentary|news)\b/i.test(
      title
    )
  ) {
    score -= 15;
  }

  return { score: Math.max(0, score), isTopicTrack };
}

/**
 * Soft-sorts items so "- Topic" / Art Track / high-music-score entries appear first,
 * while retaining live, cover, and indie tracks as fallback results.
 */
export function prioritizeMusicTracks(videos: VideoItem[]): VideoItem[] {
  return videos
    .map((video, index) => {
      const computed =
        typeof video.musicScore === 'number' && typeof video.isTopicTrack === 'boolean'
          ? { score: video.musicScore, isTopicTrack: video.isTopicTrack }
          : computeMusicScore(video);
      const effectiveScore =
        computed.score + (video.category === 'Music' ? 10 : 0) + (computed.isTopicTrack ? 25 : 0);
      return {
        video: {
          ...video,
          musicScore: computed.score,
          isTopicTrack: computed.isTopicTrack,
        },
        index,
        effectiveScore,
      };
    })
    .sort((a, b) => {
      if (b.effectiveScore !== a.effectiveScore) return b.effectiveScore - a.effectiveScore;
      return a.index - b.index;
    })
    .map((entry) => entry.video);
}


