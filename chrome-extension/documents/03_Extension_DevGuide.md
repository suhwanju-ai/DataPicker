# DataPicker v2.0 Chrome Extension 개발 가이드

## 목차

1. [설치 및 실행](#1-설치-및-실행)
2. [파일 구조](#2-파일-구조)
3. [Content Script 주입 순서](#3-content-script-주입-순서)
4. [글로벌 인터페이스 레퍼런스](#4-글로벌-인터페이스-레퍼런스)
5. [메시지 프로토콜](#5-메시지-프로토콜)
6. [핵심 구현 상세](#6-핵심-구현-상세)
7. [디버깅 팁](#7-디버깅-팁)
8. [코딩 컨벤션](#8-코딩-컨벤션)

---

## 1. 설치 및 실행

### 1단계: 백엔드 서버 시작

```bash
cd chrome-extension/backend
start.bat
```

또는 수동으로 실행:

```bash
pip install -r requirements.txt
python main.py
```

### 2단계: 확장 프로그램 로드

1. Chrome 브라우저에서 `chrome://extensions/` 접속
2. 우측 상단의 **개발자 모드(Developer Mode)** 활성화
3. **압축해제된 확장 프로그램을 로드합니다(Load unpacked)** 클릭
4. `chrome-extension/` 폴더 선택

### 3단계: 정상 동작 확인

아무 페이지에서 개발자 도구(F12) 콘솔을 열고 다음 로그가 출력되는지 확인:

```
[DP] interceptor.js loaded at: <timestamp>
[DP] dynamic.js loaded at: <timestamp>
[DP] core.js loaded at: <timestamp>
```

세 스크립트가 위 순서대로 로드되어야 정상이다.

---

## 2. 파일 구조

```
chrome-extension/
├── manifest.json          # Manifest V3 설정 파일
├── interceptor.js         # XHR/Fetch 가로채기 (document_start 시점 주입)
├── dynamic.js             # SPA 감지, MutationObserver, Wait-for 모드, Shadow DOM 처리
├── core.js                # 플로팅 툴바, Pick Mode, 데이터 저장 로직
├── toolbar.css            # Content Script용 스타일시트
├── background.js          # Service Worker (백그라운드 스크립트)
├── popup.html             # 확장 프로그램 팝업 UI
├── popup.js               # 팝업 로직
├── dashboard/
│   └── index.html         # Site Space 대시보드 (React 18 CDN 기반)
├── icons/                 # 확장 프로그램 아이콘 모음
└── backend/
    ├── main.py            # FastAPI 서버 (백엔드 API)
    ├── migrate_v2.py      # DB 마이그레이션 스크립트
    ├── test_v2_api.py     # API 테스트 코드
    ├── requirements.txt   # Python 의존성 목록
    └── start.bat          # 서버 시작 스크립트
```

---

## 3. Content Script 주입 순서

Content Script의 주입 순서는 확장 프로그램의 정상 동작에 **매우 중요**하다. `manifest.json`에 정의된 순서에 따라 실행되며, 각 스크립트는 명확한 역할과 의존 관계를 가진다.

### 주입 순서

| 순서 | 파일 | 실행 시점 | 역할 |
|------|------|-----------|------|
| 1 | `interceptor.js` | `document_start` | XHR/Fetch 프로토타입 래핑 |
| 2 | `dynamic.js` | `document_end` | SPA 감지, MutationObserver 설정 |
| 3 | `core.js` | `document_end` | 플로팅 툴바, Pick Mode, 저장 로직 |

### 상세 설명

1. **`interceptor.js` (document_start)**
   - 반드시 페이지의 스크립트보다 **먼저** 실행되어야 한다.
   - `document_start` 시점에 주입되어 `XMLHttpRequest.prototype.open/send`와 `window.fetch`를 래핑한다.
   - 페이지 스크립트가 실행되기 전에 프로토타입을 교체해야 모든 네트워크 요청을 가로챌 수 있다.

2. **`dynamic.js` (document_end)**
   - `document_end` 시점에 주입되며, manifest 배열에서 `core.js`보다 앞에 위치해야 한다.
   - SPA 라우트 감지, MutationObserver, Wait-for 모드, Shadow DOM 처리를 담당한다.
   - `window.__dpDynamic` 글로벌 객체를 노출한다.

3. **`core.js` (document_end)**
   - `dynamic.js`가 먼저 로드된 상태에서 실행되어야 한다.
   - `window.__dpDynamic`에 의존하여 동적 DOM 관련 기능을 활용한다.
   - 플로팅 툴바 생성, Pick Mode 관리, 데이터 저장을 처리한다.

> **주의:** 주입 순서가 바뀌면 `window.__dpDynamic`이 `undefined`가 되어 core.js에서 오류가 발생한다.

---

## 4. 글로벌 인터페이스 레퍼런스

DataPicker는 Content Script 간 통신과 외부 접근을 위해 최소한의 글로벌 객체를 노출한다.

### 4.1 `window.__dpCore` (core.js에서 노출)

| 속성/메서드 | 타입 | 설명 |
|-------------|------|------|
| `isPickMode` | getter/setter | Pick Mode의 현재 상태를 조회하거나 변경한다 |
| `reinitialize()` | function | 모든 DP 관련 DOM 요소를 제거하고, 상태를 초기화한 후, UI를 재생성한다 |
| `showToast(msg, type)` | function | 토스트 알림을 표시한다. `type`: `success`, `error`, `info`, `warning` |
| `saveData(data)` | function | `SAVE_DATA` 메시지를 background 스크립트로 전송하여 데이터를 저장한다 |
| `togglePickMode()` | function | Pick Mode를 켜거나 끈다 (토글) |

### 4.2 `window.__dpDynamic` (dynamic.js에서 노출)

| 속성/메서드 | 타입 | 설명 |
|-------------|------|------|
| `registerWaitFor(opts)` | function | CSS 셀렉터 기반 자동 캡처를 등록한다. `opts`: `{selector, category, memo, timeoutMs, repeat}` |
| `captureElement(el, opts)` | function | 요소의 데이터를 캡처하여 저장한다. `opts`: `{category, memo, source, selector}` |
| `scanAllShadowRoots(root)` | function | 열린 Shadow Root를 재귀적으로 탐색하여 스타일을 주입한다 |
| `applyPickModeHandlers(node)` | function | 노드와 하위 Shadow 자식에 Pick Mode 이벤트 핸들러를 적용한다 |

### 4.3 `window.__dpWaitTargets` (dynamic.js에서 관리)

Wait-for 모드의 대상 목록을 담는 배열이다. 각 항목의 구조:

```javascript
{
  selector: String,    // CSS 셀렉터
  category: String,    // 데이터 카테고리
  memo: String,        // 메모
  repeat: Boolean,     // 반복 캡처 여부
  timerId: Number      // setTimeout ID (타임아웃 관리용)
}
```

---

## 5. 메시지 프로토콜

`chrome.runtime` 메시징 API를 사용한 스크립트 간 통신 프로토콜이다.

| 메시지 타입 | 방향 | 페이로드 | 설명 |
|------------|------|----------|------|
| `SAVE_DATA` | content → bg | `{data: CollectPayload}` | 수집한 항목을 API를 통해 저장 |
| `GET_STATS` | popup → bg | (없음) | 통계 데이터 요청 |
| `SET_INTERCEPT` | popup → content | `{enabled, patterns}` | XHR/Fetch 가로채기 토글 |
| `REGISTER_WAIT_FOR` | popup → content | `{selector, timeoutMs, category, repeat}` | Wait-for 모드 시작 |
| `CANCEL_WAIT_FOR` | popup → content | `{selector}` | Wait-for 모드 취소 |
| `TOGGLE_PICK_MODE` | popup → content | (없음) | 요소 Pick Mode 토글 |
| `INTERCEPT_LARGE_RESPONSE` | content → bg | `{url, size}` | 100KB 초과 응답 보고 |
| `CONFIRM_LARGE_SAVE` | bg → content | `{url, sizeKb}` | 대용량 저장 사용자 확인 요청 |
| `FORCE_SAVE_LARGE` | content → bg | `{url}` | 사용자가 대용량 저장 확인함 |
| `FLUSH_QUEUE` | any → bg | (없음) | 오프라인 큐 즉시 플러시 트리거 |
| `SAVE_SUCCESS` | bg → content | (없음) | 컨텍스트 메뉴 저장 성공 알림 |
| `SAVE_QUEUED` | bg → content | (없음) | 컨텍스트 메뉴 저장이 오프라인 큐에 추가됨 |

### 방향 약어

- **content**: Content Script (interceptor.js, dynamic.js, core.js)
- **bg**: Background Script (background.js / Service Worker)
- **popup**: Popup Script (popup.js)

---

## 6. 핵심 구현 상세

### 6.1 SPA 라우트 감지

SPA(Single Page Application)에서 페이지 전환 시 확장 프로그램을 재초기화하기 위한 메커니즘이다.

**구현 방식:**

- **History API 래핑:** `pushState`와 `replaceState`를 패치한다. `__dpPatched` 가드를 사용하여 중복 패치를 방지한다.
- **이벤트 리스너:** `popstate` 및 `hashchange` 이벤트를 감지한다.
- **디바운스:** `__dpRouteTimer`를 사용하여 300ms 디바운스를 적용한다. 빠른 연속 라우트 변경 시 불필요한 재초기화를 방지한다.
- **커스텀 이벤트:** 라우트 변경 감지 시 `dp:routechange` 커스텀 이벤트를 디스패치한다.
- **재초기화:** `core.js`가 `dp:routechange` 이벤트를 수신하여 `reinitialize()`를 호출한다.
- **중복 방지:** `lastUrl` 변수로 동일한 URL에 대한 중복 재초기화를 방지한다.

### 6.2 MutationObserver

동적으로 추가되는 DOM 요소를 감지하여 처리한다.

**구현 방식:**

- `document.body`를 `{childList: true, subtree: true}` 옵션으로 관찰한다.
- `requestAnimationFrame` 기반 스로틀링으로 성능 저하를 방지한다.
- `handleDOMMutations`: 변경 목록에서 `ELEMENT_NODE` 타입의 `addedNodes`만 수집한다.
- `isPickMode`가 `true`인 경우, 새로 추가된 노드에 Pick Mode 핸들러를 적용한다.
- 새 노드에 대해 Wait-for 대상을 체크한다.
- `beforeunload` 이벤트에서 observer를 연결 해제(disconnect)한다.

### 6.3 Wait-for 모드

특정 CSS 셀렉터에 매칭되는 요소가 DOM에 나타날 때까지 대기하다가 자동으로 캡처하는 기능이다.

**동작 흐름:**

1. `registerWaitFor()`: 먼저 현재 DOM에서 셀렉터를 검색한다. 이미 존재하면 즉시 캡처한다. 없으면 타임아웃 타이머를 설정한다.
2. `checkWaitForTargets()`: MutationObserver 콜백에서 호출되어 새 노드에 대해 등록된 Wait-for 대상을 체크한다.
3. **프로그레스 바:** 화면 상단에 고정된 프로그레스 바를 표시하며, CSS `scaleX` 애니메이션으로 남은 시간을 시각화한다.
4. **반복 모드(Repeat):** `repeat: true`인 경우, 캡처 후에도 대상을 목록에 유지하고 타이머를 60초로 재설정한다.

### 6.4 XHR/Fetch 가로채기

페이지의 네트워크 요청을 가로채서 응답 데이터를 캡처하는 기능이다.

**기본 상태:** OFF (팝업에서 수동으로 활성화해야 함)

**XHR 가로채기:**
- `XMLHttpRequest.prototype.open`과 `XMLHttpRequest.prototype.send`를 래핑한다.

**Fetch 가로채기:**
- `window.fetch`를 래핑한다.
- `response.clone().text()`를 사용하여 원본 응답을 보존한다.

**보안 조치:**
- `BLOCKED_PATTERNS` 정규식 배열로 인증/결제/자격증명 관련 URL을 차단한다.

**크기 제한:**
- 100KB 이상의 응답은 `INTERCEPT_LARGE_RESPONSE` 메시지를 트리거하여 사용자 확인을 요청한다.

**안전성:**
- 모든 오류가 catch 처리되어 원본 요청에 절대 영향을 주지 않는다.

### 6.5 Shadow DOM 처리

웹 컴포넌트의 Shadow DOM 내부 요소도 Pick Mode에서 선택할 수 있도록 지원한다.

**구현 방식:**

- **열린 Shadow Root만 접근:** `mode === 'open'`인 Shadow Root만 처리한다 (closed는 접근 불가).
- **스타일 주입:** `injectShadowStyle` 함수가 Shadow Root 내부에 `.dp-highlight` CSS를 추가한다.
- **중복 방지:** `__dpStyled` 플래그로 스타일 중복 주입을 방지한다.
- **이벤트 처리:** 캡처 모드(세 번째 인자 `true`)로 이벤트를 등록하며, `composedPath()[0]`으로 실제 대상 요소를 확인한다.
- **핸들러 중복 방지:** `__dpEventsAttached` 플래그로 이벤트 핸들러 중복 등록을 방지한다.

### 6.6 오프라인 큐

네트워크 오류 시 데이터를 로컬에 저장하고, 연결 복구 후 자동으로 재전송한다.

**구현 방식:**

- `chrome.storage.local`에 `offlineQueue` 배열로 저장된다.
- `SAVE_DATA` 요청 실패 시 해당 항목이 큐에 추가된다.
- `dp-queue-sync` 알람이 **2분마다** 실행되어 큐를 플러시한다.
- `flushQueue`: 큐를 순회하며 각 항목을 POST 요청으로 전송하고, 실패한 항목은 유지한다.
- 첫 번째 실패 발생 시 플러시를 중단한다 (서버 다운 상태로 판단).
- Service Worker 로드 시 초기 플러시를 한 번 실행한다.

---

## 7. 디버깅 팁

### 콘솔 로그 필터링

개발자 도구 콘솔에서 다음 키워드로 필터링하면 DataPicker 관련 로그만 볼 수 있다:

- `[DP]` — 일반 로그
- `[DataPicker]` — 상세 로그

### 주입 순서 확인

각 스크립트의 `console.log`에 포함된 타임스탬프를 비교하여 올바른 순서로 로드되었는지 확인한다:

```
[DP] interceptor.js loaded at: 1712345678901
[DP] dynamic.js loaded at: 1712345678950
[DP] core.js loaded at: 1712345678980
```

### Background Script 디버깅

1. `chrome://extensions/` 접속
2. DataPicker 확장 프로그램 카드에서 **"Service Worker"** 링크 클릭
3. 별도의 개발자 도구 창이 열리며, background.js의 로그를 확인할 수 있다

### MutationObserver 상태 확인

페이지 언로드(새로고침, 탭 닫기) 시 다음 로그가 출력되는지 확인:

```
[DataPicker] MutationObserver disconnected
```

### Wait-for 모드 확인

Wait-for 등록 시 다음 로그가 출력되는지 확인:

```
[DataPicker] Wait-for 등록: <selector>
```

### XHR/Fetch 가로채기 확인

가로채기 상태 변경 시 다음 로그가 출력되는지 확인:

```
[DP Intercept] 상태 변경: <enabled/disabled>
```

### 오프라인 큐 확인

Background Script의 개발자 도구 콘솔에서 다음 명령으로 현재 큐 상태를 확인할 수 있다:

```javascript
chrome.storage.local.get('offlineQueue', (result) => console.log(result));
```

---

## 8. 코딩 컨벤션

### 글로벌 네임스페이스

- 모든 글로벌 변수는 `__dp` 접두사를 사용한다 (DataPicker의 약어).
- 외부에 노출하는 글로벌 객체는 `window.__dpCore`와 `window.__dpDynamic` 두 개로 최소화한다.

### DOM 요소 ID/클래스 명명

- 모든 DOM 요소 ID는 `datapicker-` 또는 `dp-` 접두사를 사용한다.
- 예: `datapicker-toolbar`, `dp-highlight`, `dp-toast`

### 보안 관련 코드

- 보안에 민감한 코드 영역은 주석으로 명시적으로 표시한다.
- 예: `// SECURITY: Block auth-related URLs`

### 언어 사용 규칙

- **사용자에게 표시되는 문자열:** 한국어 사용
  - 예: 토스트 메시지, 팝업 텍스트, 에러 안내
- **코드 내부 및 로그:** 영어 사용
  - 예: 변수명, 함수명, 콘솔 로그 메시지
