# DataPicker v2.0 아키텍처 문서

## 1. 시스템 개요

DataPicker는 **Chrome Extension (Manifest V3)** 프론트엔드와 **FastAPI** 백엔드로 구성된 웹 데이터 수집 시스템이다. 정적 페이지, SPA(Single Page Application), 동적 렌더링 페이지 등 모든 유형의 웹 페이지에서 데이터를 수집할 수 있다.

사용자는 다음 세 가지 방식으로 데이터를 캡처한다:

| 수집 방식 | 설명 |
|-----------|------|
| **텍스트 선택** | 마우스로 텍스트를 드래그하면 플로팅 툴바가 나타나고, 저장 버튼으로 수집 |
| **요소 선택 (Pick Mode)** | 🎯 모드를 활성화하면 마우스오버로 요소가 하이라이트되고, 클릭으로 해당 요소의 콘텐츠를 수집 |
| **XHR/Fetch 인터셉트** | 페이지가 서버에 요청하는 API 응답을 패턴 매칭으로 자동 캡처 |
| **Wait-for 모드** | CSS 셀렉터로 지정한 요소가 DOM에 나타나면 자동 캡처 |

수집된 데이터는 로컬 **SQLite DB** (`datapicker.db`)에 저장되며, **Site Space 대시보드** (React 18 SPA)에서 도메인별로 관리, 검색, 필터링, CSV 내보내기가 가능하다. 서버가 오프라인일 때는 Chrome Storage의 오프라인 큐에 저장되고, 2분 간격 알람으로 자동 동기화된다.

---

## 2. 전체 아키텍처 다이어그램

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Chrome Browser                               │
│                                                                     │
│  ┌──────────────┐   ┌─────────────────────────────────────────┐     │
│  │  Popup UI    │   │           Content Scripts                │     │
│  │  popup.html  │   │                                         │     │
│  │  popup.js    │   │  ① interceptor.js  (document_start)     │     │
│  │              │   │      ↓ XHR/Fetch 래핑                   │     │
│  │  - 통계 표시 │   │  ② dynamic.js      (document_end)       │     │
│  │  - Pick Mode │   │      ↓ SPA 감지, MutationObserver       │     │
│  │  - Wait-for  │   │  ③ core.js         (document_end)       │     │
│  │  - XHR 토글  │   │      ↓ 플로팅 툴바, 이벤트 처리            │     │
│  │  - CSV 내보내│   │      ↓ toolbar.css                      │     │
│  └──────┬───────┘   └──────────────┬──────────────────────────┘     │
│         │    chrome.tabs            │  chrome.runtime               │
│         │    .sendMessage           │  .sendMessage                 │
│         │                           │                               │
│  ┌──────▼───────────────────────────▼──────────────────────┐        │
│  │             Background Service Worker                    │        │
│  │             background.js                                │        │
│  │                                                          │        │
│  │  - API 릴레이 (POST /api/collect)                        │        │
│  │  - 오프라인 큐 (chrome.storage.local)                    │        │
│  │  - 컨텍스트 메뉴 ("DataPicker로 저장")                   │        │
│  │  - 알람 기반 큐 동기화 (2분 주기)                        │        │
│  │  - 메시지 라우팅                                         │        │
│  └──────────────────────┬──────────────────────────────────┘        │
│                         │                                           │
│  ┌──────────────────────┼──────────────────────────────────┐        │
│  │  Dashboard           │    (React 18 SPA, CDN 기반)       │        │
│  │  dashboard/index.html│                                   │        │
│  │  - 3컬럼 레이아웃: 사이트 목록 | 아이템 목록 | 통계      │        │
│  │  - JsonTreeView, 페이지네이션, 카테고리 필터              │        │
│  └──────────────────────┼──────────────────────────────────┘        │
└─────────────────────────┼───────────────────────────────────────────┘
                          │  HTTP (fetch)
                          ▼
              ┌───────────────────────┐
              │  FastAPI Backend       │
              │  :8000                 │
              │  main.py               │
              │                        │
              │  8개 엔드포인트:       │
              │  POST /api/collect     │
              │  GET  /api/stats       │
              │  GET  /api/items       │
              │  DELETE /api/items/:id │
              │  GET  /api/export/csv  │
              │  GET  /api/sites       │
              │  GET  /api/sites/:d/   │
              │       items            │
              │  GET  /api/sites/:d/   │
              │       export           │
              └───────────┬───────────┘
                          │  SQLAlchemy
                          ▼
              ┌───────────────────────┐
              │  SQLite DB             │
              │  datapicker.db         │
              │                        │
              │  collected_items 테이블 │
              │  (15개 컬럼)           │
              └───────────────────────┘
```

---

## 3. 모듈 상세 설명

### 3.1 Chrome Extension

#### `manifest.json`

Manifest V3 설정 파일. 두 그룹의 Content Script를 정의한다:

- **그룹 1**: `interceptor.js` — `run_at: "document_start"` (페이지 스크립트보다 먼저 실행)
- **그룹 2**: `dynamic.js` + `core.js` + `toolbar.css` — `run_at: "document_end"`

권한 목록:
- `activeTab` — 현재 탭 접근
- `storage` — 오프라인 큐, 설정 저장
- `contextMenus` — 우클릭 메뉴
- `scripting` — 동적 스크립트 삽입
- `notifications` — 알림
- `alarms` — 주기적 큐 동기화
- `webNavigation` — SPA 라우트 감지 보조

`host_permissions: ["<all_urls>"]`로 모든 사이트에서 동작한다. Service Worker는 `background.js`, 팝업은 `popup.html`, 대시보드는 `web_accessible_resources`로 공개된다.

---

#### `interceptor.js` (153줄)

**역할**: XHR과 Fetch API의 프로토타입을 래핑하여 네트워크 응답을 캡처한다.

**핵심 특성**:
- `document_start`에서 실행 — 페이지의 자체 스크립트보다 먼저 로드되어 원본 프로토타입을 확보한다.
- 기본값 **OFF** — `SET_INTERCEPT` 메시지를 받아야 활성화된다.
- **Glob 패턴 매칭**: 사용자가 지정한 URL 패턴(`*api/data*` 등)에 매칭되는 요청만 캡처한다. `globToRegex()` 함수로 Glob을 정규식으로 변환한다.
- **보안 URL 차단**: `auth`, `oauth`, `token`, `login`, `payment`, `checkout`, `password`, `credential`, `api_key` 등의 패턴이 포함된 URL은 자동 차단한다 (`BLOCKED_PATTERNS`).
- **크기 제한**: 100KB 초과 응답은 `INTERCEPT_LARGE_RESPONSE` 메시지로 Background에 알리고, 사용자 확인을 거친다.
- **이중 패치 방지**: `window.__dpXHRPatched`, `window.__dpFetchPatched` 가드로 중복 래핑을 방지한다.

**XHR 래핑 구조**:
```
XMLHttpRequest.prototype.open  → 원본 URL/메소드를 __dpUrl, __dpMethod에 저장
XMLHttpRequest.prototype.send  → load 이벤트 리스너 추가 → 200 응답 시 handleInterceptedResponse 호출
```

**Fetch 래핑 구조**:
```
window.fetch → 원본 fetch 실행 → response.clone().text() → handleInterceptedResponse 호출
```

`handleInterceptedResponse`에서 보안 검사, 크기 검사를 통과하면 `SAVE_DATA` 메시지로 Background에 전달한다.

---

#### `dynamic.js` (366줄)

**역할**: SPA 환경에서 라우트 전환 감지, DOM 변경 관찰, Wait-for 모드, Shadow DOM 지원을 담당한다.

**SPA 라우트 감지** (섹션 1):
- `history.pushState()`, `history.replaceState()`를 래핑하여 프로그래밍 방식의 라우트 전환을 감지한다.
- `popstate` 이벤트 (브라우저 뒤로/앞으로)와 `hashchange` 이벤트 (Vue Router hash mode 등)도 수신한다.
- 라우트 변경 시 300ms 디바운스 후 `dp:routechange` 커스텀 이벤트를 발생시키고, `window.__dpCore.reinitialize()`를 호출한다.
- `history.__dpPatched` 가드로 중복 래핑을 방지한다.

**MutationObserver** (섹션 2):
- `document.body`를 대상으로 `childList: true, subtree: true` 옵션으로 관찰한다.
- `requestAnimationFrame`을 이용한 스로틀링으로 과도한 콜백 실행을 방지한다.
- 새로 추가된 요소가 있으면: Pick Mode가 켜져 있으면 해당 요소에 핸들러를 등록하고, Wait-for 셀렉터 매칭을 확인한다.
- `beforeunload` 이벤트에서 Observer를 해제한다.

**Wait-for 모드** (섹션 3):
- `registerWaitFor({ selector, category, memo, timeoutMs, repeat })` — CSS 셀렉터로 대기 대상을 등록한다.
- 이미 DOM에 존재하면 즉시 캡처한다.
- `checkWaitForTargets(addedNodes)` — MutationObserver 콜백에서 호출. 새 노드가 셀렉터에 매칭되면 캡처한다.
- 타임아웃 기본값 10초. `repeat: true`면 캡처 후에도 60초간 재감시한다.
- 상단에 그라데이션 프로그레스 바를 표시하여 대기 상태를 시각화한다.

**Shadow DOM 지원** (섹션 5):
- `scanAllShadowRoots(root)` — 페이지 전체를 순회하며 `open` 모드의 Shadow Root를 탐색한다.
- `injectShadowStyle(shadowRoot)` — Shadow Root 내에 `.dp-highlight` 스타일을 주입한다.
- `applyPickModeToShadow(shadowRoot)` — Shadow Root 내의 `mouseover`, `mouseout`, `click` 이벤트를 등록한다. `composedPath()[0]`을 사용하여 Shadow DOM 경계를 넘는 이벤트를 처리한다.
- `applyPickModeHandlers(node)` — 노드와 그 하위의 Shadow Root에 Pick Mode 핸들러를 일괄 적용한다.

**요소 캡처** (섹션 6):
- `captureElement(el, options)` — 요소의 `innerText`, `textContent`, `alt`, `value`, 태그명, `href`, `src` 등을 추출한다.
- 초록색 아웃라인으로 800ms 시각 피드백을 준다.
- `window.__dpCore.saveData()`를 호출하여 Background로 전달한다.

**메시지 리스너** (섹션 7):
- `REGISTER_WAIT_FOR` — Popup에서 Wait-for 등록
- `CANCEL_WAIT_FOR` — Wait-for 취소

**외부 공개 인터페이스** (`window.__dpDynamic`):
- `registerWaitFor`, `captureElement`, `scanAllShadowRoots`, `applyPickModeHandlers`

---

#### `core.js` (460줄)

**역할**: 사용자 인터페이스(플로팅 툴바, 메모, 토스트)와 핵심 상호작용 로직(텍스트 선택, Pick Mode)을 담당하는 메인 Content Script.

**구조**: 전체를 IIFE `(() => { ... })()` 로 감싸 전역 스코프 오염을 방지한다.

**상태 관리**:
- `state.currentSelection` — 현재 선택된 텍스트
- `state.currentUrl` — 현재 URL
- `state.category` — 선택된 카테고리 (`일반`, `가격`, `제품`, `뉴스`, `기타`)
- `_isPickMode` — Pick Mode 활성 여부

**토스트 알림**:
- `showToast(message, type)` — 화면 우하단에 색상별 토스트를 표시한다 (success: 초록, error: 빨강, info: 보라, warning: 노랑). 3초 후 자동 사라짐.

**저장 함수**:
- `saveData(data)` — `chrome.runtime.sendMessage({ type: 'SAVE_DATA', data })`로 Background에 전달한다. 실패 시 "오프라인 큐에 추가" 토스트를 표시한다.

**플로팅 툴바**:
- `createToolbar()` — `#datapicker-toolbar` DOM 요소를 생성한다. 저장 버튼, 카테고리 드롭다운, 메모 버튼, Pick Mode 토글 버튼, 닫기 버튼으로 구성된다.
- `showToolbar(x, y)` — 마우스 위치 근처에 표시하되, 화면 밖으로 나가지 않도록 좌표를 조정한다.
- `hideToolbar()` — 툴바와 메모를 숨긴다.

**메모 컨테이너**:
- `createMemoContainer()` — 텍스트 영역과 "메모와 함께 저장" / "취소" 버튼을 포함하는 `#dp-memo-container`를 생성한다.
- `toggleMemo()` — 툴바 아래에 메모 입력 UI를 토글한다.

**Pick Mode**:
- `togglePickMode()` — `_isPickMode`를 토글하고, 커서를 `crosshair`로 변경하며, Shadow DOM을 스캔한다.
- `handleMouseover(e)` — Pick Mode 중 요소에 `.dp-highlight` 클래스를 추가한다.
- `handlePickModeClick(e)` — 클릭된 요소를 `window.__dpDynamic.captureElement()`로 캡처한다. fallback으로 직접 `saveData()`를 호출한다.

**텍스트 선택**:
- `handleMouseUp(e)` — `window.getSelection()`으로 선택된 텍스트를 감지하고, 있으면 플로팅 툴바를 표시한다. 빈 영역 클릭 시 150ms 딜레이 후 툴바를 닫는다.

**재초기화**:
- `reinitialize()` — SPA 라우트 전환 시 호출된다. 기존 DOM 주입물(툴바, 메모, 토스트, 프로그레스 바)을 제거하고, 이벤트 리스너를 해제한 후, 상태를 초기화하고 모든 것을 다시 생성한다. 실패 시 500ms 후 1회 재시도한다.

**메시지 리스너**:
- `TOGGLE_PICK_MODE` — Popup에서 Pick Mode 토글
- `CONFIRM_LARGE_SAVE` — Background에서 대용량 XHR 확인 요청 → `confirm()` 다이얼로그 → `FORCE_SAVE_LARGE` 응답

**외부 공개 인터페이스** (`window.__dpCore`):
- `isPickMode` (getter/setter), `reinitialize`, `showToast`, `saveData`, `togglePickMode`

---

#### `toolbar.css` (110줄)

**역할**: Content Script가 주입하는 UI 요소의 스타일을 정의한다.

주요 스타일:
- `#datapicker-toolbar` — 플로팅 툴바의 위치, 그림자, 테두리
- `.dp-highlight` — Pick Mode에서 마우스오버 시 노란 아웃라인
- `#dp-memo-container` — 메모 입력 컨테이너
- `#datapicker-toast` — 토스트 알림
- `#datapicker-progress` — Wait-for 프로그레스 바
- 애니메이션 및 트랜지션 정의

---

#### `background.js` (205줄)

**역할**: Manifest V3 Service Worker. 확장 프로그램의 중앙 허브로서 API 통신, 오프라인 큐, 컨텍스트 메뉴, 알람을 관리한다.

**오프라인 큐 관리** (섹션 1):
- `getQueue()` / `addToQueue(data)` / `clearQueue()` — `chrome.storage.local`의 `offlineQueue` 키를 사용한다.
- `flushQueue()` — 큐의 모든 항목을 순차적으로 `POST /api/collect`에 전송한다. 서버 다운 시 `break`으로 나머지도 건너뛴다. 실패한 항목은 큐에 유지한다.

**API 호출** (섹션 2):
- `saveToServer(data)` — `POST /api/collect`에 전송. 실패 시 오프라인 큐에 추가하고 `{ success: false, queued: true }`를 반환한다.
- `getStats()` — `GET /api/stats`. 실패 시 `{ total: 0, today: 0, recent: [] }`을 반환한다.

**메시지 핸들러** (섹션 3):
| 메시지 타입 | 처리 |
|------------|------|
| `SAVE_DATA` | `saveToServer()` 호출 후 결과 응답 |
| `GET_STATS` | `getStats()` 호출 후 결과 응답 |
| `INTERCEPT_LARGE_RESPONSE` | 해당 탭에 `CONFIRM_LARGE_SAVE` 릴레이 |
| `SET_INTERCEPT` | 활성 탭에 `SET_INTERCEPT` 릴레이 |
| `FORCE_SAVE_LARGE` | 대용량 저장 승인 로그 |
| `FLUSH_QUEUE` | `flushQueue()` 실행 |

**컨텍스트 메뉴** (섹션 4):
- `chrome.runtime.onInstalled`에서 "DataPicker로 저장" 메뉴를 생성한다 (contexts: `selection`).
- 선택된 텍스트를 `saveToServer()`로 전송하고, 탭에 `SAVE_SUCCESS` 또는 `SAVE_QUEUED` 메시지를 보낸다.

**알람** (섹션 5):
- `dp-queue-sync` 알람을 2분 주기로 생성하여 `flushQueue()`를 자동 실행한다.

**webNavigation** (섹션 6):
- `onHistoryStateUpdated`로 SPA 라우트 전환을 보조 감지한다 (메인 프레임만).

**초기화**:
- Service Worker 로드 시 즉시 `flushQueue()`를 실행하여 미전송 데이터를 동기화한다.

---

#### `popup.html` (172줄)

**역할**: 확장 프로그램 팝업 UI. 다크 테마 디자인.

구성 요소:
- **통계 영역**: 전체 수집 수, 오늘 수집 수, 오프라인 큐 배지
- **액션 버튼**: 요소 선택 모드 (`btn-pick`), 데이터 보기 (`btn-dashboard`), CSV 내보내기 (`btn-csv`)
- **최근 수집 목록**: 카테고리 배지 + 텍스트 미리보기
- **Wait-for 설정**: CSS 셀렉터 입력, 타임아웃(초), 카테고리, 반복 체크박스, 시작 버튼
- **XHR 인터셉트**: 활성화 토글, URL 패턴 입력

---

#### `popup.js` (165줄)

**역할**: Popup UI의 동작 로직.

**통계 로드** (`loadStats`):
- `GET_STATS` 메시지로 Background에서 통계를 받아 표시한다.
- `chrome.storage.local`에서 오프라인 큐 크기를 조회하여 배지를 업데이트한다.

**최근 항목 렌더링**:
- 카테고리별 색상 매핑 (`일반`: 보라, `가격`: 초록, `제품`: 노랑, `뉴스`: 파랑, `기타`: 연보라).
- 텍스트 80자까지 미리보기.

**액션**:
- **요소 선택 모드**: 활성 탭에 `TOGGLE_PICK_MODE` 메시지 전송 후 팝업 닫기.
- **대시보드 열기**: `chrome.runtime.getURL('dashboard/index.html')`로 새 탭 생성.
- **CSV 내보내기**: `http://localhost:8002/api/export/csv`를 새 탭으로 열기.

**Wait-for 모드**:
- 셀렉터, 타임아웃, 카테고리, 반복 여부를 수집하여 활성 탭에 `REGISTER_WAIT_FOR` 메시지를 전송한다.

**XHR 인터셉트 토글**:
- `chrome.storage.local`에 `interceptEnabled`, `interceptPatterns`를 저장한다.
- 토글 변경 시 활성 탭에 `SET_INTERCEPT` 메시지를 직접 전송한다.
- 패턴 변경 시에도 설정을 저장하고, 인터셉트가 활성 상태면 메시지를 전송한다.

---

#### `dashboard/index.html` (661줄)

**역할**: 수집된 데이터를 관리하는 단일 파일 React 18 SPA. CDN 기반 (빌드 불필요).

**레이아웃**: 3컬럼 구조
1. **사이트 목록** (좌측) — 도메인별 그룹, 아이템 수 표시
2. **아이템 목록** (중앙) — 선택된 사이트의 수집 데이터
3. **사이트 통계** (우측) — 카테고리별 분포, 최근 활동

**주요 기능**:
- `JsonTreeView` 컴포넌트 — XHR 타입 아이템의 JSON 응답을 트리 형태로 표시
- `useDebounce` 훅 — 검색 입력 디바운싱
- 카테고리 필터링 — 카테고리별 아이템 수와 필터 버튼
- 페이지네이션 — API의 `page`/`size` 파라미터 활용
- 삭제 — `DELETE /api/items/:id`
- CSV 내보내기 — 사이트별 `/api/sites/:domain/export`

**API 호출**:
- `GET /api/sites` — 사이트 목록
- `GET /api/sites/:domain/items` — 사이트별 아이템 (카테고리, 검색, 페이지네이션)
- `DELETE /api/items/:id` — 아이템 삭제
- `GET /api/sites/:domain/export` — 사이트별 CSV

---

### 3.2 Backend

#### `main.py` (437줄)

**역할**: FastAPI 기반의 REST API 서버. 데이터 수집, 조회, 삭제, 내보내기 기능을 제공한다.

**SQLAlchemy 모델** (`CollectedItem`, 15개 컬럼):

| 컬럼 | 타입 | 설명 |
|------|------|------|
| `id` | String(36) | UUID, PK |
| `type` | String(20) | `text`, `element`, `wait`, `xhr` |
| `text` | Text | 수집된 텍스트 콘텐츠 |
| `tag` | String(50) | HTML 태그명 |
| `category` | String(20) | 카테고리 (기본값: `일반`) |
| `memo` | Text | 사용자 메모 |
| `url` | Text | 수집 페이지 URL |
| `domain` | String(255) | URL에서 추출한 도메인 (인덱스) |
| `path` | String(500) | URL에서 추출한 경로 |
| `title` | String(500) | 페이지 제목 |
| `href` | Text | 요소의 href 속성 |
| `src` | Text | 요소의 src 속성 |
| `selector` | String(500) | Wait-for CSS 셀렉터 |
| `xhr_url` | Text | 인터셉트된 XHR/Fetch URL |
| `collected_at` | DateTime | 수집 일시 (인덱스) |

**엔드포인트** (8개):

| 메소드 | 경로 | 설명 |
|--------|------|------|
| `POST` | `/api/collect` | 데이터 수집. URL에서 domain/path 자동 추출 |
| `GET` | `/api/stats` | 전체 통계 (총 수, 오늘 수, 최근 5건) |
| `GET` | `/api/items` | 전체 아이템 목록 (최신순) |
| `DELETE` | `/api/items/{item_id}` | 아이템 삭제 |
| `GET` | `/api/export/csv` | 전체 CSV 내보내기 (UTF-8 BOM) |
| `GET` | `/api/sites` | 도메인별 사이트 목록 (카테고리 분포, 페이지 제목 포함) |
| `GET` | `/api/sites/{domain}/items` | 사이트별 아이템 (카테고리 필터, 검색, 페이지네이션) |
| `GET` | `/api/sites/{domain}/export` | 사이트별 CSV 내보내기 |

**CORS**: 모든 오리진, 모든 메소드, 모든 헤더를 허용한다 (개발 환경 기준).

**자동 추출**: `collect` 엔드포인트에서 URL을 받으면 `urlparse()`로 `domain`과 `path`를 자동 추출하여 저장한다.

---

#### `migrate_v2.py` (46줄)

**역할**: v1에서 v2로의 멱등성(idempotent) SQLite 마이그레이션 스크립트.

**추가 컬럼** (4개): `domain`, `path`, `selector`, `xhr_url`

**후처리**: 기존 데이터의 `url`에서 `domain`을 추출하여 백필(backfill)한다.

**인덱스 생성** (3개): `domain`, `collected_at`, `category`에 인덱스를 생성한다.

---

#### `test_v2_api.py` (39줄)

**역할**: v2 API 엔드포인트의 통합 테스트. 모든 엔드포인트를 순차적으로 호출하여 정상 동작을 검증한다.

---

#### `requirements.txt`

의존성 패키지: `fastapi`, `uvicorn`, `sqlalchemy`, `pydantic`

---

#### `start.bat`

**역할**: 자동화된 서버 시작 스크립트.

실행 순서:
1. Python 가상환경(venv) 생성 (없는 경우)
2. 패키지 설치 (`pip install -r requirements.txt`)
3. 마이그레이션 실행 (`migrate_v2.py`)
4. 서버 시작 (`uvicorn main:app`)

---

## 4. 데이터 흐름 다이어그램

### 4.1 텍스트 선택 → 저장

```
사용자: 텍스트 드래그
    │
    ▼
[core.js] mouseup 이벤트
    │  window.getSelection()
    │  state.currentSelection = text
    ▼
[core.js] showToolbar(x, y)
    │  플로팅 툴바 표시
    │
사용자: "저장" 버튼 클릭
    │
    ▼
[core.js] handleSave()
    │  data = { type: 'text', text, category, url, title, timestamp }
    ▼
[core.js] saveData(data)
    │  chrome.runtime.sendMessage({ type: 'SAVE_DATA', data })
    ▼
[background.js] onMessage → SAVE_DATA
    │  saveToServer(data)
    │  fetch('POST /api/collect', data)
    ▼
[main.py] POST /api/collect
    │  extract_domain(url), extract_path(url)
    │  CollectedItem 생성
    ▼
[SQLite] INSERT INTO collected_items
    │
    ▼
응답: { status: 'ok', id: '...' }
    │  (실패 시: 오프라인 큐에 추가 → 2분 후 재시도)
    ▼
[core.js] showToast('저장 완료', 'success')
```

### 4.2 Pick Mode (요소 선택)

```
사용자: 🎯 버튼 클릭 또는 팝업에서 Pick Mode 활성화
    │
    ▼
[core.js] togglePickMode()
    │  _isPickMode = true
    │  document.body.style.cursor = 'crosshair'
    │  __dpDynamic.scanAllShadowRoots(document.body)
    ▼
사용자: 요소 위에 마우스 이동
    │
    ▼
[core.js] handleMouseover(e)
    │  e.target.classList.add('dp-highlight')  ← 노란 아웃라인
    ▼
사용자: 요소 클릭
    │
    ▼
[core.js] handlePickModeClick(e)
    │  e.preventDefault(), e.stopPropagation()
    ▼
[dynamic.js] captureElement(target, { source: 'pick', category })
    │  data = { type: 'element', text, tag, category, url, title, href, src }
    │  el.style.outline = '2px solid #10b981'  ← 초록 피드백 (800ms)
    ▼
[core.js] saveData(data)  ← __dpCore.saveData
    │  chrome.runtime.sendMessage({ type: 'SAVE_DATA', data })
    ▼
[background.js] → POST /api/collect → SQLite
```

### 4.3 Wait-for 모드 (요소 대기 자동 캡처)

```
사용자: 팝업에서 CSS 셀렉터, 타임아웃, 카테고리, 반복 설정
    │
    ▼
[popup.js] btn-wait-start 클릭
    │  chrome.tabs.sendMessage(tab.id, { type: 'REGISTER_WAIT_FOR', ... })
    ▼
[dynamic.js] onMessage → REGISTER_WAIT_FOR
    │  registerWaitFor({ selector, category, memo, timeoutMs, repeat })
    │
    ├─── (이미 존재하면) document.querySelector(selector)
    │        → captureElement() → 즉시 캡처
    │
    └─── (존재하지 않으면) __dpWaitTargets에 등록
         │  showProgressBar(timeoutMs)  ← 상단 프로그레스 바
         │  setTimeout(타임아웃 콜백, timeoutMs)
         ▼
[dynamic.js] MutationObserver 콜백
    │  handleDOMMutations(mutations)
    │  addedNodes 수집
    ▼
[dynamic.js] checkWaitForTargets(addedNodes)
    │  node.matches(selector) || node.querySelector(selector)
    │
    ├─── (매칭 성공)
    │        clearTimeout(timerId)
    │        captureElement(match, { source: 'wait', selector })
    │        hideProgressBar()
    │        showToast('대기 요소 캡처')
    │        repeat ? 타이머 재설정(60s) : 목록에서 제거
    │
    └─── (타임아웃)
             showToast('대기 시간 초과', 'error')
             hideProgressBar()
             목록에서 제거
```

### 4.4 XHR/Fetch 인터셉트

```
사용자: 팝업에서 XHR 인터셉트 토글 ON + URL 패턴 입력
    │
    ▼
[popup.js] interceptToggle.change
    │  chrome.storage.local.set({ interceptEnabled, interceptPatterns })
    │  chrome.tabs.sendMessage(tab.id, { type: 'SET_INTERCEPT', enabled, patterns })
    ▼
[interceptor.js] onMessage → SET_INTERCEPT
    │  interceptEnabled = true
    │  urlPatterns = ['*api/data*', ...]
    ▼
(웹 페이지의 JavaScript가 XHR 또는 fetch 요청 실행)
    │
    ├─── [XHR 경로]
    │    XMLHttpRequest.prototype.open  → __dpUrl에 URL 저장
    │    XMLHttpRequest.prototype.send  → matchesPattern(url)?
    │        → load 이벤트 리스너 등록
    │        → status 200-299 → handleInterceptedResponse()
    │
    └─── [Fetch 경로]
         window.fetch(input, init)
         → 원본 fetch 실행 (response 확보)
         → matchesPattern(url) && response.ok?
         → response.clone().text()
         → handleInterceptedResponse()
    │
    ▼
[interceptor.js] handleInterceptedResponse({ xhrUrl, method, responseText })
    │
    ├─── isSafeUrl(xhrUrl)?
    │    NO → console.warn('보안 차단') → 종료
    │
    ├─── responseText.length > 100KB?
    │    YES → chrome.runtime.sendMessage({ type: 'INTERCEPT_LARGE_RESPONSE' })
    │          → [background.js] → CONFIRM_LARGE_SAVE → [core.js] confirm() 다이얼로그
    │          → 승인 시 FORCE_SAVE_LARGE
    │
    └─── 정상 크기
         chrome.runtime.sendMessage({
           type: 'SAVE_DATA',
           data: { type: 'xhr', text: responseText, xhr_url, url, title }
         })
         → [background.js] → POST /api/collect → SQLite
```

---

## 5. 모듈 간 통신 프로토콜

### 5.1 메시지 타입 정리

#### Content Script → Background

| 메시지 타입 | 발신 | 데이터 | 용도 |
|------------|------|--------|------|
| `SAVE_DATA` | core.js, interceptor.js | `{ data: CollectRequest }` | 수집 데이터 저장 |
| `INTERCEPT_LARGE_RESPONSE` | interceptor.js | `{ url, size }` | 100KB 초과 응답 알림 |
| `FORCE_SAVE_LARGE` | core.js | `{ url }` | 대용량 저장 승인 |
| `FLUSH_QUEUE` | (수동 호출 시) | `{}` | 오프라인 큐 즉시 동기화 |
| `GET_STATS` | popup.js | `{}` | 통계 조회 |

#### Background → Content Script

| 메시지 타입 | 대상 | 데이터 | 용도 |
|------------|------|--------|------|
| `CONFIRM_LARGE_SAVE` | core.js | `{ url, sizeKb }` | 대용량 저장 확인 요청 |
| `SAVE_SUCCESS` | core.js | `{}` | 컨텍스트 메뉴 저장 성공 |
| `SAVE_QUEUED` | core.js | `{}` | 컨텍스트 메뉴 저장 큐 추가 |

#### Popup → Content Script

| 메시지 타입 | 대상 | 데이터 | 용도 |
|------------|------|--------|------|
| `TOGGLE_PICK_MODE` | core.js | `{}` | Pick Mode 토글 |
| `REGISTER_WAIT_FOR` | dynamic.js | `{ selector, timeoutMs, category, repeat }` | Wait-for 등록 |
| `CANCEL_WAIT_FOR` | dynamic.js | `{ selector }` | Wait-for 취소 |
| `SET_INTERCEPT` | interceptor.js | `{ enabled, patterns }` | XHR 인터셉트 설정 |

### 5.2 전역 객체

#### `window.__dpCore` (core.js가 노출)

| 프로퍼티/메서드 | 타입 | 설명 |
|----------------|------|------|
| `isPickMode` | getter/setter | Pick Mode 활성 상태 |
| `reinitialize()` | function | SPA 전환 시 UI/이벤트 재초기화 |
| `showToast(msg, type)` | function | 토스트 알림 표시 |
| `saveData(data)` | function | Background로 저장 요청 |
| `togglePickMode()` | function | Pick Mode 토글 |

#### `window.__dpDynamic` (dynamic.js가 노출)

| 메서드 | 설명 |
|--------|------|
| `registerWaitFor(options)` | Wait-for 대상 등록 |
| `captureElement(el, options)` | 요소 캡처 및 저장 |
| `scanAllShadowRoots(root)` | Shadow DOM 전체 스캔 |
| `applyPickModeHandlers(node)` | 노드에 Pick Mode 핸들러 적용 |

### 5.3 커스텀 이벤트

| 이벤트 | 발생 조건 | 수신자 | 동작 |
|--------|----------|--------|------|
| `dp:routechange` | SPA 라우트 전환 감지 시 (300ms 디바운스) | dynamic.js 내부 리스너 | `__dpCore.reinitialize()` 호출 |

---

## 6. 스크립트 주입 순서와 타이밍

Chrome의 Content Script 주입은 `manifest.json`의 `content_scripts` 배열 순서와 `run_at` 설정에 따라 결정된다.

### 주입 타임라인

```
페이지 로드 시작
    │
    ▼
[document_start] ─── HTML 파싱 시작 전
    │
    │  ① interceptor.js 주입
    │     - XHR.prototype.open/send 래핑
    │     - window.fetch 래핑
    │     - __dpXHRPatched, __dpFetchPatched 가드 설정
    │     - 기본 상태: interceptEnabled = false (비활성)
    │     - 이 시점에서 래핑이 완료되므로, 이후 페이지 스크립트의
    │       모든 XHR/fetch 호출이 래핑된 버전을 사용하게 됨
    │
    ▼
[HTML 파싱 진행] ─── 페이지 자체 <script> 태그 실행
    │     - 페이지의 JavaScript가 XHR/fetch를 사용하면
    │       이미 래핑된 프로토타입을 사용함
    │
    ▼
[document_end] ─── DOM 트리 구성 완료, DOMContentLoaded 직전
    │
    │  ② dynamic.js 주입
    │     - history.pushState/replaceState 래핑
    │     - popstate, hashchange 이벤트 리스너 등록
    │     - MutationObserver 시작 (document.body 감시)
    │     - window.__dpDynamic 노출
    │
    │  ③ core.js 주입 (dynamic.js 이후, 같은 그룹)
    │     - IIFE 즉시 실행
    │     - createToolbar(), createMemoContainer(), createToast()
    │     - registerEventListeners() (mouseup, keydown, mouseover, click)
    │     - window.__dpCore 노출
    │     - dynamic.js가 이미 로드되어 있으므로 __dpDynamic 참조 가능
    │
    │  ④ toolbar.css 주입 (같은 그룹)
    │     - .dp-highlight, 툴바, 토스트 스타일 적용
    │
    ▼
[DOMContentLoaded]
    │
    ▼
[load] ─── 모든 리소스 로드 완료
```

### 주입 순서가 중요한 이유

1. **interceptor.js는 반드시 `document_start`에서 실행**되어야 한다. 페이지의 JavaScript가 XHR이나 fetch를 사용하기 전에 프로토타입을 래핑해야 인터셉트가 가능하다. `document_end`에서 실행하면 이미 원본 프로토타입을 캐싱한 라이브러리의 요청을 놓칠 수 있다.

2. **dynamic.js는 core.js보다 먼저 로드**되어야 한다. core.js가 `window.__dpDynamic.captureElement()`를 호출하고, `dp:routechange` 이벤트에 의존하기 때문이다. 같은 그룹 내에서 배열 순서(`["dynamic.js", "core.js"]`)에 따라 순차 주입된다.

3. **core.js는 마지막에 로드**되어 `window.__dpCore`를 노출한다. dynamic.js의 라우트 전환 리스너가 `__dpCore.reinitialize()`를 호출하고, MutationObserver가 `__dpCore.isPickMode`를 확인하므로, core.js가 로드된 후에야 전체 시스템이 정상 동작한다.
