import { readCaptionTracks } from '../core/playerResponse';

/**
 * 페이지 세계(MAIN world)에서 도는 유일한 코드.
 * 격리 세계의 콘텐츠 스크립트가 볼 수 없는 window.ytInitialPlayerResponse를 읽어 넘긴다.
 */
const REQUEST = 'yst-request-tracks';
const REPLY = 'yst-tracks';

interface PlayerHost {
  ytInitialPlayerResponse?: unknown;
}

function videoIdOf(playerResponse: unknown): string | null {
  if (typeof playerResponse !== 'object' || playerResponse === null) return null;
  const details = (playerResponse as Record<string, unknown>)['videoDetails'];
  if (typeof details !== 'object' || details === null) return null;
  const id = (details as Record<string, unknown>)['videoId'];
  return typeof id === 'string' ? id : null;
}

window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== window) return;
  const data = event.data as Record<string, unknown> | null;
  if (data === null || typeof data !== 'object') return;
  if (data['source'] !== 'yst-content' || data['type'] !== REQUEST) return;

  const playerResponse = (window as PlayerHost).ytInitialPlayerResponse ?? null;
  window.postMessage(
    {
      source: 'yst-main',
      type: REPLY,
      requestId: data['requestId'],
      videoId: videoIdOf(playerResponse),
      tracks: readCaptionTracks(playerResponse),
    },
    '*',
  );
});
