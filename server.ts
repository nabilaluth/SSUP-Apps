import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const searchCache = new Map<string, CacheEntry<unknown>>();
const sponsorCache = new Map<string, CacheEntry<unknown>>();
const oembedCache = new Map<string, CacheEntry<unknown>>();
const playlistCache = new Map<string, CacheEntry<unknown>>();
const feedCache = new Map<string, CacheEntry<unknown>>();
const FEED_CACHE_TTL_MS = 10 * 60 * 1000;

function getCached<T>(map: Map<string, CacheEntry<unknown>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(map: Map<string, CacheEntry<unknown>>, key: string, value: T): void {
  if (map.size > 200) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  map.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 6000): Promise<globalThis.Response> {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') {
    throw new Error('Blocked non-HTTPS request');
  }
  const allowedHosts = new Set([
    'www.youtube.com',
    'sponsor.ajay.app',
    'open.spotify.com',
    'lrclib.net',
    'api.lyrics.ovh',
  ]);
  if (!allowedHosts.has(parsed.hostname)) {
    throw new Error('Blocked disallowed host');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(parsed.toString(), {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function extractText(obj: unknown): string {
  if (!obj || typeof obj !== 'object') return '';
  const record = obj as Record<string, unknown>;
  if (typeof record.simpleText === 'string') return record.simpleText;
  if (Array.isArray(record.runs)) {
    return record.runs
      .map((r) => (r && typeof r === 'object' && typeof (r as Record<string, unknown>).text === 'string' ? (r as Record<string, unknown>).text : ''))
      .join('');
  }
  return '';
}

function parseDurationStringSeconds(duration: string): number {
  if (!duration || duration.toUpperCase() === 'LIVE') return 9999;
  const parts = duration.trim().split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

interface ParsedSearchVideo {
  id: string;
  title: string;
  channel: string;
  duration: string;
  durationSeconds?: number;
  views: string;
  published: string;
  category: 'Technology' | 'Music' | 'Podcasts' | 'Documentaries';
  mediaFormat: 'video' | 'music' | 'podcast';
  thumbnail: string;
  description: string;
}

function parseYouTubeSearchHtml(html: string): ParsedSearchVideo[] {
  const marker = 'var ytInitialData = ';
  const startIdx = html.indexOf(marker);
  if (startIdx === -1) return [];

  const jsonStart = startIdx + marker.length;
  const endIdx = html.indexOf(';</script>', jsonStart);
  if (endIdx === -1) return [];

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(html.slice(jsonStart, endIdx)) as Record<string, unknown>;
  } catch {
    return [];
  }

  const contents = (data as {
    contents?: {
      twoColumnSearchResultsRenderer?: {
        primaryContents?: {
          sectionListRenderer?: {
            contents?: Array<{
              itemSectionRenderer?: {
                contents?: Array<{ videoRenderer?: Record<string, unknown> }>;
              };
            }>;
          };
        };
      };
    };
  })?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents;

  if (!Array.isArray(contents)) return [];

  const results: ParsedSearchVideo[] = [];
  const seen = new Set<string>();

  for (const section of contents) {
    const items = section?.itemSectionRenderer?.contents;
    if (!Array.isArray(items)) continue;

    for (const item of items) {
      const vr = item?.videoRenderer;
      if (!vr || typeof vr.videoId !== 'string') continue;
      if (!YOUTUBE_ID_REGEX.test(vr.videoId) || seen.has(vr.videoId)) continue;

      const title = extractText(vr.title);
      if (!title) continue;

      // STRICT NO SHORTS: check URL, overlay badge, title tag, and duration <= 65s
      const navUrl =
        ((vr.navigationEndpoint as { commandMetadata?: { webCommandMetadata?: { url?: string } } })
          ?.commandMetadata?.webCommandMetadata?.url) ?? '';
      if (navUrl.toLowerCase().includes('/shorts/')) continue;
      if (/#shorts?\b/i.test(title)) continue;

      const duration = extractText(vr.lengthText) || 'LIVE';
      const durationSeconds = parseDurationStringSeconds(duration);
      if (duration.toUpperCase() !== 'LIVE' && durationSeconds > 0 && durationSeconds <= 65) {
        continue;
      }

      const overlays = Array.isArray(vr.thumbnailOverlays) ? vr.thumbnailOverlays : [];
      const hasShortBadge = overlays.some((ov) => {
        const style = (ov as { thumbnailOverlayTimeStatusRenderer?: { style?: string } })
          ?.thumbnailOverlayTimeStatusRenderer?.style;
        return typeof style === 'string' && style.toUpperCase() === 'SHORTS';
      });
      if (hasShortBadge) continue;

      seen.add(vr.videoId);

      const channel = extractText(vr.ownerText) || extractText(vr.longBylineText) || 'YouTube Channel';
      const views = extractText(vr.shortViewCountText) || extractText(vr.viewCountText) || '';
      const published = extractText(vr.publishedTimeText) || 'YouTube';
      const snippetArr = Array.isArray(vr.detailedMetadataSnippets) ? vr.detailedMetadataSnippets : [];
      const firstSnippet = snippetArr[0] as { snippetText?: unknown } | undefined;
      const description = firstSnippet ? extractText(firstSnippet.snippetText) : '';

      const isMusic = /music|lofi|album|official audio|radio|mix|symphony|piano|beats/i.test(title);
      const isPodcast = /podcast|episode|ep\.\s*\d+|interview|conversation|lecture/i.test(title);
      const category = isPodcast ? 'Podcasts' : isMusic ? 'Music' : 'Technology';
      const mediaFormat = isPodcast ? 'podcast' : isMusic ? 'music' : 'video';

      results.push({
        id: vr.videoId,
        title: title.slice(0, 180),
        channel: channel.slice(0, 100),
        duration: duration.slice(0, 20),
        durationSeconds: duration.toUpperCase() === 'LIVE' ? undefined : durationSeconds,
        views: views.slice(0, 40),
        published: published.slice(0, 40),
        category,
        mediaFormat,
        thumbnail: `https://i.ytimg.com/vi/${vr.videoId}/mqdefault.jpg`,
        description: description.slice(0, 240),
      });

      if (results.length >= 25) return results;
    }
  }

  return results;
}

const ALLOWED_SPONSOR_CATEGORIES = new Set([
  'sponsor',
  'intro',
  'outro',
  'interaction',
  'selfpromo',
]);

export const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

  app.get('/api/search', async (req: Request, res: Response) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQuery) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }

    const query = rawQuery.slice(0, 120);
    const cacheKey = query.toLowerCase();
    const cached = getCached<{ videos: ParsedSearchVideo[]; source: string }>(searchCache, cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const searchUrl = new URL('https://www.youtube.com/results');
      searchUrl.searchParams.set('search_query', query);
      searchUrl.searchParams.set('hl', 'en');

      const upstream = await fetchWithTimeout(searchUrl.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      if (!upstream.ok) {
        res.json({ videos: [], source: 'unavailable', message: 'Live search is temporarily unavailable.' });
        return;
      }

      const html = await upstream.text();
      const videos = parseYouTubeSearchHtml(html);
      const payload = { videos, source: 'youtube' };
      if (videos.length > 0) {
        setCached(searchCache, cacheKey, payload);
      }
      res.json(payload);
    } catch {
      res.json({
        videos: [],
        source: 'unavailable',
        message: 'Could not reach YouTube search right now. Paste links directly or browse curated titles.',
      });
    }
  });

  const FEED_QUERIES: Record<
    string,
    Array<{ query: string; category: ParsedSearchVideo['category'] | 'Science' | 'Design' | 'Culinary' }>
  > = {
    All: [
      { query: '4k documentary full episode', category: 'Documentaries' },
      { query: 'lofi jazz piano focus music mix', category: 'Music' },
      { query: 'deep dive podcast interview full episode', category: 'Podcasts' },
      { query: 'science space technology explained', category: 'Science' },
      { query: 'industrial design architecture coffee craft', category: 'Design' },
    ],
    Music: [
      { query: 'lofi chill beats study mix live', category: 'Music' },
      { query: 'acoustic piano jazz full album mix', category: 'Music' },
      { query: 'indie synthwave concert session full', category: 'Music' },
    ],
    Podcasts: [
      { query: 'technology science podcast full episode', category: 'Podcasts' },
      { query: 'creative founder interview podcast', category: 'Podcasts' },
      { query: 'philosophy psychology conversation podcast', category: 'Podcasts' },
    ],
    Documentaries: [
      { query: 'nature ocean wildlife documentary 4k full', category: 'Documentaries' },
      { query: 'history engineering documentary full episode', category: 'Documentaries' },
      { query: 'travel cinema 4k walking tour japan europe', category: 'Documentaries' },
    ],
    Technology: [
      { query: 'software engineering computer science explained', category: 'Technology' },
      { query: 'hardware chip design documentary', category: 'Technology' },
      { query: 'modern web architecture deep dive', category: 'Technology' },
    ],
    Science: [
      { query: 'astronomy astrophysics james webb explained', category: 'Science' },
      { query: 'physics biology science essay full', category: 'Science' },
      { query: 'earth climate geology documentary', category: 'Science' },
    ],
    Design: [
      { query: 'minimalist architecture interior design tour', category: 'Design' },
      { query: 'industrial product design process', category: 'Design' },
      { query: 'animation film breakdown blender studio', category: 'Design' },
    ],
    Culinary: [
      { query: 'specialty coffee brewing pour over guide', category: 'Culinary' },
      { query: 'authentic japanese cooking recipe technique', category: 'Culinary' },
      { query: 'bakery sourdough pastry documentary', category: 'Culinary' },
    ],
  };

  app.get('/api/feed', async (req: Request, res: Response) => {
    const rawCat = typeof req.query.category === 'string' ? req.query.category.trim() : 'All';
    const categoryKey = Object.prototype.hasOwnProperty.call(FEED_QUERIES, rawCat) ? rawCat : 'All';
    const limitParam = Number(req.query.limit);
    const limit = Number.isFinite(limitParam) ? Math.min(50, Math.max(12, Math.floor(limitParam))) : 42;

    const cacheKey = `${categoryKey}`;
    const cached = getCached<{ videos: ParsedSearchVideo[]; source: string }>(feedCache, cacheKey);
    if (cached) {
      res.json({ videos: cached.videos.slice(0, limit), source: cached.source });
      return;
    }

    try {
      const queries = FEED_QUERIES[categoryKey];
      const buckets = await Promise.all(
        queries.map(async ({ query, category }) => {
          try {
            const url = new URL('https://www.youtube.com/results');
            url.searchParams.set('search_query', query);
            url.searchParams.set('hl', 'en');
            const upstream = await fetchWithTimeout(
              url.toString(),
              {
                headers: {
                  'User-Agent':
                    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                  'Accept-Language': 'en-US,en;q=0.9',
                },
              },
              7000
            );
            if (!upstream.ok) return [];
            const html = await upstream.text();
            return parseYouTubeSearchHtml(html).map((v) => ({
              ...v,
              category: category as ParsedSearchVideo['category'],
              mediaFormat:
                category === 'Music'
                  ? ('music' as const)
                  : category === 'Podcasts'
                  ? ('podcast' as const)
                  : v.mediaFormat,
            }));
          } catch {
            return [];
          }
        })
      );

      // Round-robin interleave buckets so Home feels diverse like YouTube
      const combined: ParsedSearchVideo[] = [];
      const seen = new Set<string>();
      const maxLen = Math.max(0, ...buckets.map((b) => b.length));
      for (let i = 0; i < maxLen && combined.length < 50; i += 1) {
        for (const bucket of buckets) {
          const item = bucket[i];
          if (!item || seen.has(item.id)) continue;
          seen.add(item.id);
          combined.push(item);
          if (combined.length >= 50) break;
        }
      }

      const payload = { videos: combined, source: 'youtube-feed' };
      if (combined.length > 0) {
        feedCache.set(cacheKey, {
          expiresAt: Date.now() + FEED_CACHE_TTL_MS,
          value: payload,
        });
      }
      res.json({ videos: combined.slice(0, limit), source: payload.source });
    } catch {
      res.json({ videos: [], source: 'unavailable' });
    }
  });

  app.get('/api/oembed', async (req: Request, res: Response) => {
    const videoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
    if (!YOUTUBE_ID_REGEX.test(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID.' });
      return;
    }

    const cached = getCached<{ videoId: string; title: string; channel: string; thumbnail: string }>(oembedCache, videoId);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const oembedUrl = new URL('https://www.youtube.com/oembed');
      oembedUrl.searchParams.set('url', `https://www.youtube.com/watch?v=${videoId}`);
      oembedUrl.searchParams.set('format', 'json');

      const upstream = await fetchWithTimeout(oembedUrl.toString(), {}, 5000);
      if (!upstream.ok) {
        res.json({
          videoId,
          title: `YouTube Video (${videoId})`,
          channel: 'YouTube',
          thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
          fallback: true,
        });
        return;
      }

      const raw = (await upstream.json()) as Record<string, unknown>;
      const result = {
        videoId,
        title: typeof raw.title === 'string' ? raw.title.slice(0, 180) : `YouTube Video (${videoId})`,
        channel: typeof raw.author_name === 'string' ? raw.author_name.slice(0, 100) : 'YouTube',
        thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      };
      setCached(oembedCache, videoId, result);
      res.json(result);
    } catch {
      res.json({
        videoId,
        title: `YouTube Video (${videoId})`,
        channel: 'YouTube',
        thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        fallback: true,
      });
    }
  });

  app.get('/api/sponsorblock/:videoId', async (req: Request, res: Response) => {
    const videoId = typeof req.params.videoId === 'string' ? req.params.videoId.trim() : '';
    if (!YOUTUBE_ID_REGEX.test(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID.' });
      return;
    }

    const cached = getCached<{ segments: unknown[] }>(sponsorCache, videoId);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const sbUrl = new URL('https://sponsor.ajay.app/api/skipSegments');
      sbUrl.searchParams.set('videoID', videoId);
      sbUrl.searchParams.set(
        'categories',
        JSON.stringify(['sponsor', 'intro', 'outro', 'interaction', 'selfpromo'])
      );

      const upstream = await fetchWithTimeout(sbUrl.toString(), {}, 4500);
      if (upstream.status === 404 || !upstream.ok) {
        const empty = { segments: [] };
        setCached(sponsorCache, videoId, empty);
        res.json(empty);
        return;
      }

      const raw = await upstream.json();
      const segments = Array.isArray(raw)
        ? raw
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
            .filter(
              (item) =>
                typeof item.category === 'string' &&
                ALLOWED_SPONSOR_CATEGORIES.has(item.category) &&
                Array.isArray(item.segment) &&
                item.segment.length === 2 &&
                typeof item.segment[0] === 'number' &&
                typeof item.segment[1] === 'number' &&
                item.segment[1] > item.segment[0]
            )
            .map((item) => ({
              uuid: typeof item.UUID === 'string' ? item.UUID : String(Math.random()),
              category: item.category as string,
              segment: [Number((item.segment as number[])[0]), Number((item.segment as number[])[1])],
              videoDuration: typeof item.videoDuration === 'number' ? item.videoDuration : 0,
            }))
        : [];

      const payload = { segments };
      setCached(sponsorCache, videoId, payload);
      res.json(payload);
    } catch {
      res.json({ segments: [] });
    }
  });

  const transcriptCache = new Map<string, CacheEntry<unknown>>();

  function decodeHtmlEntities(input: string): string {
    return input
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&#(\d+);/g, (_m, num) => String.fromCharCode(Number(num)))
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseTimedTextJson3(raw: string): Array<{ start: number; duration: number; text: string }> {
    try {
      const parsed = JSON.parse(raw) as {
        events?: Array<{ tStartMs?: number; dDurationMs?: number; segs?: Array<{ utf8?: string }> }>;
      };
      if (!Array.isArray(parsed?.events)) return [];
      const lines: Array<{ start: number; duration: number; text: string }> = [];
      for (const ev of parsed.events) {
        if (!Array.isArray(ev.segs)) continue;
        const text = decodeHtmlEntities(ev.segs.map((s) => s.utf8 ?? '').join(''));
        if (!text) continue;
        lines.push({
          start: Math.max(0, (ev.tStartMs ?? 0) / 1000),
          duration: Math.max(0, (ev.dDurationMs ?? 0) / 1000),
          text,
        });
      }
      return lines;
    } catch {
      return [];
    }
  }

  app.get('/api/transcript/:videoId', async (req: Request, res: Response) => {
    const videoId = typeof req.params.videoId === 'string' ? req.params.videoId.trim() : '';
    const langParam =
      typeof req.query.lang === 'string' && /^[a-z]{2}(-[A-Z]{2})?$/.test(req.query.lang.trim())
        ? req.query.lang.trim()
        : 'en';

    if (!YOUTUBE_ID_REGEX.test(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID.' });
      return;
    }

    const cacheKey = `${videoId}:${langParam}`;
    const cached = getCached<{
      lines: Array<{ start: number; duration: number; text: string }>;
      availableLanguages: Array<{ code: string; name: string }>;
      lang: string;
      unavailableReason?: string;
    }>(transcriptCache, cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      let availableLanguages: Array<{ code: string; name: string }> = [];
      let trackBaseUrl = '';

      // 1. Attempt watch page captionTracks discovery
      const watchUrl = new URL('https://www.youtube.com/watch');
      watchUrl.searchParams.set('v', videoId);
      watchUrl.searchParams.set('hl', langParam);
      const watchRes = await fetchWithTimeout(
        watchUrl.toString(),
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept-Language': `${langParam},en;q=0.8`,
          },
        },
        5500
      );

      if (watchRes.ok) {
        const html = await watchRes.text();
        const match = html.match(/"captionTracks":(\[[\s\S]*?\])/);
        if (match) {
          try {
            const tracks = JSON.parse(match[1]) as Array<{
              baseUrl?: string;
              languageCode?: string;
              name?: { simpleText?: string };
            }>;
            availableLanguages = tracks
              .filter((t) => typeof t.languageCode === 'string')
              .map((t) => ({
                code: t.languageCode as string,
                name: t.name?.simpleText || (t.languageCode as string).toUpperCase(),
              }));
            const chosen =
              tracks.find((t) => t.languageCode === langParam) ??
              tracks.find((t) => t.languageCode?.startsWith(langParam)) ??
              tracks[0];
            if (chosen?.baseUrl) {
              const parsedTrack = new URL(chosen.baseUrl);
              if (parsedTrack.protocol === 'https:' && parsedTrack.hostname === 'www.youtube.com') {
                parsedTrack.searchParams.set('fmt', 'json3');
                trackBaseUrl = parsedTrack.toString();
              }
            }
          } catch {
            // Ignore captionTracks JSON error and fall through to timedtext
          }
        }
      }

      // 2. Fallback to public timedtext endpoint on www.youtube.com
      if (!trackBaseUrl) {
        const ttUrl = new URL('https://www.youtube.com/api/timedtext');
        ttUrl.searchParams.set('v', videoId);
        ttUrl.searchParams.set('lang', langParam);
        ttUrl.searchParams.set('fmt', 'json3');
        trackBaseUrl = ttUrl.toString();
      }

      const ttRes = await fetchWithTimeout(trackBaseUrl, {}, 5000);
      const ttText = ttRes.ok ? await ttRes.text() : '';
      const lines = ttText ? parseTimedTextJson3(ttText) : [];

      const payload = {
        lines,
        availableLanguages,
        lang: langParam,
        unavailableReason:
          lines.length === 0
            ? 'No public captions are available for this video in the selected language.'
            : undefined,
      };
      if (lines.length > 0) {
        setCached(transcriptCache, cacheKey, payload);
      }
      res.json(payload);
    } catch {
      res.json({
        lines: [],
        availableLanguages: [],
        lang: langParam,
        unavailableReason: 'Could not load captions right now. Turn on CC directly in the video player.',
      });
    }
  });

  const lyricsCache = new Map<string, CacheEntry<unknown>>();

  function cleanTitleForLyrics(rawTitle: string): string {
    return rawTitle
      .replace(/\[[^\]]*(official|music|video|audio|lyric|hd|4k|mv|visualizer|full|live|session|radio|mix)[^\]]*\]/gi, '')
      .replace(/\([^)]*(official|music|video|audio|lyric|hd|4k|mv|visualizer|remaster|explicit|clean|prod\.|feat\.|ft\.)[^)]*\)/gi, '')
      .replace(/\|.*$/, '')
      .replace(/\b(official\s+(music\s+)?video|official\s+audio|lyrics?\s+video|4k\s*uhd|hdr)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseLrcText(lrc: string): Array<{ start: number; duration: number; text: string }> {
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
    return entries.map((entry, idx) => ({
      start: entry.start,
      duration: idx + 1 < entries.length ? Math.max(0.5, entries[idx + 1].start - entry.start) : 4,
      text: entry.text,
    }));
  }

  app.get('/api/lyrics', async (req: Request, res: Response) => {
    const rawTitle = typeof req.query.title === 'string' ? req.query.title.trim() : '';
    const rawArtist = typeof req.query.artist === 'string' ? req.query.artist.trim() : '';
    const videoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
    const langParam =
      typeof req.query.lang === 'string' && /^[a-z]{2}(-[A-Z]{2})?$/.test(req.query.lang.trim())
        ? req.query.lang.trim()
        : 'en';

    if (!rawTitle && !YOUTUBE_ID_REGEX.test(videoId)) {
      res.status(400).json({ error: 'Track title or video ID is required.' });
      return;
    }

    const cacheKey = `${videoId}:${rawTitle.toLowerCase()}:${rawArtist.toLowerCase()}:${langParam}`;
    const cached = getCached<unknown>(lyricsCache, cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    // 1. Try YouTube captions first if user explicitly requested a non-English language or for podcasts
    const preferYouTube = Boolean(YOUTUBE_ID_REGEX.test(videoId) && req.query.source === 'youtube');

    const tryYouTubeCaptions = async (): Promise<{
      lines: Array<{ start: number; duration: number; text: string }>;
      availableLanguages: Array<{ code: string; name: string }>;
      source: 'youtube';
    } | null> => {
      if (!YOUTUBE_ID_REGEX.test(videoId)) return null;
      try {
        let availableLanguages: Array<{ code: string; name: string }> = [];
        let trackBaseUrl = '';
        const watchUrl = new URL('https://www.youtube.com/watch');
        watchUrl.searchParams.set('v', videoId);
        watchUrl.searchParams.set('hl', langParam);
        const watchRes = await fetchWithTimeout(
          watchUrl.toString(),
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
              'Accept-Language': `${langParam},en;q=0.8`,
            },
          },
          5500
        );
        if (watchRes.ok) {
          const html = await watchRes.text();
          const match = html.match(/"captionTracks":(\[[\s\S]*?\])/);
          if (match) {
            const tracks = JSON.parse(match[1]) as Array<{
              baseUrl?: string;
              languageCode?: string;
              name?: { simpleText?: string };
            }>;
            availableLanguages = tracks
              .filter((t) => typeof t.languageCode === 'string')
              .map((t) => ({
                code: t.languageCode as string,
                name: t.name?.simpleText || (t.languageCode as string).toUpperCase(),
              }));
            const chosen =
              tracks.find((t) => t.languageCode === langParam) ??
              tracks.find((t) => t.languageCode?.startsWith(langParam)) ??
              tracks[0];
            if (chosen?.baseUrl) {
              const parsedTrack = new URL(chosen.baseUrl);
              if (parsedTrack.protocol === 'https:' && parsedTrack.hostname === 'www.youtube.com') {
                parsedTrack.searchParams.set('fmt', 'json3');
                trackBaseUrl = parsedTrack.toString();
              }
            }
          }
        }
        if (!trackBaseUrl) {
          const ttUrl = new URL('https://www.youtube.com/api/timedtext');
          ttUrl.searchParams.set('v', videoId);
          ttUrl.searchParams.set('lang', langParam);
          ttUrl.searchParams.set('fmt', 'json3');
          trackBaseUrl = ttUrl.toString();
        }
        const ttRes = await fetchWithTimeout(trackBaseUrl, {}, 4500);
        const ttText = ttRes.ok ? await ttRes.text() : '';
        const lines = ttText ? parseTimedTextJson3(ttText) : [];
        if (lines.length > 0) {
          return { lines, availableLanguages, source: 'youtube' };
        }
      } catch {
        // Fall through
      }
      return null;
    };

    const tryLrclib = async (): Promise<{
      lines: Array<{ start: number; duration: number; text: string }>;
      plainLyrics?: string;
      synced: boolean;
      matchedTrack: string;
      source: 'lrclib';
    } | null> => {
      const cleaned = cleanTitleForLyrics(rawTitle);
      if (!cleaned) return null;

      // Support titles formatted as "Artist - Song" or "Song — Artist"
      let searchQuery = cleaned;
      const dashSplit = cleaned.split(/\s+[—–-]\s+/);
      if (dashSplit.length >= 2) {
        searchQuery = `${dashSplit[0].trim()} ${dashSplit[1].trim()}`;
      } else if (rawArtist && !/vevo|topic|official|radio|records|music|channel/i.test(rawArtist)) {
        searchQuery = `${cleaned} ${rawArtist.trim()}`;
      }

      const candidateQueries = [searchQuery, cleaned];
      const tried = new Set<string>();

      for (const q of candidateQueries) {
        const key = q.toLowerCase().trim();
        if (!key || tried.has(key)) continue;
        tried.add(key);

        try {
          const lrclibUrl = new URL('https://lrclib.net/api/search');
          lrclibUrl.searchParams.set('q', q.slice(0, 120));
          const lrRes = await fetchWithTimeout(
            lrclibUrl.toString(),
            { headers: { 'User-Agent': 'ssup-audio-player/1.0' } },
            5000
          );
          if (!lrRes.ok) continue;
          const items = (await lrRes.json()) as Array<{
            trackName?: string;
            artistName?: string;
            syncedLyrics?: string | null;
            plainLyrics?: string | null;
          }>;
          if (!Array.isArray(items) || items.length === 0) continue;

          // Prefer entries with time-synced lyrics
          const best =
            items.find((it) => typeof it.syncedLyrics === 'string' && it.syncedLyrics.trim().length > 0) ??
            items.find((it) => typeof it.plainLyrics === 'string' && it.plainLyrics.trim().length > 0);
          if (!best) continue;

          const matchedTrack = [best.trackName, best.artistName].filter(Boolean).join(' — ');
          if (best.syncedLyrics && best.syncedLyrics.trim()) {
            const parsedLines = parseLrcText(best.syncedLyrics);
            if (parsedLines.length > 0) {
              return {
                lines: parsedLines,
                plainLyrics: best.plainLyrics ?? undefined,
                synced: true,
                matchedTrack,
                source: 'lrclib',
              };
            }
          }
          if (best.plainLyrics && best.plainLyrics.trim()) {
            const plainLines = best.plainLyrics
              .split(/\r?\n/)
              .map((text) => text.trim())
              .filter(Boolean)
              .map((text) => ({ start: -1, duration: 0, text }));
            return {
              lines: plainLines,
              plainLyrics: best.plainLyrics,
              synced: false,
              matchedTrack,
              source: 'lrclib',
            };
          }
        } catch {
          // Try next query
        }
      }
      return null;
    };

    try {
      const first = preferYouTube ? await tryYouTubeCaptions() : await tryLrclib();
      if (first) {
        const payload = {
          ...first,
          lang: langParam,
          synced: 'synced' in first ? first.synced : true,
          availableLanguages: 'availableLanguages' in first ? first.availableLanguages : [],
        };
        setCached(lyricsCache, cacheKey, payload);
        res.json(payload);
        return;
      }

      const second = preferYouTube ? await tryLrclib() : await tryYouTubeCaptions();
      if (second) {
        const payload = {
          ...second,
          lang: langParam,
          synced: 'synced' in second ? second.synced : true,
          availableLanguages: 'availableLanguages' in second ? second.availableLanguages : [],
        };
        setCached(lyricsCache, cacheKey, payload);
        res.json(payload);
        return;
      }

      // 3rd fallback: open Lyrics.ovh lookup (when title follows "Artist - Song" or artist is provided)
      const cleanedForOvh = cleanTitleForLyrics(rawTitle);
      const dashParts = cleanedForOvh.split(/\s+[—–-]\s+/);
      const artistCandidate =
        dashParts.length >= 2
          ? dashParts[0].trim()
          : rawArtist && !/vevo|topic|official|radio|records|music|channel/i.test(rawArtist)
          ? rawArtist.trim()
          : '';
      const titleCandidate = dashParts.length >= 2 ? dashParts.slice(1).join(' ').trim() : cleanedForOvh;

      if (artistCandidate && titleCandidate) {
        try {
          const ovhUrl = `https://api.lyrics.ovh/v1/${encodeURIComponent(artistCandidate)}/${encodeURIComponent(titleCandidate)}`;
          const ovhRes = await fetchWithTimeout(ovhUrl, {}, 4500);
          if (ovhRes.ok) {
            const ovhData = (await ovhRes.json()) as { lyrics?: string };
            if (typeof ovhData?.lyrics === 'string' && ovhData.lyrics.trim()) {
              const plainLines = ovhData.lyrics
                .split(/\r?\n/)
                .map((text) => text.trim())
                .filter(Boolean)
                .map((text) => ({ start: -1, duration: 0, text }));
              const payload = {
                lines: plainLines,
                synced: false,
                availableLanguages: [],
                lang: langParam,
                matchedTrack: `${titleCandidate} — ${artistCandidate}`,
                source: 'lyricsovh',
              };
              setCached(lyricsCache, cacheKey, payload);
              res.json(payload);
              return;
            }
          }
        } catch {
          // Fall through to honest empty state + Google search link
        }
      }

      res.json({
        lines: [],
        synced: false,
        availableLanguages: [],
        lang: langParam,
        source: 'none',
        unavailableReason:
          'No synced lyrics or YouTube subtitles were found automatically. Try searching directly on Google below.',
      });
    } catch {
      res.json({
        lines: [],
        synced: false,
        availableLanguages: [],
        lang: langParam,
        source: 'none',
        unavailableReason: 'Could not load lyrics or subtitles right now.',
      });
    }
  });

  function parseYouTubePlaylistHtml(html: string): {
    title: string;
    videos: ParsedSearchVideo[];
    skippedShorts: number;
  } {
    const marker = 'var ytInitialData = ';
    const startIdx = html.indexOf(marker);
    if (startIdx === -1) return { title: 'YouTube Playlist', videos: [], skippedShorts: 0 };

    const jsonStart = startIdx + marker.length;
    const endIdx = html.indexOf(';</script>', jsonStart);
    if (endIdx === -1) return { title: 'YouTube Playlist', videos: [], skippedShorts: 0 };

    let data: Record<string, unknown>;
    try {
      data = JSON.parse(html.slice(jsonStart, endIdx)) as Record<string, unknown>;
    } catch {
      return { title: 'YouTube Playlist', videos: [], skippedShorts: 0 };
    }

    const meta = data as {
      metadata?: { playlistMetadataRenderer?: { title?: string } };
    };
    const playlistTitle =
      (typeof meta?.metadata?.playlistMetadataRenderer?.title === 'string' &&
        meta.metadata.playlistMetadataRenderer.title.trim()) ||
      'YouTube Playlist';

    const videos: ParsedSearchVideo[] = [];
    const seen = new Set<string>();
    let skippedShorts = 0;

    const pushCandidate = (
      videoId: string,
      title: string,
      channel: string,
      duration: string,
      views = ''
    ) => {
      if (!YOUTUBE_ID_REGEX.test(videoId) || seen.has(videoId) || !title) return;
      if (/#shorts?\b/i.test(title)) {
        skippedShorts += 1;
        return;
      }
      const cleanDuration = duration || 'HD';
      const durationSeconds = parseDurationStringSeconds(cleanDuration);
      if (cleanDuration.toUpperCase() !== 'LIVE' && cleanDuration !== 'HD' && durationSeconds > 0 && durationSeconds <= 65) {
        skippedShorts += 1;
        return;
      }
      seen.add(videoId);
      const isMusic = /music|lofi|album|official audio|radio|mix|symphony|piano|beats|ft\.|feat\./i.test(title);
      const isPodcast = /podcast|episode|ep\.\s*\d+|interview|conversation|lecture/i.test(title);
      videos.push({
        id: videoId,
        title: title.slice(0, 180),
        channel: (channel || 'YouTube').slice(0, 100),
        duration: cleanDuration.slice(0, 20),
        durationSeconds:
          cleanDuration.toUpperCase() === 'LIVE' || cleanDuration === 'HD'
            ? undefined
            : durationSeconds,
        views: views.slice(0, 40),
        published: 'Playlist',
        category: isPodcast ? 'Podcasts' : isMusic ? 'Music' : 'Documentaries',
        mediaFormat: isPodcast ? 'podcast' : isMusic ? 'music' : 'video',
        thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        description: '',
      });
    };

    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object' || videos.length >= 30) return;
      if (Array.isArray(node)) {
        for (const item of node) {
          if (videos.length >= 30) break;
          walk(item);
        }
        return;
      }
      const record = node as Record<string, unknown>;

      // Modern YouTube playlist renderer (lockupViewModel)
      if (record.lockupViewModel && typeof record.lockupViewModel === 'object') {
        const lvm = record.lockupViewModel as Record<string, unknown>;
        const videoId = typeof lvm.contentId === 'string' ? lvm.contentId : '';
        const metaVm = (lvm.metadata as { lockupMetadataViewModel?: Record<string, unknown> })
          ?.lockupMetadataViewModel;
        const title =
          typeof (metaVm?.title as { content?: unknown })?.content === 'string'
            ? ((metaVm?.title as { content: string }).content)
            : '';
        const rows = (
          metaVm?.metadata as {
            contentMetadataViewModel?: {
              metadataRows?: Array<{
                metadataParts?: Array<{ text?: { content?: string } }>;
              }>;
            };
          }
        )?.contentMetadataViewModel?.metadataRows;
        const channel = rows?.[0]?.metadataParts?.[0]?.text?.content ?? 'YouTube';
        const views = rows?.[1]?.metadataParts?.[0]?.text?.content ?? '';
        const overlays = (
          lvm.contentImage as {
            thumbnailViewModel?: {
              overlays?: Array<{
                thumbnailBottomOverlayViewModel?: {
                  badges?: Array<{
                    thumbnailBadgeViewModel?: { text?: string; badgeStyle?: string };
                  }>;
                };
              }>;
            };
          }
        )?.thumbnailViewModel?.overlays;
        const badge = overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel;
        const badgeText = badge?.text ?? '';
        if (badge?.badgeStyle?.toUpperCase().includes('SHORTS')) {
          skippedShorts += 1;
        } else {
          pushCandidate(videoId, title, channel, badgeText, views);
        }
        return;
      }

      // Classic YouTube playlist renderer (playlistVideoRenderer)
      if (record.playlistVideoRenderer && typeof record.playlistVideoRenderer === 'object') {
        const pvr = record.playlistVideoRenderer as Record<string, unknown>;
        const videoId = typeof pvr.videoId === 'string' ? pvr.videoId : '';
        const title = extractText(pvr.title);
        const channel = extractText(pvr.shortBylineText) || extractText(pvr.longBylineText) || 'YouTube';
        const duration = extractText(pvr.lengthText);
        pushCandidate(videoId, title, channel, duration);
        return;
      }

      for (const value of Object.values(record)) {
        if (videos.length >= 30) break;
        walk(value);
      }
    };

    walk(data);
    return { title: playlistTitle.slice(0, 120), videos, skippedShorts };
  }

  async function searchTopNonShortVideo(query: string): Promise<ParsedSearchVideo | null> {
    const cleanQuery = query.trim().slice(0, 120);
    if (!cleanQuery) return null;
    const cacheKey = `top:${cleanQuery.toLowerCase()}`;
    const cached = getCached<ParsedSearchVideo>(searchCache, cacheKey);
    if (cached) return cached;

    try {
      const searchUrl = new URL('https://www.youtube.com/results');
      searchUrl.searchParams.set('search_query', cleanQuery);
      searchUrl.searchParams.set('hl', 'en');
      const res = await fetchWithTimeout(
        searchUrl.toString(),
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        },
        6000
      );
      if (!res.ok) return null;
      const html = await res.text();
      const results = parseYouTubeSearchHtml(html);
      const top = results[0] ?? null;
      if (top) {
        setCached(searchCache, cacheKey, top);
      }
      return top;
    } catch {
      return null;
    }
  }

  app.get('/api/import-playlist', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Playlist URL is required.' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
    } catch {
      res.status(400).json({ error: 'Invalid playlist URL.' });
      return;
    }

    const host = parsed.hostname.toLowerCase();
    const ytHosts = new Set([
      'youtube.com',
      'www.youtube.com',
      'm.youtube.com',
      'music.youtube.com',
    ]);

    // 1. YouTube Playlist Import
    if (ytHosts.has(host)) {
      const listId = parsed.searchParams.get('list')?.trim() ?? '';
      if (!/^[A-Za-z0-9_-]{10,120}$/.test(listId) || listId === 'WL' || listId === 'LL') {
        res.status(400).json({
          error: 'Could not find a public YouTube playlist ID in that link.',
        });
        return;
      }

      const cacheKey = `yt:${listId}`;
      const cached = getCached<unknown>(playlistCache, cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      try {
        const ytUrl = new URL('https://www.youtube.com/playlist');
        ytUrl.searchParams.set('list', listId);
        ytUrl.searchParams.set('hl', 'en');
        const upstream = await fetchWithTimeout(
          ytUrl.toString(),
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
              'Accept-Language': 'en-US,en;q=0.9',
            },
          },
          8000
        );

        if (!upstream.ok) {
          res.status(502).json({
            error: 'Could not load that YouTube playlist. Make sure it is public or unlisted.',
          });
          return;
        }

        const html = await upstream.text();
        const result = parseYouTubePlaylistHtml(html);
        if (result.videos.length === 0) {
          res.status(404).json({
            error: 'No playable full-length videos found in that playlist (it may be private or contain only Shorts).',
          });
          return;
        }

        const payload = {
          platform: 'youtube',
          title: result.title,
          videos: result.videos,
          skippedShorts: result.skippedShorts,
          totalTracks: result.videos.length + result.skippedShorts,
        };
        setCached(playlistCache, cacheKey, payload);
        res.json(payload);
        return;
      } catch {
        res.status(502).json({
          error: 'Failed to reach YouTube to import this playlist.',
        });
        return;
      }
    }

    // 2. Spotify Playlist / Album Import (via public embed __NEXT_DATA__ -> YouTube search)
    if (host === 'open.spotify.com') {
      const segments = parsed.pathname.split('/').filter(Boolean);
      const cleaned =
        segments.length >= 3 && /^intl-[a-z]{2}(?:-[a-z]{2})?$/i.test(segments[0])
          ? segments.slice(1)
          : segments;
      const entity = cleaned[0]?.toLowerCase() ?? '';
      const spotifyId = cleaned[1] ?? '';

      if ((entity !== 'playlist' && entity !== 'album') || !/^[A-Za-z0-9]{15,30}$/.test(spotifyId)) {
        res.status(400).json({
          error: 'Paste a valid public Spotify playlist or album URL (open.spotify.com/playlist/... or /album/...).',
        });
        return;
      }

      const cacheKey = `sp:${entity}:${spotifyId}`;
      const cached = getCached<unknown>(playlistCache, cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      try {
        const embedUrl = `https://open.spotify.com/embed/${entity}/${spotifyId}`;
        const upstream = await fetchWithTimeout(
          embedUrl,
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            },
          },
          8000
        );

        if (!upstream.ok) {
          res.status(502).json({
            error: 'Could not load that Spotify playlist. Make sure it is set to public.',
          });
          return;
        }

        const html = await upstream.text();
        const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
        if (!match) {
          res.status(404).json({
            error: 'Could not read tracks from this Spotify link.',
          });
          return;
        }

        const nextData = JSON.parse(match[1]) as {
          props?: {
            pageProps?: {
              state?: {
                data?: {
                  entity?: {
                    name?: string;
                    trackList?: Array<{
                      title?: string;
                      subtitle?: string;
                      duration?: number;
                    }>;
                  };
                };
              };
            };
          };
        };

        const entityData = nextData?.props?.pageProps?.state?.data?.entity;
        const playlistTitle = (entityData?.name || `Spotify ${entity}`).slice(0, 120);
        const rawTracks = Array.isArray(entityData?.trackList) ? entityData.trackList : [];
        if (rawTracks.length === 0) {
          res.status(404).json({ error: 'This Spotify playlist has no visible tracks.' });
          return;
        }

        // Resolve up to 15 tracks cleanly in parallel batches of 5 to keep response crisp
        const targetTracks = rawTracks.slice(0, 15);
        const videos: ParsedSearchVideo[] = [];
        const seenIds = new Set<string>();
        let unresolvedCount = 0;

        for (let i = 0; i < targetTracks.length; i += 5) {
          const chunk = targetTracks.slice(i, i + 5);
          const resolvedChunk = await Promise.all(
            chunk.map(async (track) => {
              const title = (track.title ?? '').trim();
              const artist = (track.subtitle ?? '').replace(/\u00a0/g, ' ').trim();
              if (!title) return null;
              const query = artist ? `${title} ${artist} official audio` : `${title} official audio`;
              const found = await searchTopNonShortVideo(query);
              if (!found) return null;
              return {
                ...found,
                title: artist ? `${title} — ${artist}`.slice(0, 180) : title.slice(0, 180),
                channel: (artist || found.channel).slice(0, 100),
                category: 'Music' as const,
                mediaFormat: 'music' as const,
              };
            })
          );

          for (const item of resolvedChunk) {
            if (!item) {
              unresolvedCount += 1;
              continue;
            }
            if (!seenIds.has(item.id)) {
              seenIds.add(item.id);
              videos.push(item);
            }
          }
        }

        if (videos.length === 0) {
          res.status(404).json({
            error: 'Could not match Spotify tracks to playable YouTube audio right now.',
          });
          return;
        }

        const payload = {
          platform: 'spotify',
          title: playlistTitle,
          videos,
          skippedShorts: 0,
          totalTracks: rawTracks.length,
          unresolvedCount,
        };
        setCached(playlistCache, cacheKey, payload);
        res.json(payload);
        return;
      } catch {
        res.status(502).json({
          error: 'Failed to reach Spotify to import this playlist.',
        });
        return;
      }
    }

    res.status(400).json({
      error: 'Only public YouTube and Spotify playlist URLs are supported.',
    });
  });

  async function startLocalServer() {
  const distIndex = path.resolve(__dirname, 'dist/index.html');
  const useViteDev = process.env.NODE_ENV !== 'production' && !fs.existsSync(distIndex);
  if (useViteDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ssup server listening on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startLocalServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;
