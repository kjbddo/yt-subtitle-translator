import type { CaptionTrack } from './types';

const MARKER = 'ytInitialPlayerResponse';

/**
 * 유튜브 watch 페이지 HTML에서 ytInitialPlayerResponse JSON을 뽑는다.
 * 문자열 안의 중괄호·이스케이프를 감안해 균형이 맞는 지점까지 잘라낸다.
 */
export function extractPlayerResponse(html: string): unknown | null {
  let from = 0;
  for (;;) {
    const marker = html.indexOf(MARKER, from);
    if (marker === -1) return null;
    from = marker + MARKER.length;

    const open = html.indexOf('{', from);
    if (open === -1) return null;

    const json = sliceBalancedObject(html, open);
    if (json !== null) {
      try {
        return JSON.parse(json) as unknown;
      } catch {
        // 이 위치는 진짜 선언이 아니었을 수 있으니 다음 후보를 본다.
      }
    }
  }
}

function sliceBalancedObject(text: string, open: number): string | null {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];

    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }

    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(open, i + 1);
    }
  }
  return null;
}

/** playerResponse에서 자막 트랙 목록을 꺼내 정규화한다. */
export function readCaptionTracks(playerResponse: unknown): CaptionTrack[] {
  const raw = dig(playerResponse, ['captions', 'playerCaptionsTracklistRenderer', 'captionTracks']);
  if (!Array.isArray(raw)) return [];

  const tracks: CaptionTrack[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const baseUrl = item['baseUrl'];
    const languageCode = item['languageCode'];
    if (typeof baseUrl !== 'string' || typeof languageCode !== 'string') continue;

    const track: CaptionTrack = { baseUrl, languageCode };
    if (typeof item['kind'] === 'string') track.kind = item['kind'];
    const name = readName(item['name']);
    if (name !== null) track.name = name;
    tracks.push(track);
  }
  return tracks;
}

function readName(value: unknown): string | null {
  if (!isRecord(value)) return null;
  if (typeof value['simpleText'] === 'string') return value['simpleText'];
  const runs = value['runs'];
  if (Array.isArray(runs)) {
    const text = runs
      .map((run) => (isRecord(run) && typeof run['text'] === 'string' ? run['text'] : ''))
      .join('');
    if (text !== '') return text;
  }
  return null;
}

function dig(value: unknown, path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
