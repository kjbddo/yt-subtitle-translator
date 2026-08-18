# 유튜브 자막 번역 확장 — 구현 계획

**목표:** 유튜브 영상의 기존 자막 트랙을 가져와 번역해 플레이어 위에 번역문만
오버레이하는 MV3 크롬 확장을 만든다.

**아키텍처:** 순수 함수 core 계층 + 얇은 브라우저 결합부(content / background /
options). 자막 트랙은 MAIN world 주입으로 얻고 HTML 파싱으로 폴백한다. 번역은
service worker가 무료 엔드포인트로 호출하고 결과를 캐시한다.

**기술 스택:** TypeScript(strict), esbuild, Vitest, jsdom, Chrome MV3

**Spec:** `docs/superpowers/specs/2026-08-18-yt-subtitle-translator-design.md`

## 전역 제약

- TypeScript strict. Node 22 기준.
- 런타임 의존성 0개. devDependency만 사용(typescript, esbuild, vitest, jsdom, @types/chrome).
- core 계층은 `chrome.*`, `window`, `fetch`를 직접 참조하지 않는다. 필요하면 주입받는다.
- 각 태스크는 red → green → commit으로 끝낸다.
- 커밋 메시지는 한국어, 이모지·서명 없음.

---

### Task 1: 프로젝트 골격

**Files:** `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`,
`scripts/build.mjs`, `src/manifest.json`

빌드 스크립트는 esbuild로 `src/content/index.ts`(IIFE),
`src/content/main-world.ts`(IIFE), `src/options/index.ts`(IIFE)를 뽑고
`src/background/index.ts`는 ESM으로 뽑는다. `manifest.json`, `options.html`,
`overlay.css`를 `dist/`로 복사한다.

**검증:** `npm run build`가 `dist/manifest.json`과 4개 번들을 만든다.

---

### Task 2: 도메인 타입 (`src/core/types.ts`)

```ts
export interface Cue { start: number; end: number; text: string }
export interface Block { start: number; end: number; text: string; cueCount: number }
export interface TranslatedBlock extends Block { translated: string | null }
export interface CaptionTrack { baseUrl: string; languageCode: string; kind?: string; name?: string }
export interface Prefs { enabled: boolean; targetLang: string; fontScale: number; bottomPercent: number }
export const DEFAULT_PREFS: Prefs
```

테스트 없음(타입 선언만). 다음 태스크에서 함께 커밋한다.

---

### Task 3: playerResponse 추출 (`src/core/playerResponse.ts`)

**Produces:**
- `extractPlayerResponse(html: string): unknown | null`
- `readCaptionTracks(playerResponse: unknown): CaptionTrack[]`

**테스트:**
- `var ytInitialPlayerResponse = {...};` 형태에서 JSON을 뽑는다
- 중괄호가 문자열 안에 있어도 균형을 맞춰 끊는다
- 없으면 `null`
- `captions.playerCaptionsTracklistRenderer.captionTracks`에서 baseUrl·languageCode·kind를 정규화
- 캡션 키가 없으면 빈 배열

---

### Task 4: 트랙 선택 (`src/core/trackSelect.ts`)

**Produces:** `pickCaptionTrack(tracks: CaptionTrack[], targetLang: string): TrackChoice`
where `TrackChoice = { kind: 'ok'; track: CaptionTrack } | { kind: 'none' } | { kind: 'already-target' }`

**테스트:**
- 트랙 없음 → `none`
- 대상 언어 트랙만 있음 → `already-target`
- 수동 자막과 자동 자막이 함께 있으면 수동 자막 선택
- 수동 자막이 여럿이면 영어 우선
- 자동 자막(asr)만 있으면 그걸 선택
- 언어 코드는 `en-US`처럼 지역이 붙어도 `en`으로 비교

---

### Task 5: timedtext 파싱 (`src/core/timedtext.ts`)

**Produces:** `parseJson3(raw: unknown): Cue[]`

**테스트:**
- `events[].segs[].utf8`을 이어 붙여 cue 텍스트를 만든다
- `tStartMs`/`dDurationMs`를 초 단위로 바꾼다
- 줄바꿈만 있는 cue와 빈 cue는 버린다
- `dDurationMs`가 없으면 다음 cue 시작까지를 길이로 본다(마지막은 4초)
- `&amp;` 같은 엔티티를 되돌린다
- `events`가 없으면 빈 배열

---

### Task 6: 문장 블록화 (`src/core/blocks.ts`)

**Produces:** `buildBlocks(cues: Cue[], opts?: { maxChars?: number; maxGap?: number }): Block[]`

기본값 `maxChars = 180`, `maxGap = 1.2`(초).

**테스트:**
- 문장 부호로 끝나는 cue에서 블록을 끊는다
- 문장 부호가 없어도 `maxChars`를 넘으면 끊는다
- cue 사이 간격이 `maxGap`보다 크면 끊는다
- 블록의 start/end는 포함된 cue의 처음과 끝
- 자동 자막처럼 단어가 겹쳐 반복되는 경우에도 텍스트를 공백 하나로 정리한다
- 빈 입력 → 빈 배열

---

### Task 7: 현재 블록 탐색 (`src/core/activeBlock.ts`)

**Produces:** `findActiveBlock(blocks: Block[], time: number): number` (없으면 -1)

**테스트:**
- 블록 구간 안의 시각 → 그 인덱스
- 블록 사이 빈 구간 → -1
- 첫 블록 이전 / 마지막 블록 이후 → -1
- 경계값(start 포함, end 미포함)
- 100개 블록에서 이진 탐색이 맞는 인덱스를 준다

---

### Task 8: 번역기 (`src/core/translator.ts`)

**Produces:**
```ts
export type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>
export function splitBatches(texts: string[], maxChars: number): number[][]
export function parseTranslateResponse(raw: unknown): string
export function createGoogleTranslator(fetchFn: FetchLike, opts?: { maxChars?: number; retries?: number; sleep?: (ms: number) => Promise<void> }): Translator
export interface Translator { translate(texts: string[], source: string, target: string, signal?: AbortSignal): Promise<(string | null)[]> }
```

**테스트:**
- `splitBatches`가 상한을 넘지 않게 묶고, 한 항목이 상한보다 길면 혼자 한 배치가 된다
- `parseTranslateResponse`가 `[[["번역","원문",...],["둘째",...]],...]`의 조각을 이어 붙인다
- 배치 결과의 줄 수가 입력 줄 수와 맞으면 그대로 매핑한다
- 줄 수가 어긋나면 그 배치를 항목별 개별 호출로 재시도한다
- 실패한 요청을 정해진 횟수만큼 재시도하고, 끝내 실패하면 해당 항목은 `null`
- 성공한 배치와 실패한 배치가 섞여도 순서가 보존된다
- `AbortSignal`이 이미 취소됐으면 호출하지 않는다

---

### Task 9: 캐시 (`src/core/cache.ts`)

**Produces:**
```ts
export interface CacheEntry { blocks: TranslatedBlock[]; savedAt: number }
export interface KeyValueStore { get(keys: string[]): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void>; remove(keys: string[]): Promise<void>; keys(): Promise<string[]> }
export function cacheKey(videoId: string, trackId: string, target: string): string
export function readCache(store: KeyValueStore, key: string): Promise<CacheEntry | null>
export function writeCache(store: KeyValueStore, key: string, entry: CacheEntry, now: number): Promise<void>
```

**테스트:**
- 키 형식 `yst:v1:{videoId}:{trackId}:{target}`
- 없는 키 → `null`
- 저장 후 읽으면 같은 블록이 나온다
- 저장 시 30일 지난 항목을 지운다
- 저장 시 항목이 100개를 넘으면 오래된 것부터 지운다
- 확장 캐시가 아닌 키(`yst:` 접두사 없음)는 건드리지 않는다

---

### Task 10: 설정 (`src/core/prefs.ts`)

**Produces:** `normalizePrefs(raw: unknown): Prefs`

**테스트:** 빈 값 → 기본값 / 잘못된 타입 무시 / `fontScale`·`bottomPercent` 범위 클램프

---

### Task 11: background service worker (`src/background/index.ts`)

메시지 `{ type: 'TRANSLATE', videoId, trackId, source, target, blocks }` 를 받아
캐시 조회 → 미스면 번역 → 저장 → `{ ok: true, blocks }` 응답. 실패 시
`{ ok: false, error }`.

`chrome.storage.local`을 `KeyValueStore`로 감싸는 어댑터(`chromeStore`)를 만들고,
핸들러 자체는 store·translator를 주입받는 순수 함수 `handleTranslateMessage`로 둔다.

**테스트:** 가짜 store·translator로 캐시 히트/미스, 부분 실패, 오류 응답을 검증.

---

### Task 12: 오버레이 (`src/content/overlay.ts`)

**Produces:**
```ts
export interface Overlay { mount(player: Element): void; setText(text: string | null): void; setBadge(text: string | null): void; applyPrefs(p: Prefs): void; destroy(): void }
export function createOverlay(doc: Document): Overlay
```

**테스트(jsdom):** 마운트 시 플레이어 자식으로 붙는다 / 텍스트 null이면 감춘다 /
배지 표시 후 타이머로 사라진다 / `applyPrefs`가 폰트 배율과 위치를 반영한다 /
`destroy` 후 DOM에서 사라진다 / 텍스트는 `textContent`로만 넣어 HTML이 실행되지 않는다.

---

### Task 13: MAIN world 주입 스크립트 (`src/content/main-world.ts`)

`window.ytInitialPlayerResponse`에서 자막 트랙을 읽어
`window.postMessage({ source: 'yst-main', tracks }, '*')`로 넘긴다. SPA 이동 대비로
`yt-navigate-finish`에서 다시 보낸다. 로직은 Task 3의 `readCaptionTracks`를 재사용한다.

**테스트:** `readCaptionTracks` 재사용이므로 별도 테스트 없음. 얇게 유지한다.

---

### Task 14: 콘텐츠 스크립트 오케스트레이션 (`src/content/index.ts`)

순서: videoId 확인 → 설정 로드 → 트랙 확보(postMessage 대기 800ms → HTML 폴백) →
`pickCaptionTrack` → timedtext fetch → `parseJson3` → `buildBlocks` →
background 번역 요청 → 오버레이 마운트 → rAF 루프로 `findActiveBlock` 갱신.
SPA 이동 시 AbortController로 정리하고 다시 시작한다.

**테스트:** 흐름 조립부는 `runPipeline(deps)` 형태로 의존성을 주입해 가짜로 검증한다.
(트랙 없음 → 배지 / 정상 흐름 → 번역된 블록이 오버레이에 들어감 / 이동 시 중단)

---

### Task 15: 옵션 화면 (`src/options/index.ts`, `src/options/options.html`)

대상 언어 선택, 글자 크기 슬라이더, 세로 위치 슬라이더, 사용 여부 토글, 캐시 비우기 버튼.
저장은 `chrome.storage.sync`, 캐시 비우기는 `yst:` 접두사 키 삭제.

**테스트:** 저장 값 정규화는 Task 10에서 이미 검증. DOM 결선은 jsdom으로 최소 검증.

---

### Task 16: README와 수동 확인 절차

설치 방법(`npm i && npm run build` → 압축해제 로드), 동작 원리, 한계(비공식 번역
엔드포인트·자막 없는 영상 미지원), 개발 명령어를 적는다.

## 자체 점검

- 스펙의 모든 절이 태스크에 대응한다: 트랙 발견(3·4·13), 파싱(5), 블록화(6),
  번역(8·11), 표시(7·12·14), 저장(9·10·15), 오류 처리(4·8·12·14), 빌드(1), 문서(16).
- 전사 폴백은 스펙상 제외이며 `TrackChoice`의 `none` 분기가 그 자리를 표시한다.
- 타입 이름은 `Cue`/`Block`/`TranslatedBlock`/`CaptionTrack`/`Prefs`로 전 태스크에서 동일하다.
