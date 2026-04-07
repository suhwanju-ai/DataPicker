# DataPicker - Technical Requirements Document (TRD)

> **버전:** 2.0.0  
> **작성일:** 2025-04-06  
> **작성자:** H&J International  
> **연관 문서:** PRD v2.0.0  
> **이전 버전:** v1.0.0  
> **상태:** Active  

---

## 변경 이력

| 버전 | 날짜 | 변경 내용 |
|------|------|----------|
| 2.0.0 | 2025-04-06 | 동적 사이트 엔진(SPA·MutationObserver·XHR 인터셉트·Shadow DOM), Site Space API, DB 스키마 확장 |
| 1.0.0 | 2025-01-01 | 최초 작성 |

---

## 목차

1. [시스템 아키텍처](#1-시스템-아키텍처)
2. [기술 스택](#2-기술-스택)
3. [동적 사이트 엔진 설계](#3-동적-사이트-엔진-설계)
4. [Chrome Extension 상세 설계](#4-chrome-extension-상세-설계)
5. [Backend API 상세 설계](#5-backend-api-상세-설계)
6. [데이터베이스 설계](#6-데이터베이스-설계)
7. [통신 프로토콜 및 인터페이스](#7-통신-프로토콜-및-인터페이스)
8. [오류 처리 전략](#8-오류-처리-전략)
9. [보안 설계](#9-보안-설계)
10. [성능 설계](#10-성능-설계)
11. [배포 및 설치](#11-배포-및-설치)
12. [테스트 전략](#12-테스트-전략)
13. [코딩 컨벤션](#13-코딩-컨벤션)

---

## 1. 시스템 아키텍처

### 1.1 전체 구조 (v2.0)

```
┌───────────────────────────────────────────────────────────────────┐
│                          Chrome Browser                           │
│                                                                   │
│  ┌─────────────┐   ┌───────────────────────────────────────────┐ │
│  │  Popup UI   │   │              Web Page (SPA/Static)        │ │
│  │  popup.html │   │                                           │ │
│  │  popup.js   │   │  ┌─────────────────────────────────────┐ │ │
│  └──────┬──────┘   │  │         Content Script Layer        │ │ │
│         │          │  │                                     │ │ │
│         │          │  │  ┌─────────────┐  ┌─────────────┐  │ │ │
│         │          │  │  │  core.js    │  │ dynamic.js  │  │ │ │
│         │          │  │  │ (툴바/저장) │  │ (동적엔진)  │  │ │ │
│         │          │  │  └──────┬──────┘  └──────┬──────┘  │ │ │
│         │          │  │         │                 │         │ │ │
│         │          │  │  ┌──────▼─────────────────▼──────┐  │ │ │
│         │          │  │  │         interceptor.js        │  │ │ │
│         │          │  │  │   (XHR/Fetch 인터셉트)        │  │ │ │
│         │          │  │  └───────────────────────────────┘  │ │ │
│         │          │  │         [Floating Toolbar]          │ │ │
│         │          │  └──────────────────┬──────────────────┘ │ │
│         │          └─────────────────────┼────────────────────┘ │
│         │                chrome.runtime  │                       │
│         └───────────────────┬────────────┘                       │
│                             │                                     │
│          ┌──────────────────▼──────────────────┐                 │
│          │      Background Service Worker       │                 │
│          │      background.js                   │                 │
│          │      - API 전송 + 오프라인 큐         │                 │
│          │      - 컨텍스트 메뉴                  │                 │
│          │      - 알람 기반 큐 동기화            │                 │
│          └──────────────────┬───────────────────┘                 │
└─────────────────────────────┼───────────────────────────────────-─┘
                              │ HTTP fetch
              ┌───────────────▼───────────────────┐
              │         FastAPI Backend            │
              │         main.py  :8000             │
              │                                   │
              │  /api/collect   /api/sites         │
              │  /api/items     /api/sites/{d}/…   │
              │  /api/stats     /api/export        │
              └───────────────┬───────────────────┘
                              │ SQLAlchemy ORM
                   ┌──────────▼──────────┐
                   │      SQLite DB      │
                   │   datapicker.db     │
                   └─────────────────────┘
```

### 1.2 동적 사이트 처리 흐름

```
[페이지 로드]
      │
      ▼
[content_script 주입]
      │
      ├─► [core.js]        플로팅 툴바 초기화
      ├─► [dynamic.js]     ① SPA 라우트 감지 시작
      │                    ② MutationObserver 시작
      │                    ③ 요소 대기 모드 대기
      └─► [interceptor.js] XHR/Fetch 인터셉트 (OFF by default)
                │
                │  [SPA 라우트 전환 감지]
                ▼
         [dynamic.js] 이전 툴바 제거 → core.js 재초기화
                │
                │  [DOM 변경 감지 - MutationObserver]
                ▼
         [dynamic.js] 새 요소에 이벤트 핸들러 재적용
                │
                │  [요소 대기 - waitFor 모드]
                ▼
         [dynamic.js] MutationObserver로 셀렉터 감시
                       → 요소 등장 시 자동 캡처 → saveData()
                │
                │  [XHR 인터셉트]
                ▼
         [interceptor.js] XHR.prototype.open 래핑
                          → URL 패턴 매칭
                          → 응답 가로채기 → saveData(type='xhr')
```

---

## 2. 기술 스택

### 2.1 Chrome Extension (v2.0 변경)

| 컴포넌트 | v1.0 | v2.0 |
|---------|------|------|
| Content Script 구조 | 단일 파일 `content_script.js` | `core.js` + `dynamic.js` + `interceptor.js` 분리 |
| 동적 DOM 감지 | 없음 | `MutationObserver` API |
| SPA 라우트 감지 | 없음 | History API 래핑 |
| XHR 인터셉트 | 없음 | `XMLHttpRequest.prototype` + `fetch` 래핑 |
| Shadow DOM | 미지원 | `composedPath()` + Shadow Root style 주입 |

### 2.2 Backend (v2.0 변경)

| 컴포넌트 | v1.0 | v2.0 |
|---------|------|------|
| DB 스키마 | 기존 컬럼 | `domain`, `path`, `selector`, `xhr_url` 추가 |
| 신규 API | - | `/api/sites`, `/api/sites/{domain}/*` |
| URL 파싱 | 없음 | `urllib.parse.urlparse` |

---

## 3. 동적 사이트 엔진 설계

### 3.1 모듈 분리 구조

```
chrome-extension/
├── manifest.json
├── core.js              ← 기존 content_script.js 역할 (툴바·저장)
├── dynamic.js           ← 동적 사이트 엔진 (NEW)
├── interceptor.js       ← XHR/Fetch 인터셉트 (NEW)
├── toolbar.css
├── background.js
├── popup.html / popup.js
└── backend/
    └── main.py
```

`manifest.json` content_scripts 수정:
```json
"content_scripts": [{
  "matches": ["<all_urls>"],
  "js": ["interceptor.js", "dynamic.js", "core.js"],
  "css": ["toolbar.css"],
  "run_at": "document_start"
}]
```

> `run_at: "document_start"` — XHR 인터셉트가 페이지 최초 요청부터 작동하도록 문서 파싱 전에 주입

---

### 3.2 dynamic.js – SPA 라우트 감지

현대 SPA는 `window.history.pushState()`로 URL을 바꾸며, `popstate` 이벤트만으로는 감지가 불완전하다. 두 방식을 모두 커버한다.

```javascript
/**
 * dynamic.js – SPA Route Detector + MutationObserver
 */

// ============================================================
// 1. History API 래핑 (pushState / replaceState)
// ============================================================
const _origPush    = history.pushState.bind(history);
const _origReplace = history.replaceState.bind(history);

function onRouteChange(newUrl) {
  console.debug('[DataPicker] 라우트 전환 감지:', newUrl);
  // 300ms 디바운스 – React/Vue의 연속 pushState 방지
  clearTimeout(window.__dpRouteTimer);
  window.__dpRouteTimer = setTimeout(() => {
    window.dispatchEvent(new CustomEvent('dp:routechange', {
      detail: { url: newUrl }
    }));
  }, 300);
}

history.pushState = function(...args) {
  _origPush(...args);
  onRouteChange(location.href);
};

history.replaceState = function(...args) {
  _origReplace(...args);
  onRouteChange(location.href);
};

// 브라우저 뒤로가기/앞으로가기
window.addEventListener('popstate', () => onRouteChange(location.href));

// core.js에서 구독
window.addEventListener('dp:routechange', () => {
  window.__dpCore?.reinitialize();  // core.js의 재초기화 함수 호출
});

// ============================================================
// 2. MutationObserver – 동적 DOM 변경 감지
// ============================================================
let mutationThrottleTimer = null;

const domObserver = new MutationObserver((mutations) => {
  // throttle: 100ms마다 한 번만 처리
  if (mutationThrottleTimer) return;
  mutationThrottleTimer = requestAnimationFrame(() => {
    mutationThrottleTimer = null;
    handleDOMMutations(mutations);
  });
});

function handleDOMMutations(mutations) {
  const addedNodes = [];
  for (const m of mutations) {
    for (const node of m.addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        addedNodes.push(node);
      }
    }
  }
  if (addedNodes.length === 0) return;

  // Pick Mode 활성화 중이면 새 요소에도 핸들러 적용
  if (window.__dpCore?.isPickMode) {
    for (const node of addedNodes) {
      applyPickModeHandlers(node);
    }
  }

  // Wait-for 셀렉터 체크
  checkWaitForTargets(addedNodes);
}

domObserver.observe(document.body || document.documentElement, {
  childList: true,
  subtree:   true,
});

// 페이지 이탈 시 반드시 해제 (메모리 누수 방지)
window.addEventListener('beforeunload', () => {
  domObserver.disconnect();
});

// ============================================================
// 3. Wait-for 모드 – 요소 등장 시 자동 캡처
// ============================================================

// 대기 중인 셀렉터 목록: [{ selector, category, memo, timeout, timerId, repeat }]
window.__dpWaitTargets = [];

function registerWaitFor({ selector, category = '일반', memo = '', timeoutMs = 10000, repeat = false }) {
  // 이미 DOM에 존재하면 즉시 캡처
  const existing = document.querySelector(selector);
  if (existing) {
    captureElement(existing, { category, memo, source: 'wait' });
    if (!repeat) return;
  }

  const target = {
    selector, category, memo, repeat,
    timerId: setTimeout(() => {
      // 타임아웃 초과
      window.__dpWaitTargets = window.__dpWaitTargets.filter(t => t !== target);
      window.__dpCore?.showToast(`대기 시간 초과: ${selector}`, 'error');
    }, timeoutMs),
  };
  window.__dpWaitTargets.push(target);
}

function checkWaitForTargets(addedNodes) {
  if (window.__dpWaitTargets.length === 0) return;

  for (const target of [...window.__dpWaitTargets]) {
    for (const node of addedNodes) {
      // 추가된 노드 자체 또는 그 하위에서 셀렉터 매칭
      const match = node.matches?.(target.selector)
        ? node
        : node.querySelector?.(target.selector);

      if (match) {
        clearTimeout(target.timerId);
        captureElement(match, {
          category: target.category,
          memo:     target.memo,
          source:   'wait',
          selector: target.selector,
        });

        if (!target.repeat) {
          window.__dpWaitTargets = window.__dpWaitTargets.filter(t => t !== target);
        } else {
          // 반복 모드: 타이머 재설정
          target.timerId = setTimeout(() => {}, 60000);
        }
        break;
      }
    }
  }
}

// ============================================================
// 4. Pick Mode – Shadow DOM 지원
// ============================================================
function applyPickModeHandlers(root) {
  // Shadow Root가 있는 경우 내부에도 핸들러 적용
  if (root.shadowRoot) {
    applyPickModeToShadow(root.shadowRoot);
  }
  // 하위 요소의 Shadow DOM도 순회
  root.querySelectorAll('*').forEach(el => {
    if (el.shadowRoot) applyPickModeToShadow(el.shadowRoot);
  });
}

function applyPickModeToShadow(shadowRoot) {
  // Shadow Root에 하이라이트 스타일 주입
  const style = document.createElement('style');
  style.textContent = '.dp-highlight { outline: 2px solid #f59e0b !important; outline-offset: 2px !important; }';
  shadowRoot.appendChild(style);

  shadowRoot.addEventListener('mouseover', (e) => {
    if (!window.__dpCore?.isPickMode) return;
    e.composedPath()[0]?.classList?.add('dp-highlight');
  }, true);

  shadowRoot.addEventListener('click', (e) => {
    if (!window.__dpCore?.isPickMode) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.composedPath()[0];
    captureElement(target, { source: 'pick' });
  }, true);
}

// ============================================================
// 5. 요소 캡처 공통 함수
// ============================================================
function captureElement(el, { category = '일반', memo = '', source = 'pick', selector = null } = {}) {
  const rect = el.getBoundingClientRect();
  const data = {
    type:      'element',
    text:      el.innerText?.trim() || el.getAttribute('alt') || el.getAttribute('value') || '',
    tag:       el.tagName?.toLowerCase(),
    category,
    memo,
    url:       location.href,
    title:     document.title,
    href:      el.href || null,
    src:       el.src  || null,
    selector,
    timestamp: new Date().toISOString(),
    source,    // 'pick' | 'wait'
  };

  // 시각 피드백
  el.style.outline = '2px solid #10b981';
  setTimeout(() => { el.style.outline = ''; }, 800);

  // 저장
  window.__dpCore?.saveData(data);
}

// 외부에서 사용할 수 있도록 노출
window.__dpDynamic = { registerWaitFor, captureElement };
```

---

### 3.3 interceptor.js – XHR / Fetch 인터셉트

> **주의**: `run_at: "document_start"`로 페이지 스크립트보다 먼저 실행되어야 인터셉트가 가능하다.

```javascript
/**
 * interceptor.js – XHR / Fetch 인터셉트
 * 기본값 OFF. 팝업에서 활성화 시 동작.
 */

let interceptEnabled = false;
let urlPatterns = [];  // glob 패턴 목록, 예: ['*.api.*/prices*']

// Background로부터 설정 동기화
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'SET_INTERCEPT') {
    interceptEnabled = msg.enabled;
    urlPatterns      = msg.patterns || [];
  }
});

// ============================================================
// 1. glob → RegExp 변환
// ============================================================
function globToRegex(glob) {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  return new RegExp(escaped.replace(/\*/g, '.*'));
}

function matchesAnyPattern(url) {
  return urlPatterns.some(p => globToRegex(p).test(url));
}

// ============================================================
// 2. XMLHttpRequest 래핑
// ============================================================
const _XHROpen = XMLHttpRequest.prototype.open;
const _XHRSend = XMLHttpRequest.prototype.send;

XMLHttpRequest.prototype.open = function(method, url, ...rest) {
  this.__dpUrl    = url;
  this.__dpMethod = method;
  return _XHROpen.call(this, method, url, ...rest);
};

XMLHttpRequest.prototype.send = function(body) {
  if (interceptEnabled && this.__dpUrl && matchesAnyPattern(this.__dpUrl)) {
    this.addEventListener('load', function() {
      if (this.status >= 200 && this.status < 300) {
        handleInterceptedResponse({
          xhrUrl:      this.__dpUrl,
          method:      this.__dpMethod,
          status:      this.status,
          responseText: this.responseText,
        });
      }
    });
  }
  return _XHRSend.call(this, body);
};

// ============================================================
// 3. fetch 래핑
// ============================================================
const _origFetch = window.fetch.bind(window);

window.fetch = async function(input, init) {
  const url = typeof input === 'string' ? input : input.url;
  const response = await _origFetch(input, init);

  if (interceptEnabled && matchesAnyPattern(url) && response.ok) {
    // 응답 body는 한 번만 읽을 수 있으므로 clone() 필수
    const cloned = response.clone();
    cloned.text().then(text => {
      handleInterceptedResponse({
        xhrUrl: url,
        method: init?.method || 'GET',
        status: response.status,
        responseText: text,
      });
    }).catch(() => {});
  }
  return response;
};

// ============================================================
// 4. 인터셉트 데이터 처리
// ============================================================
function handleInterceptedResponse({ xhrUrl, method, status, responseText }) {
  // 크기 제한 체크 (100KB)
  if (responseText.length > 100 * 1024) {
    chrome.runtime.sendMessage({
      type:    'INTERCEPT_LARGE_RESPONSE',
      url:     xhrUrl,
      size:    responseText.length,
    });
    return;
  }

  const data = {
    type:        'xhr',
    text:        responseText,
    category:    '기타',
    url:         location.href,
    title:       document.title,
    xhr_url:     xhrUrl,
    timestamp:   new Date().toISOString(),
  };

  chrome.runtime.sendMessage({ type: 'SAVE_DATA', data });
}
```

---

### 3.4 core.js 재초기화 인터페이스

`core.js`는 `window.__dpCore` 객체를 통해 다른 모듈과 통신한다.

```javascript
// core.js 에 추가되는 공개 인터페이스
window.__dpCore = {
  isPickMode:   false,
  reinitialize: reinitialize,   // SPA 라우트 전환 시 호출
  showToast:    showToast,      // 다른 모듈에서 토스트 표시
  saveData:     saveData,       // 다른 모듈에서 저장 호출
};

function reinitialize() {
  // 1. 기존 DOM 주입물 제거
  document.getElementById('datapicker-toolbar')?.remove();
  document.getElementById('dp-memo-container')?.remove();
  document.getElementById('datapicker-toast')?.remove();

  // 2. Pick Mode 초기화
  window.__dpCore.isPickMode = false;
  document.body.style.cursor = '';

  // 3. 현재 URL로 state 갱신
  state.currentUrl = location.href;

  // 4. 툴바 재생성
  createToolbar();
  createMemoContainer();
  createToast();

  console.debug('[DataPicker] 재초기화 완료:', location.href);
}
```

---

## 4. Chrome Extension 상세 설계

### 4.1 파일 구조 (v2.0)

```
chrome-extension/
├── manifest.json
├── core.js                  ← 플로팅 툴바, 저장, 이벤트 (v1의 content_script.js)
├── dynamic.js               ← SPA 감지, MutationObserver, Wait-for, Shadow DOM
├── interceptor.js           ← XHR/Fetch 인터셉트 (document_start 실행)
├── toolbar.css
├── background.js
├── popup.html
├── popup.js
└── icons/
```

### 4.2 manifest.json (v2.0)

```json
{
  "manifest_version": 3,
  "name": "DataPicker",
  "version": "2.0.0",
  "permissions": [
    "activeTab", "storage", "contextMenus", "scripting",
    "notifications", "alarms", "webNavigation"
  ],
  "host_permissions": ["<all_urls>"],
  "content_scripts": [
    {
      "matches":   ["<all_urls>"],
      "js":        ["interceptor.js"],
      "run_at":    "document_start"
    },
    {
      "matches":   ["<all_urls>"],
      "js":        ["dynamic.js", "core.js"],
      "css":       ["toolbar.css"],
      "run_at":    "document_end"
    }
  ],
  "background": { "service_worker": "background.js" },
  "action": { "default_popup": "popup.html" }
}
```

> `webNavigation` 권한: `webNavigation.onHistoryStateUpdated` 이벤트로 Background에서도 SPA 전환 감지 가능 (보조 수단)

### 4.3 팝업 UI 추가 요소 (v2.0)

```
[기존 팝업]
  ┌─────────────────────────┐
  │ 🎯 DataPicker           │
  │ ──────────────────────  │
  │ 전체 xxx  오늘 xx       │
  │ [요소 선택 모드]         │
  │ [데이터 보기] [CSV]      │
  │ 최근 저장 ...           │
  └─────────────────────────┘

[v2.0 추가 UI]
  ┌─────────────────────────┐
  │ ⚡ 동적 수집             │  ← 섹션 추가
  │ 요소 대기 모드           │
  │   셀렉터: [입력창]       │
  │   타임아웃: [5s▼]       │
  │   [대기 시작]            │
  │ ──────────────────────  │
  │ XHR 인터셉트   [OFF●]   │  ← 토글
  │   패턴: [*.api.*▼]      │
  └─────────────────────────┘
```

---

## 5. Backend API 상세 설계

### 5.1 기존 API (v1.0 유지)

`POST /api/collect`, `GET /api/stats`, `GET /api/items`, `DELETE /api/items/{id}`, `GET /api/export/csv`

### 5.2 v2.0 신규 API

#### GET /api/sites

```
Response 200:
{
  "total_sites": 8,
  "sites": [
    {
      "domain":      "n.news.naver.com",
      "count":       34,
      "categories":  { "뉴스": 28, "일반": 6 },
      "last_saved":  "2025-04-06T09:12:00",
      "page_titles": ["삼성전자 3분기 실적", "반도체 시장 전망"]
    }
    // ... 최근 저장순 정렬
  ]
}
```

#### GET /api/sites/{domain}/items

```
Query: category, search, page (default:1), size (default:30)

Response 200:
{
  "domain":          "n.news.naver.com",
  "total":           34,
  "page":            1,
  "category_counts": { "뉴스": 28, "일반": 6 },
  "items": [ CollectedItem[] ]
}
```

#### GET /api/sites/{domain}/export

```
Response 200:
  Content-Type: text/csv; charset=utf-8
  Content-Disposition: attachment; filename=datapicker_{domain}.csv
```

### 5.3 POST /api/collect – v2.0 확장 필드

```json
{
  "type":      "text | element | xhr | wait",
  "text":      "수집 텍스트 또는 JSON 직렬화",
  "tag":       "div",
  "category":  "일반",
  "memo":      "메모",
  "url":       "https://example.com/path",
  "title":     "페이지 제목",
  "selector":  ".product-price",
  "xhr_url":   "https://api.example.com/prices",
  "timestamp": "2025-04-06T12:00:00Z"
}
```

### 5.4 domain 자동 추출 로직

```python
from urllib.parse import urlparse

def extract_domain(url: str) -> str:
    try:
        return urlparse(url).netloc or url
    except Exception:
        return url or "unknown"

def extract_path(url: str) -> str:
    try:
        return urlparse(url).path or "/"
    except Exception:
        return "/"

# collect 엔드포인트에서 자동 처리
item = CollectedItem(
    ...
    domain = extract_domain(req.url or ""),
    path   = extract_path(req.url or ""),
)
```

---

## 6. 데이터베이스 설계

### 6.1 ERD (v2.0 확장)

```
collected_items
──────────────────────────────────────────────────────────
PK  id            VARCHAR(36)     UUID
    type          VARCHAR(20)     'text'|'element'|'xhr'|'wait'
    text          TEXT            수집 텍스트 / JSON
    tag           VARCHAR(50)     HTML 태그명
    category      VARCHAR(20)     카테고리
    memo          TEXT            메모
    url           TEXT            전체 URL (SPA 경로 포함)
    domain        VARCHAR(255)    추출된 도메인 ★ 신규 (INDEX)
    path          VARCHAR(500)    URL 경로 ★ 신규
    title         VARCHAR(500)    페이지 제목
    href          TEXT            요소 링크
    src           TEXT            미디어 URL
    selector      VARCHAR(500)    CSS 셀렉터 ★ 신규 (wait 모드)
    xhr_url       TEXT            원본 XHR URL ★ 신규
    collected_at  DATETIME        수집 일시 (UTC) (INDEX)
──────────────────────────────────────────────────────────
INDEX: domain, category, collected_at
```

### 6.2 SQLAlchemy 모델 (v2.0)

```python
class CollectedItem(Base):
    __tablename__ = "collected_items"

    id           = Column(String(36),  primary_key=True,
                          default=lambda: str(uuid.uuid4()))
    type         = Column(String(20),  nullable=False, default="text")
    text         = Column(Text,        nullable=True)
    tag          = Column(String(50),  nullable=True)
    category     = Column(String(20),  nullable=False, default="일반")
    memo         = Column(Text,        nullable=True)
    url          = Column(Text,        nullable=True)
    domain       = Column(String(255), nullable=True, index=True)   # ★ 신규
    path         = Column(String(500), nullable=True)               # ★ 신규
    title        = Column(String(500), nullable=True)
    href         = Column(Text,        nullable=True)
    src          = Column(Text,        nullable=True)
    selector     = Column(String(500), nullable=True)               # ★ 신규
    xhr_url      = Column(Text,        nullable=True)               # ★ 신규
    collected_at = Column(DateTime,    nullable=False,
                          default=datetime.utcnow, index=True)
```

### 6.3 마이그레이션 (v1.0 → v2.0)

기존 DB에 신규 컬럼을 추가해야 한다. SQLite는 `ALTER TABLE ADD COLUMN`을 지원한다.

```python
# migrate_v2.py – 한 번만 실행
import sqlite3

conn = sqlite3.connect('datapicker.db')
cur  = conn.cursor()

migrations = [
    "ALTER TABLE collected_items ADD COLUMN domain   VARCHAR(255)",
    "ALTER TABLE collected_items ADD COLUMN path     VARCHAR(500)",
    "ALTER TABLE collected_items ADD COLUMN selector VARCHAR(500)",
    "ALTER TABLE collected_items ADD COLUMN xhr_url  TEXT",
]

for sql in migrations:
    try:
        cur.execute(sql)
        print(f"✅ {sql}")
    except sqlite3.OperationalError as e:
        print(f"⏭️  이미 존재 (skip): {e}")

# 기존 데이터의 domain 컬럼 채우기
cur.execute("SELECT id, url FROM collected_items WHERE domain IS NULL")
rows = cur.fetchall()

from urllib.parse import urlparse
for row_id, url in rows:
    if url:
        domain = urlparse(url).netloc
        cur.execute(
            "UPDATE collected_items SET domain=?, path=? WHERE id=?",
            (domain, urlparse(url).path, row_id)
        )

conn.commit()
conn.close()
print(f"✅ {len(rows)}건 domain 컬럼 업데이트 완료")
```

---

## 7. 통신 프로토콜 및 인터페이스

### 7.1 Extension 내부 메시지 프로토콜 (v2.0 추가)

```javascript
// interceptor.js → background
{ type: 'SAVE_DATA',              data: CollectPayload }
{ type: 'INTERCEPT_LARGE_RESPONSE', url, size }

// popup → background → interceptor.js (relay)
{ type: 'SET_INTERCEPT', enabled: true, patterns: ['*.api.*'] }

// popup → content (dynamic.js)
{ type: 'REGISTER_WAIT_FOR', selector: '.price', timeoutMs: 10000, repeat: false }
{ type: 'CANCEL_WAIT_FOR',   selector: '.price' }

// background → popup (통계 응답)
{ type: 'GET_STATS' }  →  { total, today, recent[] }
```

### 7.2 popup → content_script 메시지 릴레이 패턴

Background는 Content Script에 직접 메시지를 전달할 수 없으므로, 팝업에서 `chrome.tabs.sendMessage`를 사용한다.

```javascript
// popup.js
async function sendToContentScript(message) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, message);
    window.close();
  }
}

document.getElementById('btn-start-wait').addEventListener('click', () => {
  sendToContentScript({
    type:       'REGISTER_WAIT_FOR',
    selector:   document.getElementById('wait-selector').value,
    timeoutMs:  parseInt(document.getElementById('wait-timeout').value) * 1000,
    repeat:     document.getElementById('wait-repeat').checked,
    category:   document.getElementById('wait-category').value,
  });
});
```

---

## 8. 오류 처리 전략

### 8.1 동적 사이트 오류 처리

| 상황 | 감지 방법 | 처리 |
|------|----------|------|
| SPA 재초기화 실패 | try-catch in `reinitialize()` | 오류 로그 + 재시도 1회 (500ms 후) |
| MutationObserver 콜백 오류 | 콜백 내부 try-catch | 오류 로그, Observer는 유지 |
| Wait-for 타임아웃 | setTimeout | 토스트 오류 알림, target 목록에서 제거 |
| XHR 인터셉트 파싱 오류 | try-catch in handleInterceptedResponse | 원본 응답에는 영향 없음, 오류 로그만 |
| fetch clone 실패 | .catch() | 조용히 무시 (원본 응답 보장) |
| Shadow DOM 접근 오류 | try-catch in applyPickModeToShadow | Closed Shadow Root는 패스 |

### 8.2 XHR 인터셉트 안전성 보장

```javascript
// fetch 래핑 시 원본 응답은 반드시 그대로 반환
window.fetch = async function(input, init) {
  const response = await _origFetch(input, init);  // 원본 먼저 호출
  try {
    if (interceptEnabled && ...) {
      response.clone().text().then(handleInterceptedResponse).catch(() => {});
      // clone() 실패해도 원본 response는 그대로 반환됨
    }
  } catch (e) {
    console.error('[DataPicker] 인터셉트 오류:', e);
    // 인터셉트 오류가 원본 요청에 영향 없음
  }
  return response;  // 항상 원본 반환
};
```

---

## 9. 보안 설계

### 9.1 XHR 인터셉트 보안 제약

```javascript
// 금융·인증 URL 패턴 자동 차단
const BLOCKED_URL_PATTERNS = [
  /auth|oauth|token|login|signin|payment|checkout|card/i,
  /password|secret|credential|api_key/i,
];

function isSafeUrl(url) {
  return !BLOCKED_URL_PATTERNS.some(p => p.test(url));
}

function handleInterceptedResponse({ xhrUrl, ...rest }) {
  if (!isSafeUrl(xhrUrl)) {
    console.warn('[DataPicker] 보안 URL 인터셉트 차단:', xhrUrl);
    return;
  }
  // ... 저장 진행
}
```

### 9.2 Shadow DOM 접근 제한

```javascript
function applyPickModeToShadow(shadowRoot) {
  // Closed shadow root는 null이므로 null 체크 필수
  if (!shadowRoot || shadowRoot.mode === 'closed') return;
  // Open shadow root만 접근
  // ...
}
```

### 9.3 SPA 라우트 래핑 충돌 방지

```javascript
// 중복 래핑 방지 (Extension 재로드 시)
if (!history.__dpPatched) {
  history.pushState    = patchedPushState;
  history.replaceState = patchedReplaceState;
  history.__dpPatched  = true;
}
```

---

## 10. 성능 설계

### 10.1 MutationObserver 최적화

```javascript
// requestAnimationFrame 기반 throttle
// 연속적인 DOM 변경 (무한 스크롤, 애니메이션)에서 CPU 폭주 방지

const domObserver = new MutationObserver((mutations) => {
  if (mutationThrottleTimer) return;          // 이미 예약됨
  mutationThrottleTimer = requestAnimationFrame(() => {
    mutationThrottleTimer = null;
    handleDOMMutations(mutations);            // 다음 프레임에 한 번만 처리
  });
});
```

**성능 영향 측정 기준:**
- 무한 스크롤 100개 항목 추가 시 CPU 사용률 < 1%
- MutationObserver 콜백 실행 시간 < 5ms per batch

### 10.2 SPA 라우트 전환 성능

```javascript
// 불필요한 재초기화 방지: URL이 실제로 바뀐 경우만 처리
let lastUrl = location.href;

function onRouteChange(newUrl) {
  if (newUrl === lastUrl) return;  // 같은 URL이면 스킵
  lastUrl = newUrl;

  clearTimeout(window.__dpRouteTimer);
  window.__dpRouteTimer = setTimeout(() => {
    window.__dpCore?.reinitialize();
  }, 300);   // 300ms 디바운스
}
```

### 10.3 Wait-for 모드 성능

MutationObserver를 이미 사용 중이므로 `setInterval` 폴링을 사용하지 않는다. 기존 Observer에 대기 체크 로직을 통합하여 추가 오버헤드를 최소화한다.

---

## 11. 배포 및 설치

### 11.1 설치 순서 (v2.0)

```bash
# 1. DB 마이그레이션 (기존 사용자)
cd backend
python migrate_v2.py

# 2. Backend 재시작
python main.py

# 3. Chrome Extension 업데이트
# chrome://extensions/ → DataPicker → "업데이트" 클릭
# 또는 폴더 재로드
```

### 11.2 신규 파일 목록 (v2.0)

```
chrome-extension/
├── dynamic.js           ← 신규
├── interceptor.js       ← 신규
└── backend/
    └── migrate_v2.py    ← 신규 (DB 마이그레이션)
```

---

## 12. 테스트 전략

### 12.1 동적 사이트 테스트 매트릭스

| 사이트 유형 | 대표 사이트 | 테스트 항목 |
|-----------|-----------|-----------|
| React SPA | 트위터(X), 노션 | 라우트 전환 후 툴바 재활성화 |
| Vue SPA | 유튜브 Studio | 라우트 전환, 동적 콘텐츠 |
| Next.js | Vercel 대시보드 | SSR + CSR 혼합 페이지 |
| 무한 스크롤 | 인스타그램, 쿠팡 | 스크롤 중 Pick Mode 유지 |
| Ajax 로딩 | 네이버 증권 | 실시간 시세 데이터 캡처 |
| Web Components | YouTube (Shadow DOM) | Shadow DOM 내부 요소 선택 |
| XHR API | 네이버 쇼핑 | 인터셉트 패턴 매칭, JSON 저장 |

### 12.2 추가 체크리스트 (v2.0)

```
[SPA 라우트 감지]
□ React Router v6 앱에서 링크 클릭 시 툴바 재초기화 확인
□ Next.js app router에서 Link 컴포넌트 전환 시 확인
□ 해시(#) 기반 라우팅(Vue Router hash mode)에서 확인
□ 브라우저 뒤로가기/앞으로가기 시 재초기화 확인
□ 300ms 디바운스 내 연속 pushState 호출 시 한 번만 재초기화 확인

[MutationObserver]
□ 무한 스크롤 100회 후 CPU 사용률 1% 이하 확인
□ Pick Mode 중 새 카드 로딩 시 하이라이트 적용 확인
□ 페이지 이탈 후 Observer disconnect 확인 (Memory Leak 없음)

[Wait-for 모드]
□ 셀렉터 입력 → 5초 대기 → 요소 로딩 → 자동 캡처 확인
□ 타임아웃 초과 시 토스트 오류 알림 확인
□ 이미 DOM에 존재하는 요소는 즉시 캡처 확인
□ 반복 모드에서 DOM 추가마다 계속 캡처 확인

[XHR 인터셉트]
□ 팝업 OFF → 인터셉트 동작 없음 확인
□ 팝업 ON + 패턴 매칭 → JSON 저장 확인
□ 100KB 초과 응답 → 사용자 확인 요청 확인
□ 금융 URL 패턴 → 자동 차단 확인
□ fetch clone() 실패 시 원본 요청 영향 없음 확인

[Shadow DOM]
□ YouTube 플레이어 Shadow DOM 내 요소 선택 확인
□ Closed Shadow Root 접근 시 오류 없이 패스 확인

[Site Space]
□ GET /api/sites 도메인 그룹핑 정확성 확인
□ SPA 전환 후 수집된 데이터의 domain 컬럼 올바르게 추출 확인
□ 사이트 카드 카테고리 분포 바 정확성 확인
□ 사이트별 CSV 내보내기 UTF-8 BOM 확인 (Excel 열림)
```

---

## 13. 코딩 컨벤션

### 13.1 모듈 네이밍 규칙

```javascript
// 전역 네임스페이스 접두사: __dp (DataPicker 전용)
window.__dpCore     // core.js 공개 인터페이스
window.__dpDynamic  // dynamic.js 공개 인터페이스
window.__dpRouteTimer  // 라우트 디바운스 타이머

// 모든 전역 노출은 최소화 (단 하나의 객체에 집약)
window.__dpCore = { isPickMode, reinitialize, showToast, saveData };
```

### 13.2 보안 민감 코드 주석

```javascript
// ⚠️ SECURITY: 이 함수는 원본 fetch를 래핑합니다.
// 반드시 원본 응답을 그대로 반환해야 합니다.
// 인터셉트 오류가 원본 요청에 영향을 주어서는 안 됩니다.
window.fetch = async function(input, init) { ... };
```

### 13.3 동적 처리 코드 필수 주석 패턴

```javascript
// [SPA] pushState 래핑 – Chrome Extension MV3 환경에서 유효
// [MO]  MutationObserver 핸들러 – RAF throttle 적용
// [WF]  Wait-for 셀렉터 처리 – 타임아웃 포함
// [XHR] Fetch/XHR 인터셉트 – 기본값 OFF, 사용자 명시 활성화 필요
```

---

## 부록 A. 동적 사이트 유형별 지원 전략 요약

| 유형 | 감지 방법 | 수집 방법 | 제약 |
|------|---------|---------|------|
| SPA 라우트 전환 | pushState/popstate 래핑 | 재초기화 후 기존 방식 | 없음 |
| 무한 스크롤 | MutationObserver | 새 요소에 핸들러 자동 적용 | 없음 |
| Ajax 지연 로딩 | MutationObserver + Wait-for | 요소 등장 시 자동 캡처 | 타임아웃 |
| XHR/Fetch 응답 | prototype 래핑 | 응답 인터셉트 저장 | 사용자 ON 필요, 100KB 제한 |
| Shadow DOM (Open) | composedPath() | 이벤트 캡처 모드 | 별도 style 주입 필요 |
| Shadow DOM (Closed) | 접근 불가 | 지원 안 함 | 브라우저 보안 정책 |
| Cross-origin iframe | 접근 불가 | 지원 안 함 | 브라우저 보안 정책 |

## 부록 B. Site Space API 쿼리 성능

`domain` 컬럼에 인덱스가 있으면 사이트별 그룹핑 쿼리가 O(n) → O(log n)으로 개선된다.

```sql
-- 인덱스 없을 때 (전체 스캔)
SELECT domain, COUNT(*) FROM collected_items GROUP BY domain;  -- O(n)

-- 인덱스 있을 때
CREATE INDEX ix_domain ON collected_items(domain);             -- 1회
SELECT domain, COUNT(*) FROM collected_items GROUP BY domain;  -- O(log n) per group
```

---

*Last updated: 2025-04-06 | v2.0.0*
