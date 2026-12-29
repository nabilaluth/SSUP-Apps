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
import { formatDuration, isShortVideo, parseIsoDurationSeconds } from '../utils/youtube';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const YOUTUBE_READONLY_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

const provider = new GoogleAuthProvider();
provider.addScope(YOUTUBE_READONLY_SCOPE);

// Strict in-memory token cache — never persisted in localStorage or sessionStorage
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initYouTubeAuth(
  onAuthSuccess: (user: User, token: string) => void,
  onAuthSignedOut: () => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthSignedOut();
    }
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
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutYouTube(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export function getInMemoryAccessToken(): string | null {
  return cachedAccessToken;
}

export interface LinkedYouTubeRecommendations {
  subscriptions: Array<{ channelId: string; title: string; thumbnail: string }>;
  likedVideos: VideoItem[];
  recommendedVideos: VideoItem[];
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

  // Strictly block Shorts
  if (isShortVideo({ title, duration, durationSeconds })) {
    return null;
  }

  const category = mapCategoryFromYouTube(item.snippet?.categoryId, title);
  const thumbnail =
    item.snippet?.thumbnails?.medium?.url ||
    `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`;

  return {
    id: item.id,
    title,
    channel: item.snippet?.channelTitle || 'YouTube',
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
    category,
    mediaFormat: category === 'Music' ? 'music' : category === 'Podcasts' ? 'podcast' : 'video',
    thumbnail,
    description: item.snippet?.description?.slice(0, 240) || undefined,
    source: 'youtube-account',
  };
}

/**
 * Fetches live subscriptions, liked videos, and personalized long-form recommendations
 * from the signed-in user's YouTube account via YouTube Data API v3.
 * All Shorts are strictly filtered out.
 */
export async function fetchLinkedYouTubeData(
  accessToken: string
): Promise<LinkedYouTubeRecommendations> {
  const headers = { Authorization: `Bearer ${accessToken}` };

  const [subsRes, likesRes] = await Promise.all([
    fetch(
      'https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=12&order=relevance',
      { headers }
    ),
    fetch(
      'https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&myRating=like&maxResults=18',
      { headers }
    ),
  ]);

  if (subsRes.status === 401 || likesRes.status === 401) {
    throw new Error('UNAUTHORIZED');
  }

  const subscriptions: LinkedYouTubeRecommendations['subscriptions'] = [];
  if (subsRes.ok) {
    const subsJson = await subsRes.json();
    const items = Array.isArray(subsJson?.items) ? subsJson.items : [];
    for (const item of items) {
      const chId = item?.snippet?.resourceId?.channelId;
      const title = item?.snippet?.title;
      const thumb = item?.snippet?.thumbnails?.medium?.url || item?.snippet?.thumbnails?.default?.url || '';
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

  // Pull recent long-form uploads from up to 4 top subscribed channels for true recommendations
  const recommendedVideos: VideoItem[] = [];
  const seenIds = new Set(likedVideos.map((v) => v.id));
  const topChannels = subscriptions.slice(0, 4);

  if (topChannels.length > 0) {
    const channelUploads = await Promise.allSettled(
      topChannels.map(async (ch) => {
        const res = await fetch(
          `https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${encodeURIComponent(ch.channelId)}&order=date&type=video&videoDuration=medium&maxResults=3`,
          { headers }
        );
        if (!res.ok) return [] as string[];
        const data = await res.json();
        const items = Array.isArray(data?.items) ? data.items : [];
        return items
          .map((i: { id?: { videoId?: string } }) => i?.id?.videoId)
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
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=${encodeURIComponent(videoIds.slice(0, 16).join(','))}`,
        { headers }
      );
      if (detailsRes.ok) {
        const detailsJson = await detailsRes.json();
        const items: YtVideoApiItem[] = Array.isArray(detailsJson?.items) ? detailsJson.items : [];
        for (const item of items) {
          const mapped = mapApiVideo(item);
          if (mapped && !seenIds.has(mapped.id)) {
            seenIds.add(mapped.id);
            recommendedVideos.push(mapped);
          }
        }
      }
    }
  }

  return { subscriptions, likedVideos, recommendedVideos };
}
