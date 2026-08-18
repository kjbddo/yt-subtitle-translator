import type { CaptionTrack } from './types';

export type TrackChoice =
  | { kind: 'ok'; track: CaptionTrack }
  | { kind: 'none' }
  | { kind: 'already-target' };

/** 'en-US' 같은 코드를 'en'으로 줄여 비교용으로 만든다. */
export function baseLang(code: string): string {
  const head = code.split('-')[0] ?? code;
  return head.toLowerCase();
}

/**
 * 번역할 자막 트랙을 하나 고른다.
 * 수동 자막을 자동 생성 자막보다, 같은 등급이면 영어를 먼저 고른다.
 */
export function pickCaptionTrack(tracks: CaptionTrack[], targetLang: string): TrackChoice {
  if (tracks.length === 0) return { kind: 'none' };

  const target = baseLang(targetLang);
  const foreign = tracks.filter((t) => baseLang(t.languageCode) !== target);
  if (foreign.length === 0) return { kind: 'already-target' };

  const ranked = [...foreign].sort((a, b) => score(a) - score(b));
  const best = ranked[0];
  return best === undefined ? { kind: 'none' } : { kind: 'ok', track: best };
}

function score(track: CaptionTrack): number {
  const auto = track.kind === 'asr' ? 2 : 0;
  const english = baseLang(track.languageCode) === 'en' ? 0 : 1;
  return auto + english;
}

/** 캐시 키에 쓸 트랙 식별자. 같은 언어라도 자동 생성 자막은 따로 본다. */
export function trackIdOf(track: CaptionTrack): string {
  return track.kind === 'asr' ? `${track.languageCode}.asr` : track.languageCode;
}
