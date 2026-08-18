import { findActiveBlock } from '../core/activeBlock';
import { extractPlayerResponse, readCaptionTracks } from '../core/playerResponse';
import { normalizePrefs } from '../core/prefs';
import type { TranslateRequest, TranslateResponse } from '../core/translateService';
import { DEFAULT_PREFS, type CaptionTrack, type Prefs, type TranslatedBlock } from '../core/types';
import { createOverlay, type Overlay } from './overlay';
import { runPipeline } from './pipeline';

const PLAYER_SELECTOR = '.html5-video-player';
const TRACKS_TIMEOUT_MS = 1200;
const PLAYER_WAIT_MS = 20000;

let controller: AbortController | null = null;
let overlay: Overlay | null = null;
let blocks: TranslatedBlock[] = [];
let activeIndex = -1;
let frame: number | null = null;
let prefs: Prefs = DEFAULT_PREFS;
let lastUrl = location.href;

function currentVideoId(): string | null {
  if (location.pathname !== '/watch') return null;
  return new URLSearchParams(location.search).get('v');
}

async function loadPrefs(): Promise<Prefs> {
  try {
    const stored = await chrome.storage.sync.get('prefs');
    return normalizePrefs(stored['prefs']);
  } catch {
    return DEFAULT_PREFS;
  }
}

/** MAIN world 스크립트에 자막 트랙을 물어본다. 응답이 없으면 null. */
function askMainWorld(videoId: string): Promise<CaptionTrack[] | null> {
  return new Promise((resolve) => {
    const requestId = `${Date.now()}-${Math.random()}`;
    let done = false;

    const finish = (value: CaptionTrack[] | null) => {
      if (done) return;
      done = true;
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      resolve(value);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as Record<string, unknown> | null;
      if (data === null || typeof data !== 'object') return;
      if (data['source'] !== 'yst-main' || data['requestId'] !== requestId) return;
      // 유튜브는 SPA라 앞 영상의 값이 남아 있을 수 있다. 영상이 다르면 버린다.
      if (data['videoId'] !== videoId) finish(null);
      else finish(Array.isArray(data['tracks']) ? (data['tracks'] as CaptionTrack[]) : []);
    };

    const timer = setTimeout(() => finish(null), TRACKS_TIMEOUT_MS);
    window.addEventListener('message', onMessage);
    window.postMessage({ source: 'yst-content', type: 'yst-request-tracks', requestId }, '*');
  });
}

/** MAIN world가 실패하면 watch 페이지 HTML을 다시 받아 자막 트랙을 뽑는다. */
async function fetchTracksFromHtml(videoId: string, signal: AbortSignal): Promise<CaptionTrack[]> {
  const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
    signal,
    credentials: 'include',
  });
  if (!response.ok) throw new Error(`watch 페이지 요청 실패: HTTP ${response.status}`);
  return readCaptionTracks(extractPlayerResponse(await response.text()));
}

async function waitForPlayer(signal: AbortSignal): Promise<HTMLElement | null> {
  const deadline = Date.now() + PLAYER_WAIT_MS;
  for (;;) {
    if (signal.aborted) return null;
    const player = document.querySelector<HTMLElement>(PLAYER_SELECTOR);
    if (player !== null && player.querySelector('video') !== null) return player;
    if (Date.now() > deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

function stop(): void {
  controller?.abort();
  controller = null;
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
  overlay?.destroy();
  overlay = null;
  blocks = [];
  activeIndex = -1;
}

function startLoop(player: HTMLElement): void {
  const video = player.querySelector('video');
  if (video === null || overlay === null) return;

  const tick = () => {
    frame = requestAnimationFrame(tick);
    if (overlay === null) return;
    const index = findActiveBlock(blocks, video.currentTime);
    if (index === activeIndex) return;
    activeIndex = index;
    const block = index === -1 ? undefined : blocks[index];
    overlay.setText(block?.translated ?? null);
  };
  frame = requestAnimationFrame(tick);
}

async function start(): Promise<void> {
  stop();

  const videoId = currentVideoId();
  if (videoId === null) return;

  prefs = await loadPrefs();
  if (!prefs.enabled) return;

  const runController = new AbortController();
  controller = runController;
  const { signal } = runController;

  const player = await waitForPlayer(signal);
  if (player === null || signal.aborted) return;

  const view = createOverlay(document);
  view.mount(player);
  view.applyPrefs(prefs);
  overlay = view;

  const result = await runPipeline({
    videoId,
    prefs,
    signal,
    setBadge: (text) => view.setBadge(text),
    getTracks: async (abort) => {
      const fromPage = await askMainWorld(videoId);
      if (fromPage !== null && fromPage.length > 0) return fromPage;
      return fetchTracksFromHtml(videoId, abort);
    },
    fetchTimedText: async (url, abort) => {
      const response = await fetch(url, { signal: abort, credentials: 'include' });
      if (!response.ok) throw new Error(`자막 요청 실패: HTTP ${response.status}`);
      const text = await response.text();
      if (text.trim() === '') throw new Error('자막 응답이 비어 있습니다');
      return JSON.parse(text) as unknown;
    },
    requestTranslation: async (request: TranslateRequest) =>
      (await chrome.runtime.sendMessage(request)) as TranslateResponse,
  });

  if (signal.aborted || overlay !== view) return;
  if (result.kind === 'ready') {
    blocks = result.blocks;
    activeIndex = -1;
    startLoop(player);
  }
}

function restartIfNavigated(): void {
  if (location.href === lastUrl) return;
  lastUrl = location.href;
  void start();
}

window.addEventListener('yt-navigate-finish', restartIfNavigated);
setInterval(restartIfNavigated, 1000);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync' || !('prefs' in changes)) return;
  const next = normalizePrefs(changes['prefs']?.newValue);
  const needsRestart = next.enabled !== prefs.enabled || next.targetLang !== prefs.targetLang;
  prefs = next;
  if (needsRestart) void start();
  else overlay?.applyPrefs(next);
});

void start();
