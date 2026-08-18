import { buildBlocks } from '../core/blocks';
import { parseJson3 } from '../core/timedtext';
import { pickCaptionTrack, trackIdOf } from '../core/trackSelect';
import type { TranslateRequest, TranslateResponse } from '../core/translateService';
import type { CaptionTrack, Prefs, TranslatedBlock } from '../core/types';

export interface PipelineDeps {
  videoId: string;
  prefs: Prefs;
  getTracks: (signal: AbortSignal) => Promise<CaptionTrack[]>;
  fetchTimedText: (url: string, signal: AbortSignal) => Promise<unknown>;
  requestTranslation: (request: TranslateRequest, signal: AbortSignal) => Promise<TranslateResponse>;
  setBadge: (text: string) => void;
  signal: AbortSignal;
}

export type PipelineResult =
  | { kind: 'ready'; blocks: TranslatedBlock[] }
  | { kind: 'none' }
  | { kind: 'already-target' }
  | { kind: 'aborted' }
  | { kind: 'error'; message: string };

const MESSAGES = {
  none: '자막이 없어 번역할 수 없습니다',
  alreadyTarget: '이미 대상 언어 자막입니다',
  loading: '자막을 번역하는 중입니다',
  fetchFailed: '자막을 가져오지 못했습니다',
  translateFailed: '번역하지 못했습니다',
} as const;

/** 자막 트랙 확보부터 번역까지 한 영상 분량을 처리한다. */
export async function runPipeline(deps: PipelineDeps): Promise<PipelineResult> {
  const { signal } = deps;
  if (signal.aborted) return { kind: 'aborted' };

  let tracks: CaptionTrack[];
  try {
    tracks = await deps.getTracks(signal);
  } catch (error) {
    return failure(deps, MESSAGES.fetchFailed, error);
  }
  if (signal.aborted) return { kind: 'aborted' };

  const choice = pickCaptionTrack(tracks, deps.prefs.targetLang);
  if (choice.kind === 'none') {
    deps.setBadge(MESSAGES.none);
    return { kind: 'none' };
  }
  if (choice.kind === 'already-target') {
    deps.setBadge(MESSAGES.alreadyTarget);
    return { kind: 'already-target' };
  }

  deps.setBadge(MESSAGES.loading);

  let cues;
  try {
    const raw = await deps.fetchTimedText(withJson3(choice.track.baseUrl), signal);
    cues = parseJson3(raw);
  } catch (error) {
    return failure(deps, MESSAGES.fetchFailed, error);
  }
  if (signal.aborted) return { kind: 'aborted' };

  const blocks = buildBlocks(cues);
  if (blocks.length === 0) {
    deps.setBadge(MESSAGES.none);
    return { kind: 'none' };
  }

  const request: TranslateRequest = {
    type: 'TRANSLATE',
    videoId: deps.videoId,
    trackId: trackIdOf(choice.track),
    source: choice.track.languageCode,
    target: deps.prefs.targetLang,
    blocks,
  };

  let response: TranslateResponse;
  try {
    response = await deps.requestTranslation(request, signal);
  } catch (error) {
    return failure(deps, MESSAGES.translateFailed, error);
  }
  if (signal.aborted) return { kind: 'aborted' };

  if (!response.ok) {
    deps.setBadge(`${MESSAGES.translateFailed}: ${response.error}`);
    return { kind: 'error', message: response.error };
  }

  const missing = response.blocks.filter((block) => block.translated === null).length;
  if (missing > 0) deps.setBadge(`${missing}개 문장을 번역하지 못했습니다`);

  return { kind: 'ready', blocks: response.blocks };
}

function withJson3(baseUrl: string): string {
  return baseUrl.includes('fmt=') ? baseUrl : `${baseUrl}&fmt=json3`;
}

function failure(deps: PipelineDeps, message: string, error: unknown): PipelineResult {
  if (deps.signal.aborted) return { kind: 'aborted' };
  deps.setBadge(message);
  return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
}
