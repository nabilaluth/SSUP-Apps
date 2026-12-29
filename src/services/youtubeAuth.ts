import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { VideoItem } from '../types/video';
import {
  computeMusicScore,
  formatDuration,
  isShortVideo,
  parseIsoDurationSeconds,
} from '../utils/youtube';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const YOUTUBE_READONLY_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

const provider = new GoogleAuthProvider();
provider.addScope(YOUTUBE_READONLY_SCOPE);

const TOKEN_STORAGE_KEY = 'ssup_yt_access_token';
const TOKEN_EXPIRY_KEY = 'ssup_yt_token_expiry';
const LINKED_CACHE_PREFIX = 'ssup_yt_linked_cache_';
const DEFAULT_TOKEN_TTL_MS = 58 * 60 * 1000;
const LINKED_CACHE_TTL_MS = 20 * 60 * 1000;

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let inflightLinkedRequest: {
  token: string;
  promise: Promise<LinkedYouTubeRecommendations>;
} | null = null;

export interface LinkedYouTubePlaylist {
  id: string;
  title: string;
  itemCount: number;
  thumbnail: string;
  description?: string;
}

export interface LinkedYouTubeRecommendations {
  subscriptions: Array<{ channelId: string; title: string; thumbnail: string }>;
  likedVideos: VideoItem[];
  recommendedVideos: VideoItem[];
  playlists: LinkedYouTubePlaylist[];
}

export interface YouTubeAuthStateCallbacks {
  onAuthSuccess: (user: User, token: string) => void;
  onAuthSignedOut: () => void;
  onTokenMissing?: (user: User) => void;
}

function saveTokenToSession(token: string): void {
  cachedAccessToken = token;
  try {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    sessionStorage.setItem(
      TOKEN_EXPIRY_KEY,
      String(Date.now() + DEFAULT_TOKEN_TTL_MS)
    );
  } catch {
    // Abaikan jika sessionStorage tidak tersedia
  }
}

function clearSessionToken(): void {
  cachedAccessToken = null;
  inflightLinkedRequest = null;
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
  } catch {
    // Abaikan
  }
}

export function getInMemoryAccessToken(): string | null {
  if (cachedAccessToken) return cachedAccessToken;
  try {
    const savedToken = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    const expiryRaw = sessionStorage.getItem(TOKEN_EXPIRY_KEY);
    const expiry = expiryRaw ? Number(expiryRaw) : 0;
    if (savedToken && expiry > Date.now()) {
      cachedAccessToken = savedToken;
      return savedToken;
    }
    clearSessionToken();
  } catch {
    // Abaikan
  }
  return null;
}

export function getCachedLinkedYouTubeData(
  uid: string,
  options?: { allowStale?: boolean }
): LinkedYouTubeRecommendations | null {
  if (!uid) return null;
  try {
    const raw = sessionStorage.getItem(`${LINKED_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      savedAt?: number;
      data?: LinkedYouTubeRecommendations;
    };
    if (!parsed?.data || typeof parsed.savedAt !== 'number') return null;
    const isFresh = Date.now() - parsed.savedAt < LINKED_CACHE_TTL_MS;
    if (isFresh || options?.allowStale) {
      return parsed.data;
    }
  } catch {
    // Abaikan cache rusak
  }
  return null;
}

export function saveCachedLinkedYouTubeData(
  uid: string,
  data: LinkedYouTubeRecommendations
): void {
  if (!uid) return;
  try {
    sessionStorage.setItem(
      `${LINKED_CACHE_PREFIX}${uid}`,
      JSON.stringify({ savedAt: Date.now(), data })
    );
  } catch {
    // Abaikan jika penuh / diblokir
  }
}

export function clearCachedLinkedYouTubeData(uid?: string): void {
  try {
    if (uid) {
      sessionStorage.removeItem(`${LINKED_CACHE_PREFIX}${uid}`);
      return;
    }
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(LINKED_CACHE_PREFIX)) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    // Abaikan
  }
}

export async function trySilentYouTubeTokenRefresh(
  loginHint?: string
): Promise<string | null> {
  const clientId = import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID as string | undefined;
  if (!clientId || typeof window === 'undefined') return null;

  const gis = (
    window as unknown as {
      google?: {
        accounts?: {
          oauth2?: {
            initTokenClient: (cfg: {
              client_id: string;
              scope: string;
              prompt?: string;
              login_hint?: string;
              callback: (resp: {
                access_token?: string;
                error?: string;
              }) => void;
            }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
          };
        };
      };
    }
  ).google?.accounts?.oauth2;

  if (!gis?.initTokenClient) return null;

  return new Promise((resolve) => {
    let settled = false;
    const timeout = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 5000);

    try {
      const client = gis.initTokenClient({
        client_id: clientId,
        scope: YOUTUBE_READONLY_SCOPE,
        prompt: '',
        login_hint: loginHint,
        callback: (resp) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          if (resp.access_token) {
            saveTokenToSession(resp.access_token);
            resolve(resp.access_token);
          } else {
            resolve(null);
          }
        },
      });
      client.requestAccessToken({ prompt: 'none' });
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeout);
        resolve(null);
      }
    }
  });
}

export function initYouTubeAuth(
  onAuthSuccess: (user: User, token: string) => void,
  onAuthSignedOut: () => void,
  onTokenMissing?: (user: User) => void
): () => void {
  let generation = 0;

  return onAuthStateChanged(auth, (user: User | null) => {
    generation += 1;
    const currentGen = generation;

    if (!user) {
      clearSessionToken();
      onAuthSignedOut();
      return;
    }

    const existingToken = getInMemoryAccessToken();
    if (existingToken) {
      onAuthSuccess(user, existingToken);
      return;
    }

    if (isSigningIn) return;

    void (async () => {
      const silentToken = await trySilentYouTubeTokenRefresh(user.email ?? undefined);
      if (currentGen !== generation) return;
      if (silentToken) {
        onAuthSuccess(user, silentToken);
      } else if (onTokenMissing) {
        onTokenMissing(user);
      } else {
        onAuthSignedOut();
      }
    })();
  });
}

export async function signInWithYouTube(): Promise<{ user: User; accessToken: string }> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not retrieve Google access token.');
    }
    saveTokenToSession(credential.accessToken);
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutYouTube(): Promise<void> {
  const uid = auth.currentUser?.uid;
  clearSessionToken();
  clearCachedLinkedYouTubeData(uid);
  await auth.signOut();
}

interface YtVideoApiItem {
  id: string;
  snippet?: {
    title?: string;
    channelTitle?: string;
    description?: string;
    publishedAt?: string;
    categoryId?: string;
    thumbnails?: {
      maxres?: { url?: string };
      medium?: { url?: string };
      high?: { url?: string };
    };
  };
  contentDetails?: {
    duration?: string;
  };
  statistics?: {
    viewCount?: string;
  };
}

function formatViews(viewCount?: string): string | undefined {
  if (!viewCount) return undefined;
  const num = Number(viewCount);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M views`;
  if (num >= 1_000) return `${Math.round(num / 1_000)}K views`;
  return `${num} views`;
}

function mapCategoryFromYouTube(categoryId?: string, title = ''): VideoItem['category'] {
  if (categoryId === '10') return 'Music';
  if (categoryId === '28') return 'Science';
  if (categoryId === '26') return 'Culinary';
  if (/podcast|episode|ep\.\s*\d+|interview|talk/i.test(title)) return 'Podcasts';
  if (/music|lofi|mix|album|radio|piano|synth/i.test(title)) return 'Music';
  if (/tech|code|programming|software|engineering/i.test(title)) return 'Technology';
  return 'Documentaries';
}

function mapApiVideo(item: YtVideoApiItem): VideoItem | null {
  const title = item.snippet?.title?.trim() ?? '';
  if (!title || !item.id) return null;

  const isoDuration = item.contentDetails?.duration ?? '';
  const durationSeconds = parseIsoDurationSeconds(isoDuration);
  const duration = durationSeconds > 0 ? formatDuration(durationSeconds) : 'HD';

  if (isShortVideo({ title, duration, durationSeconds })) {
    return null;
  }

  const category = mapCategoryFromYouTube(item.snippet?.categoryId, title);
  const channelTitle = item.snippet?.channelTitle || 'YouTube';
  const description = item.snippet?.description?.slice(0, 320) || undefined;
  const music = computeMusicScore({
    title,
    channel: channelTitle,
    description,
    category,
    categoryId: item.snippet?.categoryId,
  });
  const finalCategory =
    category === 'Music' || music.isTopicTrack || item.snippet?.categoryId === '10'
      ? 'Music'
      : category;
  const thumbnail =
    item.snippet?.thumbnails?.medium?.url ||
    item.snippet?.thumbnails?.high?.url ||
    `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`;

  return {
    id: item.id,
    title,
    channel: channelTitle,
    duration,
    durationSeconds,
    views: formatViews(item.statistics?.viewCount),
    published: item.snippet?.publishedAt
      ? new Date(item.snippet.publishedAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : undefined,
    category: finalCategory,
    mediaFormat:
      finalCategory === 'Music'
        ? 'music'
        : finalCategory === 'Podcasts'
        ? 'podcast'
        : 'video',
    thumbnail,
    description,
    source: 'youtube-account',
    musicScore: music.score,
    isTopicTrack: music.isTopicTrack,
  };
}

async function fetchLinkedYouTubeDataUncached(
  accessToken: string,
  options?: { skipChannelSearch?: boolean }
): Promise<LinkedYouTubeRecommendations> {
  const headers = { Authorization: `Bearer ${accessToken}` };

  const [subsRes, likesRes, playlistsRes] = await Promise.all([
    fetch(
      'https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=16&order=relevance',
      { headers }
    ),
    fetch(
      'https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&myRating=like&maxResults=24',
      { headers }
    ),
    fetch(
      'https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=15',
      { headers }
    ),
  ]);

  if (subsRes.status === 401 || likesRes.status === 401 || playlistsRes.status === 401) {
    clearSessionToken();
    throw new Error('UNAUTHORIZED');
  }

  if (!subsRes.ok) console.warn('subscriptions failed:', subsRes.status);
  if (!likesRes.ok) console.warn('likedVideos failed:', likesRes.status);
  if (!playlistsRes.ok) console.warn('playlists failed:', playlistsRes.status);

  const subscriptions: LinkedYouTubeRecommendations['subscriptions'] = [];
  if (subsRes.ok) {
    const subsJson = await subsRes.json();
    const items = Array.isArray(subsJson?.items) ? subsJson.items : [];
    for (const item of items) {
      const chId = item?.snippet?.resourceId?.channelId;
      const title = item?.snippet?.title;
      const thumb =
        item?.snippet?.thumbnails?.medium?.url ||
        item?.snippet?.thumbnails?.default?.url ||
        '';
      if (typeof chId === 'string' && typeof title === 'string') {
        subscriptions.push({ channelId: chId, title, thumbnail: thumb });
      }
    }
  }

  const likedVideos: VideoItem[] = [];
  if (likesRes.ok) {
    const likesJson = await likesRes.json();
    const items: YtVideoApiItem[] = Array.isArray(likesJson?.items) ? likesJson.items : [];
    for (const item of items) {
      const mapped = mapApiVideo(item);
      if (mapped) likedVideos.push(mapped);
    }
  }

  const playlists: LinkedYouTubePlaylist[] = [];
  if (playlistsRes.ok) {
    const plJson = await playlistsRes.json();
    const items = Array.isArray(plJson?.items) ? plJson.items : [];
    for (const item of items) {
      const id = item?.id;
      const title = item?.snippet?.title;
      const itemCount = Number(item?.contentDetails?.itemCount ?? 0);
      const thumbnail =
        item?.snippet?.thumbnails?.medium?.url ||
        item?.snippet?.thumbnails?.default?.url ||
        '';
      if (typeof id === 'string' && typeof title === 'string' && itemCount > 0) {
        playlists.push({
          id,
          title,
          itemCount,
          thumbnail,
          description:
            typeof item?.snippet?.description === 'string'
              ? item.snippet.description.slice(0, 180)
              : undefined,
        });
      }
    }
  }

  const recommendedVideos: VideoItem[] = [];
  const seenIds = new Set(likedVideos.map((v) => v.id));
  const topChannels = options?.skipChannelSearch ? [] : subscriptions.slice(0, 6);

  if (topChannels.length > 0) {
    const channelUploads = await Promise.allSettled(
      topChannels.map(async (ch) => {
        // Ubah awalan UC -> UU untuk ambil playlist "Uploads" (1 unit, bukan 100 unit!)
        const uploadsPlaylistId = ch.channelId.startsWith('UC')
          ? `UU${ch.channelId.slice(2)}`
          : null;
        if (!uploadsPlaylistId) return [] as string[];

        const res = await fetch(
          `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(
            uploadsPlaylistId
          )}&maxResults=4`,
          { headers }
        );
        if (!res.ok) {
          console.warn(`playlistItems failed for ${ch.title}:`, res.status);
          return [] as string[];
        }
        const data = await res.json();
        const items = Array.isArray(data?.items) ? data.items : [];
        return items
          .map((i: { contentDetails?: { videoId?: string } }) => i?.contentDetails?.videoId)
          .filter((id: unknown): id is string => typeof id === 'string');
      })
    );

    const videoIds: string[] = [];
    for (const result of channelUploads) {
      if (result.status === 'fulfilled') {
        for (const id of result.value) {
          if (!seenIds.has(id) && !videoIds.includes(id)) {
            videoIds.push(id);
          }
        }
      }
    }

    if (videoIds.length > 0) {
      const detailsRes = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=${encodeURIComponent(
          videoIds.slice(0, 24).join(',')
        )}`,
        { headers }
      );
      if (detailsRes.ok) {
        const detailsJson = await detailsRes.json();
        const items: YtVideoApiItem[] = Array.isArray(detailsJson?.items)
          ? detailsJson.items
          : [];
        for (const item of items) {
          const mapped = mapApiVideo(item);
          if (mapped && !seenIds.has(mapped.id)) {
            seenIds.add(mapped.id);
            recommendedVideos.push(mapped);
          }
        }
      } else {
        console.warn('videos details failed:', detailsRes.status);
      }
    }
  }

  const data = { subscriptions, likedVideos, recommendedVideos, playlists };
  if (auth.currentUser?.uid) {
    saveCachedLinkedYouTubeData(auth.currentUser.uid, data);
  }
  return data;
}

export async function fetchLinkedYouTubeData(
  accessToken: string,
  options?: { forceRefresh?: boolean; skipChannelSearch?: boolean }
): Promise<LinkedYouTubeRecommendations> {
  const uid = auth.currentUser?.uid;
  if (!options?.forceRefresh && uid) {
    const cached = getCachedLinkedYouTubeData(uid);
    if (cached) return cached;
  }

  if (inflightLinkedRequest && inflightLinkedRequest.token === accessToken) {
    return inflightLinkedRequest.promise;
  }

  const promise = fetchLinkedYouTubeDataUncached(accessToken, options).finally(() => {
    if (inflightLinkedRequest?.promise === promise) {
      inflightLinkedRequest = null;
    }
  });
  inflightLinkedRequest = { token: accessToken, promise };
  return promise;
}

export async function fetchLinkedPlaylistVideos(
  accessToken: string,
  playlistId: string
): Promise<VideoItem[]> {
  const headers = { Authorization: `Bearer ${accessToken}` };
  const itemsRes = await fetch(
    `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(
      playlistId
    )}&maxResults=35`,
    { headers }
  );
  if (itemsRes.status === 401) {
    clearSessionToken();
    throw new Error('UNAUTHORIZED');
  }
  if (!itemsRes.ok) {
    throw new Error('Could not load playlist items from your YouTube account.');
  }
  const itemsJson = await itemsRes.json();
  const rawItems = Array.isArray(itemsJson?.items) ? itemsJson.items : [];
  const videoIds = rawItems
    .map((it: { contentDetails?: { videoId?: string } }) => it?.contentDetails?.videoId)
    .filter((id: unknown): id is string => typeof id === 'string');

  if (videoIds.length === 0) return [];

  const uniqueIds = Array.from(new Set(videoIds)).slice(0, 35);
  const detailsRes = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=${encodeURIComponent(
      uniqueIds.join(',')
    )}`,
    { headers }
  );
  if (detailsRes.status === 401) {
    clearSessionToken();
    throw new Error('UNAUTHORIZED');
  }
  if (!detailsRes.ok) {
    throw new Error('Could not fetch track details for this playlist.');
  }
  const detailsJson = await detailsRes.json();
  const detailsItems: YtVideoApiItem[] = Array.isArray(detailsJson?.items)
    ? detailsJson.items
    : [];
  const results: VideoItem[] = [];
  for (const item of detailsItems) {
    const mapped = mapApiVideo(item);
    if (mapped) results.push(mapped);
  }
  return results;
}
