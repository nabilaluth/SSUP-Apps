export type VideoCategory =
  | 'All'
  | 'Music'
  | 'Podcasts'
  | 'Gaming'
  | 'Technology'
  | 'News'
  | 'Sports'
  | 'Comedy'
  | 'Documentaries'
  | 'Education'
  | 'Science'
  | 'Travel'
  | 'Food'
  | 'Fitness'
  | 'Movies'
  | 'Animation'
  | 'Design'
  | 'Business'
  | 'History'
  | 'Culinary';

export type MediaFormat = 'video' | 'music' | 'podcast';

export interface VideoItem {
  id: string;
  title: string;
  channel: string;
  duration: string;
  durationSeconds?: number;
  views?: string;
  published?: string;
  category: Exclude<VideoCategory, 'All'>;
  mediaFormat?: MediaFormat;
  thumbnail: string;
  coverArt?: string;
  description?: string;
  isLocalThumbnail?: boolean;
  startSeconds?: number;
  watchedAt?: number;
  source?: 'curated' | 'search' | 'batch' | 'youtube-account';
  musicScore?: number;
  isTopicTrack?: boolean;
  hasLyrics?: boolean;
  hasSyncedLyrics?: boolean;
  isVerified?: boolean;
  isOfficialArtist?: boolean;
}

export type SponsorCategory =
  | 'sponsor'
  | 'intro'
  | 'outro'
  | 'interaction'
  | 'selfpromo';

export interface SponsorSegment {
  uuid: string;
  category: SponsorCategory;
  segment: [number, number];
  videoDuration: number;
}

export interface CustomPlaylist {
  id: string;
  name: string;
  createdAt: number;
  videos: VideoItem[];
}

export type PlaybackQuality =
  | 'auto'
  | 'hd2160'
  | 'hd1440'
  | 'hd1080'
  | 'hd720'
  | 'large'
  | 'medium'
  | 'small';

export type SortOption = 'default' | 'views' | 'longest' | 'shortest' | 'title';

export interface PlayerPreferences {
  autoplayNext: boolean;
  theaterMode: boolean;
  loopVideo: boolean;
  shuffleQueue: boolean;
  playbackRate: number;
  playbackQuality: PlaybackQuality;
  subtitleLang: string;
  autoSkipSponsor: boolean;
  enabledSponsorCategories: Record<SponsorCategory, boolean>;
  audioMode: boolean;
  volume: number;
}

export type ActiveView = 'home' | 'music' | 'watch' | 'queue' | 'library' | 'history';

export const SPONSOR_CATEGORY_LABELS: Record<SponsorCategory, string> = {
  sponsor: 'Sponsor',
  intro: 'Intro',
  outro: 'Outro',
  interaction: 'Subscribe Reminder',
  selfpromo: 'Self-Promotion',
};

export const SPONSOR_CATEGORY_COLORS: Record<SponsorCategory, string> = {
  sponsor: '#A52A2A',
  intro: '#38BDF8',
  outro: '#6366F1',
  interaction: '#F59E0B',
  selfpromo: '#10B981',
};

export const VIDEO_CATEGORIES: VideoCategory[] = [
  'All',
  'Music',
  'Podcasts',
  'Gaming',
  'Technology',
  'News',
  'Sports',
  'Comedy',
  'Documentaries',
  'Education',
  'Science',
  'Travel',
  'Food',
  'Fitness',
  'Movies',
  'Animation',
  'Design',
  'Business',
  'History',
  'Culinary',
];

export const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export const PLAYBACK_QUALITIES: Array<{ id: PlaybackQuality; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'hd2160', label: '2160p (4K)' },
  { id: 'hd1440', label: '1440p (2K)' },
  { id: 'hd1080', label: '1080p HD' },
  { id: 'hd720', label: '720p HD' },
  { id: 'large', label: '480p' },
  { id: 'medium', label: '360p' },
  { id: 'small', label: '240p' },
];

export const SUBTITLE_LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'off', label: 'Off' },
  { code: 'auto', label: 'Auto (Default)' },
  { code: 'en', label: 'English' },
  { code: 'id', label: 'Indonesian' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
];
