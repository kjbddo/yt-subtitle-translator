# YouTube 자막 번역 크롬 확장 — 설계

작성일: 2026-08-18

## 목적

해외 유튜브 영상을 볼 때, 영상이 이미 가진 자막 트랙을 가져와 한국어(또는 사용자가
고른 언어)로 번역해 플레이어 위에 오버레이로 보여준다. API 키 없이 동작하고,
번역문만 표시한다.

## 범위

**포함**
- 유튜브 `watch` 페이지에서 자막 트랙(수동 자막 + 자동 생성 자막) 발견
- timedtext(json3) 파싱 → cue 목록
- cue를 문장 단위 블록으로 재조립 → 무료 번역 엔드포인트로 배치 번역
- 재생 시각에 맞춰 번역문만 오버레이 표시
- 영상별·언어별 번역 결과 캐시
- 옵션 화면: 대상 언어, 글자 크기, 세로 위치, 사용 여부, 캐시 비우기

**제외 (인터페이스만 열어둠)**
- 오디오 전사(ASR). 자막 트랙이 없는 영상은 "자막이 없어 번역할 수 없음" 배지를
  띄운다. `TranscriptSource` 인터페이스를 두어 나중에 전사 구현체를 끼울 수 있게 한다.
- 원문/번역 이중 표기, 스크립트 사이드 패널, 자막 파일 내보내기

## 시스템 구성

```
[MAIN world 주입 스크립트] --window.postMessage--> [content script]
                                                        |
                                    같은 출처 fetch (timedtext json3)
                                                        |
                                                     core 계층
                                                (파싱·블록화·인덱싱)
                                                        |
                                      chrome.runtime.sendMessage(번역 요청)
                                                        v
                                              [background service worker]
                                          캐시 조회 → 무료 번역 엔드포인트 호출
                                                        |
                                                  번역된 블록 반환
                                                        v
                                                 [오버레이 렌더러]
```

### 왜 MAIN world 주입인가

콘텐츠 스크립트는 격리 세계(isolated world)에서 돌기 때문에 유튜브가 페이지에 심는
`window.ytInitialPlayerResponse`에 직접 접근할 수 없다. MV3의
`content_scripts[].world: "MAIN"`으로 작은 스크립트를 페이지 세계에 넣어 자막 트랙
목록만 뽑아 `window.postMessage`로 넘긴다.

주입 스크립트가 실패하거나(유튜브 구조 변경) SPA 이동으로 값이 낡았을 때를 대비해,
콘텐츠 스크립트가 `watch` 페이지 HTML을 다시 받아 `ytInitialPlayerResponse`를
정규식으로 뽑는 폴백을 둔다. 두 경로 모두 같은 순수 함수
`extractPlayerResponse(html)` / `pickCaptionTrack(playerResponse, prefs)`로 수렴한다.

### 왜 번역은 background인가

콘텐츠 스크립트에서 `translate.googleapis.com`을 부르면 교차 출처가 되어 유튜브의
CSP·CORS에 막힌다. service worker는 `host_permissions`로 허용된 출처를 제약 없이
호출할 수 있어, 번역 호출과 캐시를 전부 background에 둔다.

## 모듈 구조

순수 함수(`src/core/`)와 브라우저 결합부(content/background/options)를 분리한다.
core는 전부 Vitest 단위 테스트 대상이고, 결합부는 얇게 유지한다.

| 파일 | 책임 |
|---|---|
| `src/core/types.ts` | `Cue`, `Block`, `CaptionTrack`, `Prefs` 등 도메인 타입 단일 정의 |
| `src/core/playerResponse.ts` | HTML에서 `ytInitialPlayerResponse` 추출, 자막 트랙 목록 정규화 |
| `src/core/trackSelect.ts` | 대상 언어·수동/자동 자막 우선순위로 트랙 한 개 선택 |
| `src/core/timedtext.ts` | json3 응답 → `Cue[]` (빈 cue 제거, 길이 없는 cue 보정, 엔티티 복원) |
| `src/core/blocks.ts` | cue를 문장 단위 `Block[]`으로 병합 (번역 품질·호출 수 최적화) |
| `src/core/activeBlock.ts` | 재생 시각으로 현재 블록 이진 탐색 |
| `src/core/translator.ts` | 배치 분할 + 무료 엔드포인트 호출/파싱 (fetch 주입) |
| `src/core/cache.ts` | 캐시 키 생성, 저장소 어댑터 인터페이스 |
| `src/background/index.ts` | 메시지 핸들러: 캐시 조회 → 번역 → 저장 |
| `src/content/main-world.ts` | 페이지 세계에서 자막 트랙 추출 후 postMessage |
| `src/content/index.ts` | 오케스트레이션: 트랙 확보 → 번역 요청 → 오버레이 갱신 |
| `src/content/overlay.ts` | 오버레이 DOM 생성·표시·상태 배지 |
| `src/options/index.ts` | 설정 읽기·쓰기 |

## 데이터 흐름 상세

1. 콘텐츠 스크립트가 `watch?v=` URL에서 videoId를 얻는다. 유튜브는 SPA라
   `yt-navigate-finish` 이벤트와 URL 폴링으로 영상 전환을 감지한다.
2. MAIN world 스크립트가 보낸 자막 트랙 목록을 받는다(타임아웃 시 HTML 폴백).
3. `pickCaptionTrack`으로 트랙을 고른다. 규칙:
   - 대상 언어와 같은 언어 트랙만 있으면 번역하지 않고 종료(배지: "이미 대상 언어").
   - 수동 자막(`kind !== 'asr'`)을 자동 생성 자막보다 우선한다.
   - 여러 개면 영어 → 그 외 순으로 고른다.
4. 트랙 `baseUrl`에 `&fmt=json3`를 붙여 fetch → `parseJson3` → `Cue[]`.
5. `buildBlocks(cues)`가 문장 부호·간격·길이 상한으로 cue를 묶는다.
   블록의 `start`는 첫 cue의 시작, `end`는 마지막 cue의 끝이다.
6. 캐시 키 `v1:{videoId}:{trackId}:{target}`로 background에 번역을 요청한다.
   background는 캐시에 있으면 그대로, 없으면 번역 후 저장한다.
7. 콘텐츠 스크립트가 번역된 블록으로 오버레이를 갱신한다. `requestAnimationFrame`
   루프에서 `video.currentTime`을 읽어 `findActiveBlock`으로 현재 블록을 찾는다.

## 번역 호출 규칙

- 엔드포인트: `https://translate.googleapis.com/translate_a/single?client=gtx&sl=<원문>&tl=<대상>&dt=t&q=<텍스트>`
- 여러 블록을 개행으로 이어 붙여 한 번에 보낸다. 한 요청의 텍스트 길이 상한은
  1500자. 응답의 조각들을 이어 붙인 뒤 개행으로 다시 쪼개 블록에 되돌린다.
- 개행 분해가 어긋나면(조각 수 불일치) 그 배치만 블록 단위 개별 호출로 재시도한다.
- 동시 요청은 3개로 제한하고, 실패한 배치는 200ms·400ms·800ms 지수 백오프로 3회까지
  재시도한다. 끝내 실패하면 그 블록은 번역 없이 남기고 배지에 부분 실패를 알린다.

이 엔드포인트는 비공식이며 과도한 호출 시 차단될 수 있다. 캐시와 동시성 제한이 그
완충 장치다. 사용자가 자기 키를 쓰고 싶어지면 `Translator` 인터페이스에 구현체를
하나 더 붙이면 된다.

## 오버레이

- `.html5-video-player` 안에 `<div class="yst-overlay">`를 넣어 플레이어를 따라간다.
  전체화면에서도 같은 부모라 자동으로 따라간다.
- 기본 위치는 아래에서 12%, 컨트롤바와 겹치면 사용자가 옵션에서 올릴 수 있다.
- 글자는 흰색, 반투명 검정 배경, 옵션의 크기 배율 적용.
- 상태 배지는 오버레이 위쪽에 작게 뜨고 4초 뒤 사라진다. 상태: 준비 중, 번역 중,
  자막 없음, 이미 대상 언어, 번역 일부 실패, 번역 실패.

## 저장소

- `chrome.storage.sync` — 설정(대상 언어, 크기, 위치, 사용 여부)
- `chrome.storage.local` — 번역 캐시. 항목마다 `savedAt`을 남기고, 저장 시점에
  30일이 지난 항목과 100개를 넘는 오래된 항목을 정리한다.

## 권한

```
permissions: ["storage"]
host_permissions: ["https://www.youtube.com/*", "https://translate.googleapis.com/*"]
```

`tabs`, `scripting`, `activeTab`은 쓰지 않는다. 자막 트랙 접근은 선언적 콘텐츠
스크립트로 충분하다.

## 오류 처리

| 상황 | 동작 |
|---|---|
| 자막 트랙 없음 | 배지 "자막이 없어 번역할 수 없습니다" (전사 미구현) |
| 트랙 언어 == 대상 언어 | 배지 "이미 대상 언어입니다", 오버레이 끔 |
| timedtext fetch 실패 | 배지 "자막을 가져오지 못했습니다", 1회 재시도 |
| 번역 배치 일부 실패 | 성공분만 표시, 배지에 실패 개수 |
| 번역 전부 실패 | 배지 "번역 서버에 연결하지 못했습니다" |
| 영상 전환 | 진행 중 요청 취소(AbortController), 오버레이 초기화 |

## 테스트 전략

- core 전 모듈은 Vitest 단위 테스트. json3 응답과 playerResponse는 픽스처 파일로 둔다.
- 번역기는 `fetch`를 주입받아 가짜 응답으로 배치 분할·재조립·재시도를 검증한다.
- 오버레이와 캐시는 jsdom + 가짜 storage 어댑터로 검증한다.
- 실제 유튜브 대상 E2E는 하지 않는다(외부 서비스 의존·불안정). 대신 `dist/`를
  로드해 수동 확인하는 절차를 README에 적는다.

## 빌드

- 번들러는 esbuild 직접 사용. 콘텐츠 스크립트는 IIFE, service worker는 ESM으로
  각각 뽑고 `manifest.json`·`options.html`·CSS를 복사한다. Vite의 다중 포맷 설정
  우회보다 스크립트 20줄이 단순하다.
- `npm run build` → `dist/`. 크롬 `chrome://extensions` → "압축해제된 확장 프로그램을
  로드"로 `dist/`를 지정한다.
