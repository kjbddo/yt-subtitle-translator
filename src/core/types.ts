/** 자막 한 조각. 시각 단위는 초. */
export interface Cue {
  start: number;
  end: number;
  text: string;
}

/** 번역 단위로 묶은 문장 블록. */
export interface Block {
  start: number;
  end: number;
  text: string;
  cueCount: number;
}

/** 번역 결과가 붙은 블록. 번역 실패 시 translated는 null. */
export interface TranslatedBlock extends Block {
  translated: string | null;
}

/** 유튜브 플레이어가 알려주는 자막 트랙. */
export interface CaptionTrack {
  baseUrl: string;
  languageCode: string;
  kind?: string;
  name?: string;
}

/** 사용자 설정. */
export interface Prefs {
  enabled: boolean;
  targetLang: string;
  fontScale: number;
  bottomPercent: number;
}

export const DEFAULT_PREFS: Prefs = {
  enabled: true,
  targetLang: 'ko',
  fontScale: 1,
  bottomPercent: 12,
};
