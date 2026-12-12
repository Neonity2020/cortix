import { describe, expect, it } from 'vitest';
import {
  YOUTUBE_TYPE_ID,
  YOUTUBE_URL_PROP_ID,
  buildYouTubeEmbedUrl,
  extractYouTubeVideoId,
  findYouTubeUrlInObject,
  formatVideoTimestamp,
  parseYouTubeTimestamp,
  parseYouTubeUrl,
} from '../youtube';
import type { ObjectTypeSchema, SpaceObject } from '../types/schema';

describe('youtube helpers', () => {
  it('extracts video IDs across standard, short, shorts, embed, live, and mobile URLs', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=aircAruvnKk')).toBe(
      'aircAruvnKk',
    );
    expect(extractYouTubeVideoId('https://youtu.be/PUv66718DII?si=abc123')).toBe(
      'PUv66718DII',
    );
    expect(extractYouTubeVideoId('youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/abcdefghijk')).toBe(
      'abcdefghijk',
    );
    expect(extractYouTubeVideoId('https://www.youtube.com/embed/aircAruvnKk')).toBe(
      'aircAruvnKk',
    );
    expect(extractYouTubeVideoId('https://www.youtube.com/live/aircAruvnKk?feature=share')).toBe(
      'aircAruvnKk',
    );
    expect(extractYouTubeVideoId('https://m.youtube.com/watch?v=aircAruvnKk&list=PL123')).toBe(
      'aircAruvnKk',
    );
    expect(extractYouTubeVideoId('https://www.youtube-nocookie.com/embed/aircAruvnKk')).toBe(
      'aircAruvnKk',
    );
  });

  it('rejects non-YouTube URLs, unsafe schemes, and malformed IDs', () => {
    expect(extractYouTubeVideoId('javascript:alert(1)')).toBeNull();
    expect(extractYouTubeVideoId('https://evil-youtube.com/watch?v=aircAruvnKk')).toBeNull();
    expect(extractYouTubeVideoId('https://vimeo.com/123456789')).toBeNull();
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=too_short')).toBeNull();
    expect(extractYouTubeVideoId('https://www.youtube.com/@3blue1brown')).toBeNull();
    expect(extractYouTubeVideoId('')).toBeNull();
    expect(extractYouTubeVideoId(null)).toBeNull();
  });

  it('parses timestamps from query parameters and hash fragments', () => {
    expect(parseYouTubeTimestamp('95')).toBe(95);
    expect(parseYouTubeTimestamp('95s')).toBe(95);
    expect(parseYouTubeTimestamp('1m35s')).toBe(95);
    expect(parseYouTubeTimestamp('1h2m3s')).toBe(3723);
    expect(parseYouTubeTimestamp('0')).toBeUndefined();
    expect(parseYouTubeTimestamp('invalid')).toBeUndefined();

    const withQuery = parseYouTubeUrl('https://www.youtube.com/watch?v=aircAruvnKk&t=1m35s');
    expect(withQuery).toEqual({
      videoId: 'aircAruvnKk',
      startSeconds: 95,
      canonicalUrl: 'https://www.youtube.com/watch?v=aircAruvnKk&t=95s',
      embedUrl: 'https://www.youtube-nocookie.com/embed/aircAruvnKk?rel=0&start=95',
      thumbnailUrl: 'https://i.ytimg.com/vi/aircAruvnKk/hqdefault.jpg',
      highResThumbnailUrl: 'https://i.ytimg.com/vi/aircAruvnKk/maxresdefault.jpg',
    });

    const withStart = parseYouTubeUrl('https://www.youtube.com/embed/aircAruvnKk?start=120');
    expect(withStart?.startSeconds).toBe(120);

    const withHash = parseYouTubeUrl('https://www.youtube.com/watch?v=aircAruvnKk#t=1h2m3s');
    expect(withHash?.startSeconds).toBe(3723);
  });

  it('builds privacy-enhanced embed URLs with optional start and autoplay', () => {
    expect(buildYouTubeEmbedUrl('aircAruvnKk')).toBe(
      'https://www.youtube-nocookie.com/embed/aircAruvnKk?rel=0',
    );
    expect(buildYouTubeEmbedUrl('aircAruvnKk', { startSeconds: 42, autoplay: true })).toBe(
      'https://www.youtube-nocookie.com/embed/aircAruvnKk?rel=0&start=42&autoplay=1',
    );
  });

  it('finds YouTube URLs on SpaceObjects via built-in or custom url properties', () => {
    const schema: ObjectTypeSchema = {
      id: YOUTUBE_TYPE_ID,
      spaceId: 'space_default',
      name: 'YouTube',
      pluralName: 'YouTube',
      icon: 'Youtube',
      color: '#DC2626',
      properties: [
        { id: YOUTUBE_URL_PROP_ID, name: 'Video URL', type: 'url', config: {} },
        { id: 'prop_extra_url', name: 'Mirror', type: 'url', config: {} },
      ],
      createdAt: 1,
      updatedAt: 1,
    };

    const primaryObj: SpaceObject = {
      id: 'obj_1',
      spaceId: 'space_default',
      typeId: YOUTUBE_TYPE_ID,
      title: 'Test',
      properties: {
        [YOUTUBE_URL_PROP_ID]: 'https://youtu.be/aircAruvnKk',
        prop_extra_url: 'https://youtu.be/PUv66718DII',
      },
      plainBody: '',
      isArchived: false,
      createdAt: 1,
      updatedAt: 1,
    };
    expect(findYouTubeUrlInObject(schema, primaryObj)?.videoId).toBe('aircAruvnKk');

    const fallbackObj: SpaceObject = {
      ...primaryObj,
      properties: {
        [YOUTUBE_URL_PROP_ID]: 'https://example.com/not-youtube',
        prop_extra_url: 'https://youtu.be/PUv66718DII',
      },
    };
    expect(findYouTubeUrlInObject(schema, fallbackObj)?.videoId).toBe('PUv66718DII');
  });

  it('formats video timestamps into M:SS or H:MM:SS', () => {
    expect(formatVideoTimestamp(5)).toBe('0:05');
    expect(formatVideoTimestamp(95)).toBe('1:35');
    expect(formatVideoTimestamp(3723)).toBe('1:02:03');
  });
});
