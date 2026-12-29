import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNoCookieEmbedUrl,
  detectPlaylistUrl,
  extractYouTubeId,
  filterVideos,
  findActiveLyricIndex,
  findActiveSponsorSegment,
  formatDuration,
  getSafeThumbnailUrl,
  isShortUrl,
  isShortVideo,
  parseBatchYouTubeLinks,
  parseIsoDurationSeconds,
  parseLrcLyrics,
  parseStartSeconds,
  parseViewCount,
  reorderArray,
  sortVideos,
} from './youtube';
import type { SponsorSegment, VideoItem } from '../types/video';

test('extractYouTubeId parses valid non-Short URLs and strictly rejects Shorts', () => {
  assert.equal(extractYouTubeId('aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(extractYouTubeId('https://www.youtube.com/watch?v=aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(extractYouTubeId('https://youtu.be/eRsGyueVLvQ?si=abc123'), 'eRsGyueVLvQ');
  assert.equal(extractYouTubeId('https://www.youtube.com/embed/R6MlUcmOul8'), 'R6MlUcmOul8');
  assert.equal(extractYouTubeId('https://music.youtube.com/watch?v=5qap5aO4i9A'), '5qap5aO4i9A');
  assert.equal(extractYouTubeId('youtube.com/live/jfKfPfyJRdk'), 'jfKfPfyJRdk');
  // Shorts MUST be rejected
  assert.equal(extractYouTubeId('https://www.youtube.com/shorts/jfKfPfyJRdk'), null);
  assert.equal(isShortUrl('https://youtube.com/shorts/abc123DEF45'), true);
  assert.equal(isShortUrl('https://www.youtube.com/watch?v=aqz-KE-bpKQ'), false);
});

test('extractYouTubeId rejects non-YouTube domains and malformed inputs', () => {
  assert.equal(extractYouTubeId(''), null);
  assert.equal(extractYouTubeId('https://example.com/watch?v=aqz-KE-bpKQ'), null);
  assert.equal(extractYouTubeId('javascript:alert(1)'), null);
  assert.equal(extractYouTubeId('https://youtube.com/watch?v=tooShort'), null);
  assert.equal(extractYouTubeId('not a youtube link'), null);
});

test('parseBatchYouTubeLinks extracts deduplicated links, blocks Shorts, and flags invalid entries', () => {
  const input = [
    'https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=30',
    'https://youtu.be/eRsGyueVLvQ',
    'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    'https://www.youtube.com/shorts/jfKfPfyJRdk',
    'https://example.com/not-youtube',
  ].join('\n');

  const result = parseBatchYouTubeLinks(input);
  assert.equal(result.valid.length, 2);
  assert.equal(result.valid[0].videoId, 'aqz-KE-bpKQ');
  assert.equal(result.valid[0].startSeconds, 30);
  assert.equal(result.valid[1].videoId, 'eRsGyueVLvQ');
  assert.equal(result.duplicatesSkipped, 1);
  assert.equal(result.shortsBlocked.length, 1);
  assert.equal(result.invalid.length, 1);
});

test('parseIsoDurationSeconds and isShortVideo exclude short clips and #shorts titles', () => {
  assert.equal(parseIsoDurationSeconds('PT4M13S'), 253);
  assert.equal(parseIsoDurationSeconds('PT1H2M10S'), 3730);
  assert.equal(parseIsoDurationSeconds('PT45S'), 45);
  assert.equal(isShortVideo({ title: 'Quick tip', durationSeconds: 50 }), true);
  assert.equal(isShortVideo({ title: 'Amazing clip #Shorts', duration: '2:15' }), true);
  assert.equal(isShortVideo({ title: 'Lofi Beats', duration: 'LIVE' }), false);
  assert.equal(isShortVideo({ title: 'Deep Focus Piano', duration: '1:12:00', durationSeconds: 4320 }), false);
});

test('parseStartSeconds handles numeric and h/m/s formats', () => {
  assert.equal(parseStartSeconds('https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=95'), 95);
  assert.equal(parseStartSeconds('https://youtu.be/aqz-KE-bpKQ?t=1m30s'), 90);
  assert.equal(parseStartSeconds('https://youtu.be/aqz-KE-bpKQ?t=1h2m3s'), 3723);
  assert.equal(parseStartSeconds('https://www.youtube.com/embed/aqz-KE-bpKQ?start=42'), 42);
  assert.equal(parseStartSeconds('https://youtu.be/aqz-KE-bpKQ'), 0);
});

test('buildNoCookieEmbedUrl constructs privacy-enhanced youtube-nocookie URL', () => {
  const url = buildNoCookieEmbedUrl('aqz-KE-bpKQ', {
    autoplay: true,
    loop: true,
    startSeconds: 30,
    subtitleLang: 'id',
    quality: 'hd1080',
  });

  assert.ok(url.startsWith('https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?'));
  assert.ok(url.includes('rel=0'));
  assert.ok(url.includes('start=30'));
  assert.ok(url.includes('loop=1'));
  assert.ok(url.includes('playlist=aqz-KE-bpKQ'));
  assert.ok(url.includes('cc_load_policy=1'));
  assert.ok(url.includes('cc_lang_pref=id'));
  assert.ok(url.includes('vq=hd1080'));
  assert.throws(() => buildNoCookieEmbedUrl('invalid-id'));

  const autoSubUrl = buildNoCookieEmbedUrl('aqz-KE-bpKQ', { subtitleLang: 'off', quality: 'auto' });
  assert.ok(!autoSubUrl.includes('cc_load_policy=1'));
  assert.ok(!autoSubUrl.includes('vq='));
});

test('formatDuration formats seconds accurately into mm:ss and hh:mm:ss', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(3661), '1:01:01');
  assert.equal(formatDuration(-10), '0:00');
});

test('findActiveSponsorSegment returns enabled matching segment and ignores disabled ones', () => {
  const segments: SponsorSegment[] = [
    { uuid: 's1', category: 'intro', segment: [0, 15], videoDuration: 600 },
    { uuid: 's2', category: 'sponsor', segment: [120, 180], videoDuration: 600 },
  ];

  const enabled = {
    sponsor: true,
    intro: false,
    outro: true,
    interaction: true,
    selfpromo: false,
  };

  assert.equal(findActiveSponsorSegment(5, segments, enabled), null);
  assert.equal(findActiveSponsorSegment(140, segments, enabled)?.uuid, 's2');
  assert.equal(findActiveSponsorSegment(179.8, segments, enabled), null);
  assert.equal(findActiveSponsorSegment(250, segments, enabled), null);
});

test('filterVideos filters by category, query, and strips Shorts automatically', () => {
  const sample: VideoItem[] = [
    {
      id: '11111111111',
      title: 'Coffee Brewing Guide',
      channel: 'Brew Lab',
      duration: '12:10',
      category: 'Culinary',
      thumbnail: '/src/assets/images/test.jpg',
    },
    {
      id: '22222222222',
      title: 'Deep Ocean Documentary',
      channel: 'Blue Planet',
      duration: '24:00',
      category: 'Documentaries',
      thumbnail: '/src/assets/images/test.jpg',
    },
    {
      id: '33333333333',
      title: 'Tiny Espresso #shorts',
      channel: 'Brew Lab',
      duration: '0:42',
      durationSeconds: 42,
      category: 'Culinary',
      thumbnail: '/src/assets/images/test.jpg',
    },
  ];

  assert.equal(filterVideos(sample, 'All', '').length, 2);
  assert.equal(filterVideos(sample, 'Culinary', '').length, 1);
  assert.equal(filterVideos(sample, 'All', 'deep ocean').length, 1);
  assert.equal(filterVideos(sample, 'Music', 'coffee').length, 0);
});

test('getSafeThumbnailUrl allows relative asset and https URLs only', () => {
  assert.equal(getSafeThumbnailUrl('/src/assets/images/thumb.jpg'), '/src/assets/images/thumb.jpg');
  assert.equal(getSafeThumbnailUrl('https://i.ytimg.com/vi/aqz-KE-bpKQ/mqdefault.jpg'), 'https://i.ytimg.com/vi/aqz-KE-bpKQ/mqdefault.jpg');
  assert.equal(getSafeThumbnailUrl('javascript:alert(1)'), '');
  assert.equal(getSafeThumbnailUrl('data:text/html,<script>'), '');
});

test('reorderArray moves elements immutably', () => {
  const initial = ['a', 'b', 'c', 'd'];
  const moved = reorderArray(initial, 0, 2);
  assert.deepEqual(moved, ['b', 'c', 'a', 'd']);
  assert.deepEqual(initial, ['a', 'b', 'c', 'd']);
  assert.deepEqual(reorderArray(initial, -1, 2), initial);
});

test('detectPlaylistUrl recognizes YouTube and Spotify playlists/albums and rejects private lists', () => {
  const ytPl = detectPlaylistUrl('https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf');
  assert.equal(ytPl?.platform, 'youtube');
  assert.equal(ytPl?.id, 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf');

  const ytWatchList = detectPlaylistUrl('https://music.youtube.com/watch?v=aqz-KE-bpKQ&list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf');
  assert.equal(ytWatchList?.platform, 'youtube');

  assert.equal(detectPlaylistUrl('https://www.youtube.com/playlist?list=WL'), null);
  assert.equal(detectPlaylistUrl('https://www.youtube.com/playlist?list=LL'), null);

  const spPl = detectPlaylistUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc');
  assert.equal(spPl?.platform, 'spotify');
  assert.equal(spPl?.entityType, 'playlist');
  assert.equal(spPl?.id, '37i9dQZF1DXcBWIGoYBM5M');

  const spIntlAlbum = detectPlaylistUrl('https://open.spotify.com/intl-id/album/4aawyAB9vmqN3uQ7FjRGTy');
  assert.equal(spIntlAlbum?.platform, 'spotify');
  assert.equal(spIntlAlbum?.entityType, 'album');
  assert.equal(spIntlAlbum?.id, '4aawyAB9vmqN3uQ7FjRGTy');

  assert.equal(detectPlaylistUrl('https://example.com/playlist/123456789012345'), null);
  assert.equal(detectPlaylistUrl('https://open.spotify.com/track/3h5T5JypYU7huFiVYhv1dr'), null);
});

test('parseBatchYouTubeLinks separates playlist URLs from individual videos cleanly', () => {
  const mixed = [
    'https://youtu.be/aqz-KE-bpKQ',
    'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf',
    'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    'https://www.youtube.com/shorts/jfKfPfyJRdk',
  ].join('\n');

  const result = parseBatchYouTubeLinks(mixed);
  assert.equal(result.valid.length, 1);
  assert.equal(result.playlists.length, 2);
  assert.equal(result.shortsBlocked.length, 1);
  assert.equal(result.invalid.length, 0);
});

test('parseLrcLyrics parses synced timestamps and findActiveLyricIndex tracks playback time', () => {
  const sample = [
    '[00:10.50] First line',
    '[00:15.00] Second line',
    '[00:22.25] ',
    '[00:25.00] Third line',
  ].join('\n');

  const parsed = parseLrcLyrics(sample);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].text, 'First line');
  assert.equal(parsed[0].start, 10.5);
  assert.equal(parsed[0].duration, 4.5);
  assert.equal(findActiveLyricIndex(parsed, 5), -1);
  assert.equal(findActiveLyricIndex(parsed, 12), 0);
  assert.equal(findActiveLyricIndex(parsed, 18), 1);
  assert.equal(findActiveLyricIndex(parsed, 30), 2);
});

test('parseViewCount and sortVideos order videos by views, duration, and title', () => {
  assert.equal(parseViewCount('4.2M views'), 4_200_000);
  assert.equal(parseViewCount('695K'), 695_000);
  assert.equal(parseViewCount('12,340 views'), 12_340);
  assert.equal(parseViewCount(''), 0);

  const items: VideoItem[] = [
    { id: '11111111111', title: 'Zebra Talk', channel: 'C', duration: '10:00', durationSeconds: 600, views: '500K views', category: 'Podcasts', thumbnail: '' },
    { id: '22222222222', title: 'Alpha Doc', channel: 'A', duration: '1:00:00', durationSeconds: 3600, views: '4M views', category: 'Documentaries', thumbnail: '' },
    { id: '33333333333', title: 'Middle Music', channel: 'B', duration: '4:00', durationSeconds: 240, views: '1.2M views', category: 'Music', thumbnail: '' },
  ];

  assert.deepEqual(sortVideos(items, 'views').map((v) => v.id), ['22222222222', '33333333333', '11111111111']);
  assert.deepEqual(sortVideos(items, 'longest').map((v) => v.id), ['22222222222', '11111111111', '33333333333']);
  assert.deepEqual(sortVideos(items, 'shortest').map((v) => v.id), ['33333333333', '11111111111', '22222222222']);
  assert.deepEqual(sortVideos(items, 'title').map((v) => v.id), ['22222222222', '33333333333', '11111111111']);
  assert.deepEqual(sortVideos(items, 'default').map((v) => v.id), ['11111111111', '22222222222', '33333333333']);
});
