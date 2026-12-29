import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Loader2, Mic2 } from 'lucide-react';
import type { VideoItem } from '../types/video';
import {
  findActiveLyricIndex,
  formatDuration,
  type LyricLine,
} from '../utils/youtube';

interface LyricsState {
  loading: boolean;
  lines: LyricLine[];
  synced: boolean;
  source: 'lrclib' | 'youtube' | 'lyricsovh' | 'none';
  matchedTrack?: string;
  unavailableReason?: string;
  availableLanguages: Array<{ code: string; name: string }>;
}

interface LyricsPanelProps {
  track: VideoItem;
  currentTime: number;
  onSeek: (seconds: number) => void;
  active?: boolean;
  showGoogleLink?: boolean;
  className?: string;
}

export function LyricsPanel({
  track,
  currentTime,
  onSeek,
  active = true,
  showGoogleLink = true,
  className = '',
}: LyricsPanelProps) {
  const [selectedLang, setSelectedLang] = useState<string>(
    track.mediaFormat === 'podcast' ? 'en' : 'original'
  );
  const [captionLanguages, setCaptionLanguages] = useState<Array<{ code: string; name: string }>>([]);
  const [canTranslate, setCanTranslate] = useState<boolean>(true);
  const [lyrics, setLyrics] = useState<LyricsState & { translated?: boolean }>({
    loading: false,
    lines: [],
    synced: false,
    source: 'none',
    availableLanguages: [],
  });
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  // Reset selected language cleanly when track changes
  useEffect(() => {
    setSelectedLang(track.mediaFormat === 'podcast' ? 'en' : 'original');
    setCaptionLanguages([]);
  }, [track.id, track.mediaFormat]);

  // Discover real YouTube caption languages for this specific track/video
  useEffect(() => {
    if (!active || !track.id) return;
    let cancelled = false;
    fetch(`/api/captions-info?videoId=${encodeURIComponent(track.id)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.availableLanguages)) {
          setCaptionLanguages(data.availableLanguages);
        }
        if (typeof data.canTranslate === 'boolean') {
          setCanTranslate(data.canTranslate);
        }
      })
      .catch(() => {
        // Keep silent fallback
      });
    return () => {
      cancelled = true;
    };
  }, [track.id, active]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setLyrics((prev) => ({ ...prev, loading: true, unavailableReason: undefined }));

    const isOriginal = selectedLang === 'original';
    const params = new URLSearchParams({
      videoId: track.id,
      title: track.title,
      artist: track.channel,
      lang: isOriginal ? 'en' : selectedLang,
    });
    if (!isOriginal || track.mediaFormat === 'podcast') {
      params.set('source', 'youtube');
    }

    fetch(`/api/lyrics?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (!data || !Array.isArray(data.lines)) {
          setLyrics({
            loading: false,
            lines: [],
            synced: false,
            source: 'none',
            availableLanguages: [],
            unavailableReason: 'Could not load lyrics or subtitles for this track right now.',
          });
          return;
        }
        setLyrics({
          loading: false,
          lines: data.lines as LyricLine[],
          synced: Boolean(data.synced),
          translated: Boolean(data.translated),
          source: (data.source as 'lrclib' | 'youtube' | 'lyricsovh' | 'none') ?? 'none',
          matchedTrack: typeof data.matchedTrack === 'string' ? data.matchedTrack : undefined,
          unavailableReason:
            typeof data.unavailableReason === 'string' ? data.unavailableReason : undefined,
          availableLanguages: Array.isArray(data.availableLanguages)
            ? data.availableLanguages
            : [],
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLyrics({
            loading: false,
            lines: [],
            synced: false,
            source: 'none',
            availableLanguages: [],
            unavailableReason: 'Could not reach lyrics service right now.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [track.id, track.title, track.channel, track.mediaFormat, active, selectedLang]);

  const languageOptions = useMemo(() => {
    const merged = [...captionLanguages, ...lyrics.availableLanguages];
    const seen = new Set<string>();
    const options: Array<{ code: string; name: string }> = [
      { code: 'original', name: 'Original Lyrics' },
    ];
    seen.add('original');

    // Always prioritize English & Indonesian if captions exist or translation is available
    const hasCaptions = merged.length > 0;
    const findMatch = (prefix: string) =>
      merged.find((l) => l.code.toLowerCase() === prefix) ??
      merged.find((l) => l.code.toLowerCase().startsWith(`${prefix}-`));

    if (hasCaptions || canTranslate) {
      const enMatch = findMatch('en');
      const enCode = enMatch?.code ?? 'en';
      if (!seen.has(enCode.toLowerCase())) {
        options.push({ code: enCode, name: 'English' });
        seen.add(enCode.toLowerCase());
      }

      const idMatch = findMatch('id');
      const idCode = idMatch?.code ?? 'id';
      if (!seen.has(idCode.toLowerCase())) {
        options.push({ code: idCode, name: 'Indonesian' });
        seen.add(idCode.toLowerCase());
      }
    }

    for (const lang of merged) {
      const lc = lang.code.toLowerCase();
      if (seen.has(lc)) continue;
      seen.add(lc);
      options.push(lang);
    }

    return options;
  }, [captionLanguages, lyrics.availableLanguages, canTranslate]);

  const activeLyricIdx = useMemo(() => {
    if (!lyrics.synced) return -1;
    return findActiveLyricIndex(lyrics.lines, currentTime);
  }, [lyrics.synced, lyrics.lines, currentTime]);

  useEffect(() => {
    if (!active || activeLyricIdx < 0) return;
    const container = scrollContainerRef.current;
    const lineEl = activeLineRef.current;
    if (!container || !lineEl) return;
    // Scroll ONLY the internal lyrics panel — never jump the outer page window
    const targetTop =
      lineEl.offsetTop - container.clientHeight / 2 + lineEl.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  }, [activeLyricIdx, active]);

  const selectedLangLabel =
    languageOptions.find((l) => l.code === selectedLang)?.name ?? selectedLang.toUpperCase();

  return (
    <div className={`flex flex-col min-h-0 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#6E6E73]">
          {lyrics.loading
            ? 'Loading...'
            : lyrics.lines.length > 0 && selectedLang !== 'original' && lyrics.translated
            ? `Translated · ${selectedLangLabel}`
            : lyrics.lines.length > 0 && selectedLang !== 'original' && lyrics.source === 'youtube'
            ? `Subtitles · ${selectedLangLabel}`
            : lyrics.lines.length > 0 && selectedLang !== 'original'
            ? `Original shown (${selectedLangLabel} unavailable)`
            : ''}
        </p>
        <div className="flex items-center gap-1.5 ml-auto">
          <select
            aria-label="Lyrics language"
            value={selectedLang}
            onChange={(e) => setSelectedLang(e.target.value)}
            className="max-w-[160px] rounded-lg border border-black/[0.1] bg-[#F5F5F7] px-2 py-1 text-[11px] font-medium text-[#1D1D1F] focus:outline-none cursor-pointer"
          >
            {languageOptions.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
          {showGoogleLink && (
            <a
              href={`https://www.google.com/search?q=${encodeURIComponent(
                `${track.title} ${track.channel} lyrics`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-black/[0.1] bg-white px-2 py-1 text-[11px] font-medium text-[#1D1D1F] hover:border-[#A52A2A] hover:text-[#A52A2A] transition-colors"
            >
              <span>Google</span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      <div ref={scrollContainerRef} className="relative flex-1 overflow-y-auto pr-1.5">
        {lyrics.loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#6E6E73]">
            <Loader2 className="h-4 w-4 animate-spin text-[#A52A2A]" aria-hidden="true" />
            <span>Loading lyrics...</span>
          </div>
        ) : lyrics.lines.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Mic2 className="mx-auto h-7 w-7 text-[#C7C7CC]" aria-hidden="true" />
            <p className="text-xs text-[#6E6E73]">
              {lyrics.unavailableReason || 'No lyrics or subtitles found for this track.'}
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {lyrics.lines.map((line, idx) => {
              const isActiveLine = idx === activeLyricIdx;
              const canSeek = lyrics.synced && line.start >= 0;
              return canSeek ? (
                <button
                  key={`${idx}-${line.start}`}
                  ref={isActiveLine ? activeLineRef : undefined}
                  type="button"
                  onClick={() => onSeek(line.start)}
                  className={`flex w-full items-baseline gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    isActiveLine
                      ? 'bg-[#FAF1F1] text-[#A52A2A] font-bold'
                      : 'text-[#48484A] hover:bg-black/[0.04] hover:text-[#1D1D1F]'
                  }`}
                >
                  <span className="w-10 shrink-0 font-mono text-[11px] tabular-nums text-[#86868B]">
                    {formatDuration(line.start)}
                  </span>
                  <span className="text-sm sm:text-[15px] leading-relaxed">{line.text}</span>
                </button>
              ) : (
                <p
                  key={idx}
                  className="px-2.5 py-1 text-sm sm:text-[15px] leading-relaxed text-[#48484A]"
                >
                  {line.text}
                </p>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
