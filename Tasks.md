# DataPicker v2.0 – 구현 Tasks

> **기준 문서:** PRD v2.0.0 · TRD v2.0.0  
> **작성일:** 2025-04-06  
> **작성자:** H&J International  
> **총 태스크:** 68개  

---

## 진행 상태 범례

| 아이콘 | 의미 |
|--------|------|
| ✅ | 완료 (v1.0) |
| 🔄 | 진행 중 |
| ⬜ | 미시작 |
| 🔴 | 블로커 존재 |

---

## 태스크 ID 체계

```
EPIC-{에픽번호}-{태스크번호}
예: BE-01-03  →  Backend 에픽 01, 태스크 03
    EXT-02-01 →  Extension 에픽 02, 태스크 01
```

---

## 목차

- [EPIC 01 · 프로젝트 환경 재구성](#epic-01--프로젝트-환경-재구성)
- [EPIC 02 · DB 마이그레이션](#epic-02--db-마이그레이션)
- [EPIC 03 · Backend API 확장](#epic-03--backend-api-확장)
- [EPIC 04 · Extension 모듈 분리 (core.js)](#epic-04--extension-모듈-분리-corejs)
- [EPIC 05 · dynamic.js – SPA 라우트 감지](#epic-05--dynamicjs--spa-라우트-감지)
- [EPIC 06 · dynamic.js – MutationObserver](#epic-06--dynamicjs--mutationobserver)
- [EPIC 07 · dynamic.js – Wait-for 모드](#epic-07--dynamicjs--wait-for-모드)
- [EPIC 08 · dynamic.js – Shadow DOM 지원](#epic-08--dynamicjs--shadow-dom-지원)
- [EPIC 09 · interceptor.js – XHR/Fetch 인터셉트](#epic-09--interceptorjs--xhrfetch-인터셉트)
- [EPIC 10 · popup.js – 동적 수집 UI](#epic-10--popupjs--동적-수집-ui)
- [EPIC 11 · Site Space 대시보드 (React)](#epic-11--site-space-대시보드-react)
- [EPIC 12 · 통합 테스트 & QA](#epic-12--통합-테스트--qa)
- [의존성 맵](#의존성-맵)
- [스프린트 계획](#스프린트-계획)

---

## EPIC 01 · 프로젝트 환경 재구성

> 목적: v1.0 단일 파일 구조를 v2.0 멀티 모듈 구조로 전환

---

### ENV-01-01 ⬜ 파일 구조 재편성

**설명**  
기존 `content_script.js`를 `core.js`로 rename하고, 신규 파일 스캐폴딩

**작업 내용**
```
chrome-extension/
├── manifest.json          ← 수정 필요
├── core.js                ← content_script.js rename
├── dynamic.js             ← 신규 생성 (빈 파일)
├── interceptor.js         ← 신규 생성 (빈 파일)
├── toolbar.css            ← 유지
├── background.js          ← 유지
├── popup.html             ← 수정 필요
├── popup.js               ← 수정 필요
└── backend/
    ├── main.py            ← 수정 필요
    └── migrate_v2.py      ← 신규 생성
```

**완료 조건**
- [ ] `content_script.js` → `core.js` rename
- [ ] `dynamic.js`, `interceptor.js` 빈 파일 생성
- [ ] `migrate_v2.py` 빈 파일 생성
- [ ] Git commit: `chore: v2.0 파일 구조 재편성`

**의존성:** 없음  
**우선순위:** Must | **예상 소요:** 0.5h

---

### ENV-01-02 ⬜ manifest.json v2.0 업데이트

**설명**  
Content Scripts 분리 주입 설정, webNavigation 권한 추가

**변경 전 (v1.0)**
```json
"content_scripts": [{
  "matches": ["<all_urls>"],
  "js": ["content_script.js"],
  "css": ["toolbar.css"],
  "run_at": "document_end"
}]
```

**변경 후 (v2.0)**
```json
"content_scripts": [
  {
    "matches": ["<all_urls>"],
    "js": ["interceptor.js"],
    "run_at": "document_start"
  },
  {
    "matches": ["<all_urls>"],
    "js": ["dynamic.js", "core.js"],
    "css": ["toolbar.css"],
    "run_at": "document_end"
  }
],
"permissions": [
  "activeTab", "storage", "contextMenus",
  "scripting", "notifications", "alarms", "webNavigation"
]
```

**완료 조건**
- [ ] `interceptor.js`가 `document_start`로 주입됨을 확인
- [ ] `dynamic.js`, `core.js` 순서로 `document_end` 주입 확인
- [ ] `webNavigation` 권한 추가
- [ ] Chrome 확장 프로그램 재로드 후 오류 없음

**의존성:** ENV-01-01  
**우선순위:** Must | **예상 소요:** 0.5h

---

### ENV-01-03 ⬜ 개발 환경 검증

**설명**  
분리된 모듈 파일들이 올바른 순서로 실행되는지 console.log로 확인

**작업 내용**
```javascript
// interceptor.js 임시 로그
console.log('[DP] interceptor.js loaded at:', performance.now());

// dynamic.js 임시 로그
console.log('[DP] dynamic.js loaded at:', performance.now());

// core.js 임시 로그
console.log('[DP] core.js loaded at:', performance.now());
```

**완료 조건**
- [ ] 임의 페이지 방문 시 콘솔에 3개 로그가 순서대로 출력됨
- [ ] `interceptor` < `dynamic` < `core` 순서 확인

**의존성:** ENV-01-02  
**우선순위:** Must | **예상 소요:** 0.5h

---

## EPIC 02 · DB 마이그레이션

> 목적: 기존 SQLite DB에 v2.0 신규 컬럼 추가, 기존 데이터 domain 역산 처리

---

### DB-02-01 ⬜ migrate_v2.py 작성

**설명**  
기존 `datapicker.db`에 4개 신규 컬럼 추가 및 기존 데이터 domain 역산

**구현 코드**
```python
# backend/migrate_v2.py
import sqlite3
from urllib.parse import urlparse

def run_migration(db_path: str = "datapicker.db"):
    conn = sqlite3.connect(db_path)
    cur  = conn.cursor()

    # 1. 신규 컬럼 추가 (이미 존재하면 skip)
    new_columns = [
        ("domain",   "VARCHAR(255)"),
        ("path",     "VARCHAR(500)"),
        ("selector", "VARCHAR(500)"),
        ("xhr_url",  "TEXT"),
    ]
    for col_name, col_type in new_columns:
        try:
            cur.execute(f"ALTER TABLE collected_items ADD COLUMN {col_name} {col_type}")
            print(f"✅ 컬럼 추가: {col_name}")
        except sqlite3.OperationalError:
            print(f"⏭️  이미 존재 (skip): {col_name}")

    # 2. 기존 데이터 domain / path 역산 채우기
    cur.execute("SELECT id, url FROM collected_items WHERE domain IS NULL AND url IS NOT NULL")
    rows = cur.fetchall()
    updated = 0
    for row_id, url in rows:
        try:
            parsed = urlparse(url)
            cur.execute(
                "UPDATE collected_items SET domain=?, path=? WHERE id=?",
                (parsed.netloc, parsed.path, row_id)
            )
            updated += 1
        except Exception as e:
            print(f"⚠️  URL 파싱 실패 (id={row_id}): {e}")

    # 3. 인덱스 생성 (없으면 생성)
    for idx_name, col in [
        ("ix_domain",      "domain"),
        ("ix_collected_at","collected_at"),
        ("ix_category",    "category"),
    ]:
        try:
            cur.execute(f"CREATE INDEX {idx_name} ON collected_items({col})")
            print(f"✅ 인덱스 생성: {idx_name}")
        except sqlite3.OperationalError:
            print(f"⏭️  인덱스 이미 존재: {idx_name}")

    conn.commit()
    conn.close()
    print(f"\n🎉 마이그레이션 완료 — {updated}건 domain 컬럼 업데이트")

if __name__ == "__main__":
    run_migration()
```

**완료 조건**
- [ ] `python migrate_v2.py` 실행 시 오류 없음
- [ ] 기존 데이터 rows의 `domain` 컬럼에 올바른 값 채워짐 확인
- [ ] `sqlite3 datapicker.db ".schema"` 로 신규 컬럼 확인
- [ ] 2회 실행 시 "이미 존재" 메시지만 출력 (멱등성)

**의존성:** ENV-01-01  
**우선순위:** Must | **예상 소요:** 1h

---

### DB-02-02 ⬜ SQLAlchemy 모델 v2.0 업데이트

**설명**  
`main.py`의 `CollectedItem` 모델에 4개 신규 컬럼 추가

**변경 내용 (main.py)**
```python
class CollectedItem(Base):
    __tablename__ = "collected_items"
    # ... 기존 컬럼 유지 ...

    # ★ v2.0 신규 컬럼
    domain   = Column(String(255), nullable=True, index=True)
    path     = Column(String(500), nullable=True)
    selector = Column(String(500), nullable=True)
    xhr_url  = Column(Text,        nullable=True)
```

**완료 조건**
- [ ] `Base.metadata.create_all(engine)` 호출 시 신규 컬럼 포함된 테이블 생성
- [ ] 기존 데이터에 영향 없음 (컬럼 추가만, 삭제 없음)

**의존성:** DB-02-01  
**우선순위:** Must | **예상 소요:** 0.5h

---

### DB-02-03 ⬜ collect 엔드포인트 domain 자동 추출

**설명**  
`POST /api/collect` 수신 시 `url`로부터 `domain`, `path` 자동 추출 저장

**변경 내용 (main.py)**
```python
from urllib.parse import urlparse

def extract_domain(url: str) -> str:
    try:
        return urlparse(url).netloc or ""
    except Exception:
        return ""

def extract_path(url: str) -> str:
    try:
        return urlparse(url).path or "/"
    except Exception:
        return "/"

# CollectRequest 스키마에 신규 필드 추가
class CollectRequest(BaseModel):
    # ... 기존 필드 유지 ...
    selector: Optional[str] = None
    xhr_url:  Optional[str] = None

# collect() 엔드포인트 내부
item = CollectedItem(
    # ... 기존 필드 ...
    domain   = extract_domain(req.url or ""),
    path     = extract_path(req.url or ""),
    selector = req.selector,
    xhr_url  = req.xhr_url,
)
```

**완료 조건**
- [ ] `POST /api/collect` 호출 후 DB에서 `domain` 컬럼 값 확인
- [ ] URL이 없는 경우 `domain = ""` 저장 (오류 없음)
- [ ] SPA 경로(`/products/123`) 포함된 URL의 `path` 정확히 추출

**의존성:** DB-02-02  
**우선순위:** Must | **예상 소요:** 1h

---

## EPIC 03 · Backend API 확장

> 목적: Site Space 기능을 위한 3개 신규 API 엔드포인트 구현

---

### BE-03-01 ⬜ GET /api/sites 구현

**설명**  
도메인별 수집 현황 목록 반환. 최근 저장순 정렬.

**구현 코드**
```python
@app.get("/api/sites")
def get_sites():
    with Session(engine) as session:
        all_items = session.query(
            CollectedItem.url,
            CollectedItem.domain,
            CollectedItem.title,
            CollectedItem.category,
            CollectedItem.collected_at,
        ).all()

    # 도메인 기준 집계
    site_map: dict = {}
    for row in all_items:
        domain = row.domain or extract_domain(row.url or "") or "unknown"
        if domain not in site_map:
            site_map[domain] = {
                "domain":      domain,
                "count":       0,
                "categories":  {},
                "last_saved":  None,
                "page_titles": set(),
            }
        s = site_map[domain]
        s["count"] += 1
        s["categories"][row.category] = s["categories"].get(row.category, 0) + 1
        if row.title:
            s["page_titles"].add(row.title)
        if s["last_saved"] is None or row.collected_at > s["last_saved"]:
            s["last_saved"] = row.collected_at

    result = [
        {
            "domain":      s["domain"],
            "count":       s["count"],
            "categories":  s["categories"],
            "last_saved":  s["last_saved"].isoformat() if s["last_saved"] else None,
            "page_titles": list(s["page_titles"])[:5],
        }
        for s in site_map.values()
    ]
    result.sort(key=lambda x: x["last_saved"] or "", reverse=True)
    return {"sites": result, "total_sites": len(result)}
```

**완료 조건**
- [ ] 응답에 `sites` 배열 + `total_sites` 정수 포함
- [ ] 각 사이트 항목에 `domain`, `count`, `categories`, `last_saved`, `page_titles` 포함
- [ ] 최근 저장순 정렬 확인
- [ ] 데이터 없을 때 `{"sites": [], "total_sites": 0}` 반환

**의존성:** DB-02-03  
**우선순위:** Must | **예상 소요:** 1.5h

---

### BE-03-02 ⬜ GET /api/sites/{domain}/items 구현

**설명**  
특정 사이트의 수집 항목 조회 (카테고리 필터, 키워드 검색, 페이지네이션)

**구현 코드**
```python
@app.get("/api/sites/{domain}/items")
def get_site_items(
    domain:   str,
    category: Optional[str] = None,
    search:   Optional[str] = None,
    page:     int = 1,
    size:     int = 30,
):
    with Session(engine) as session:
        # domain 컬럼 우선, 없으면 url LIKE 폴백
        query = session.query(CollectedItem).filter(
            (CollectedItem.domain == domain) |
            CollectedItem.url.contains(domain)
        )
        if category:
            query = query.filter(CollectedItem.category == category)
        if search:
            query = query.filter(
                CollectedItem.text.contains(search) |
                CollectedItem.memo.contains(search)
            )
        total = query.count()
        items = (query
            .order_by(CollectedItem.collected_at.desc())
            .offset((page - 1) * size)
            .limit(size)
            .all()
        )
        # 카테고리 분포
        cat_query = session.query(
            CollectedItem.category,
            func.count(CollectedItem.id)
        ).filter(
            (CollectedItem.domain == domain) |
            CollectedItem.url.contains(domain)
        ).group_by(CollectedItem.category).all()

    return {
        "domain":          domain,
        "total":           total,
        "page":            page,
        "category_counts": {cat: cnt for cat, cnt in cat_query},
        "items": [
            {
                "id":           i.id,
                "type":         i.type,
                "text":         i.text,
                "tag":          i.tag,
                "category":     i.category,
                "memo":         i.memo,
                "url":          i.url,
                "title":        i.title,
                "href":         i.href,
                "selector":     i.selector,
                "xhr_url":      i.xhr_url,
                "collected_at": i.collected_at.isoformat(),
            }
            for i in items
        ],
    }
```

**완료 조건**
- [ ] `category` 파라미터 없을 때 전체 항목 반환
- [ ] `search` 파라미터로 텍스트·메모 검색 동작
- [ ] `page=2&size=10` 페이지네이션 동작
- [ ] `category_counts` 딕셔너리 정확성 확인

**의존성:** DB-02-03  
**우선순위:** Must | **예상 소요:** 2h

---

### BE-03-03 ⬜ GET /api/sites/{domain}/export 구현

**설명**  
특정 사이트 데이터만 CSV 내보내기 (UTF-8 BOM)

**구현 코드**
```python
@app.get("/api/sites/{domain}/export")
def export_site_csv(domain: str):
    with Session(engine) as session:
        items = (session.query(CollectedItem)
            .filter(
                (CollectedItem.domain == domain) |
                CollectedItem.url.contains(domain)
            )
            .order_by(CollectedItem.collected_at.desc())
            .all()
        )
    output = io.StringIO()
    output.write('\ufeff')   # UTF-8 BOM
    writer = csv.writer(output)
    writer.writerow(["ID","유형","텍스트","카테고리","메모",
                     "URL","제목","셀렉터","XHR URL","수집일시"])
    for i in items:
        writer.writerow([
            i.id, i.type, i.text, i.category, i.memo,
            i.url, i.title, i.selector, i.xhr_url,
            i.collected_at.strftime("%Y-%m-%d %H:%M:%S")
        ])
    output.seek(0)
    safe = domain.replace("/","_").replace(":","")
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition":
                 f"attachment; filename=datapicker_{safe}.csv"}
    )
```

**완료 조건**
- [ ] 다운로드된 CSV를 Excel에서 열었을 때 한글 깨짐 없음
- [ ] 해당 도메인 항목만 포함 확인
- [ ] `selector`, `xhr_url` 컬럼이 CSV에 포함됨

**의존성:** BE-03-02  
**우선순위:** Should | **예상 소요:** 1h

---

### BE-03-04 ⬜ Backend API 통합 테스트

**설명**  
Swagger UI(`/docs`) 및 Python으로 신규 API 3개 검증

**검증 시나리오**
```python
# test_v2_api.py
import requests

BASE = "http://localhost:8000"

# 1. 수집 샘플 데이터 삽입
for domain in ["news.ycombinator.com", "github.com"]:
    requests.post(f"{BASE}/api/collect", json={
        "type": "text", "text": f"테스트 {domain}",
        "category": "일반", "url": f"https://{domain}/page/1",
    })

# 2. /api/sites 검증
r = requests.get(f"{BASE}/api/sites")
assert r.status_code == 200
assert r.json()["total_sites"] >= 2

# 3. /api/sites/{domain}/items 검증
r = requests.get(f"{BASE}/api/sites/github.com/items")
assert r.status_code == 200
assert r.json()["total"] >= 1

# 4. /api/sites/{domain}/export 검증
r = requests.get(f"{BASE}/api/sites/github.com/export")
assert r.status_code == 200
assert "text/csv" in r.headers["Content-Type"]

print("✅ 모든 API 테스트 통과")
```

**완료 조건**
- [ ] 테스트 스크립트 오류 없이 통과
- [ ] Swagger UI에서 3개 엔드포인트 문서 자동 생성 확인

**의존성:** BE-03-01, BE-03-02, BE-03-03  
**우선순위:** Must | **예상 소요:** 1h

---

## EPIC 04 · Extension 모듈 분리 (core.js)

> 목적: 기존 content_script.js → core.js 로 전환, 외부 모듈과의 인터페이스 공개

---

### EXT-04-01 ⬜ window.__dpCore 인터페이스 추가

**설명**  
`core.js` 내부 함수를 다른 모듈(`dynamic.js`, `interceptor.js`)에서 호출할 수 있도록 전역 객체 노출

**추가 코드 (core.js 하단)**
```javascript
// ============================================================
// 모듈 간 공개 인터페이스
// ============================================================
window.__dpCore = {
  isPickMode:   false,        // dynamic.js에서 읽기
  reinitialize: reinitialize, // dynamic.js에서 SPA 전환 시 호출
  showToast:    showToast,    // 다른 모듈에서 토스트 표시
  saveData:     saveData,     // interceptor.js, dynamic.js에서 저장 호출
};
```

**완료 조건**
- [ ] 콘솔에서 `window.__dpCore.isPickMode` 접근 가능
- [ ] `window.__dpCore.showToast('테스트', 'info')` 호출 시 토스트 표시
- [ ] `reinitialize()`가 toolbar/toast DOM을 재생성함을 확인

**의존성:** ENV-01-01  
**우선순위:** Must | **예상 소요:** 1h

---

### EXT-04-02 ⬜ reinitialize() 함수 구현

**설명**  
SPA 라우트 전환 시 호출되는 재초기화 함수. 기존 DOM 주입물을 제거하고 새로 생성.

**구현 코드 (core.js)**
```javascript
function reinitialize() {
  // 1. 기존 DOM 주입물 완전 제거
  ['datapicker-toolbar', 'dp-memo-container',
   'datapicker-toast', 'datapicker-progress'].forEach(id => {
    document.getElementById(id)?.remove();
  });

  // 2. 이벤트 리스너 재설정
  document.removeEventListener('mouseup', handleMouseUp);
  document.removeEventListener('keydown', handleKeydown);
  document.removeEventListener('mouseup', handleMouseUp);

  // 3. 상태 초기화
  state.currentSelection   = null;
  state.currentUrl         = location.href;
  window.__dpCore.isPickMode = false;
  document.body.style.cursor = '';

  // 4. DOM 재생성 + 이벤트 재등록
  createToolbar();
  createMemoContainer();
  createToast();
  registerEventListeners();

  console.debug('[DataPicker] reinitialize() 완료:', location.href);
}
```

**완료 조건**
- [ ] `window.__dpCore.reinitialize()` 수동 호출 후 툴바가 사라졌다 다시 나타남
- [ ] 이전 페이지의 토스트/메모창이 남아있지 않음
- [ ] 재초기화 후 텍스트 선택 → 툴바 정상 동작

**의존성:** EXT-04-01  
**우선순위:** Must | **예상 소요:** 1.5h

---

### EXT-04-03 ⬜ 이벤트 리스너 등록 함수 분리

**설명**  
`reinitialize()` 호출 시 재등록이 가능하도록 이벤트 리스너를 별도 함수로 분리

**리팩터링 방향**
```javascript
// 기존: 파일 하단에 직접 addEventListener 나열
// 변경: registerEventListeners() 함수로 묶기

function registerEventListeners() {
  document.addEventListener('mouseup', handleMouseUp);
  document.addEventListener('keydown', handleKeydown);
  document.addEventListener('mouseover', handleMouseover);
  document.addEventListener('click', handlePickModeClick, true);
}

// 초기 로딩 시 + reinitialize() 내부에서 호출
registerEventListeners();
```

**완료 조건**
- [ ] 리팩터링 후 기존 v1.0 기능 회귀 없음 (텍스트 선택, 저장, ESC 닫기)
- [ ] `reinitialize()` 후 이벤트 중복 등록 없음 (removeEventListener 확인)

**의존성:** EXT-04-01  
**우선순위:** Must | **예상 소요:** 1h

---

## EPIC 05 · dynamic.js – SPA 라우트 감지

---

### DYN-05-01 ⬜ History API 래핑 구현

**설명**  
`pushState` / `replaceState` 함수를 래핑하여 SPA 라우트 전환 감지

**구현 코드 (dynamic.js)**
```javascript
// 중복 패치 방지 (Extension 재로드 시 이중 래핑 방지)
if (!history.__dpPatched) {
  const _origPush    = history.pushState.bind(history);
  const _origReplace = history.replaceState.bind(history);

  history.pushState = function(...args) {
    _origPush(...args);
    onRouteChange(location.href);
  };
  history.replaceState = function(...args) {
    _origReplace(...args);
    onRouteChange(location.href);
  };
  history.__dpPatched = true;
}

// 브라우저 뒤로/앞으로
window.addEventListener('popstate', () => onRouteChange(location.href));
```

**완료 조건**
- [ ] React Router 앱에서 링크 클릭 시 콘솔에 `[DataPicker] 라우트 전환 감지:` 출력
- [ ] 뒤로가기/앞으로가기 시 동일하게 감지
- [ ] Extension 비활성화 후 재활성화 시 이중 래핑 없음 (`__dpPatched` 체크)

**의존성:** ENV-01-03  
**우선순위:** Must | **예상 소요:** 1.5h

---

### DYN-05-02 ⬜ 라우트 변경 시 재초기화 연동

**설명**  
URL 변경 감지 후 300ms 디바운스 처리 → `core.js`의 `reinitialize()` 호출

**구현 코드 (dynamic.js)**
```javascript
let lastUrl = location.href;

function onRouteChange(newUrl) {
  if (newUrl === lastUrl) return;  // 동일 URL 스킵
  lastUrl = newUrl;

  clearTimeout(window.__dpRouteTimer);
  window.__dpRouteTimer = setTimeout(() => {
    window.dispatchEvent(
      new CustomEvent('dp:routechange', { detail: { url: newUrl } })
    );
  }, 300);
}

window.addEventListener('dp:routechange', () => {
  window.__dpCore?.reinitialize();
});
```

**완료 조건**
- [ ] SPA 링크 클릭 후 300ms 내에 툴바 재초기화
- [ ] 연속으로 3번 빠르게 링크 클릭 시 마지막 URL에서 1회만 재초기화
- [ ] `newUrl === lastUrl` 조건으로 동일 URL 재방문 시 재초기화 안 함

**의존성:** DYN-05-01, EXT-04-02  
**우선순위:** Must | **예상 소요:** 1h

---

### DYN-05-03 ⬜ SPA 재초기화 검증 (주요 사이트)

**설명**  
대표적인 SPA 사이트에서 라우트 전환 후 툴바 동작 검증

**검증 대상**
| 사이트 | 라우팅 방식 | 확인 사항 |
|--------|-----------|---------|
| Twitter(X) | React Router | 트윗 클릭 → 상세 이동 → 텍스트 선택 툴바 동작 |
| YouTube | Custom Router | 영상 클릭 → URL 변경 → 툴바 재활성화 |
| GitHub | Turbo/PJAX | 파일 클릭 → 페이지 변경 → 선택 툴바 동작 |
| Notion | Next.js | 문서 이동 → 재초기화 → 텍스트 선택 동작 |

**완료 조건**
- [ ] 위 4개 사이트 모두 라우트 전환 후 툴바 정상 동작
- [ ] 메모리 누수 없음 (Chrome DevTools Memory 탭 확인)

**의존성:** DYN-05-02  
**우선순위:** Must | **예상 소요:** 2h

---

## EPIC 06 · dynamic.js – MutationObserver

---

### DYN-06-01 ⬜ MutationObserver 초기화 및 throttle

**설명**  
DOM 변경 감지 Observer 설정, RAF 기반 throttle 적용

**구현 코드 (dynamic.js)**
```javascript
let mutationThrottleTimer = null;

const domObserver = new MutationObserver((mutations) => {
  if (mutationThrottleTimer) return;  // 이미 예약됨 → 스킵
  mutationThrottleTimer = requestAnimationFrame(() => {
    mutationThrottleTimer = null;
    handleDOMMutations(mutations);
  });
});

// document.body가 없을 경우 대비 (document_end이므로 보통 존재)
const observeTarget = document.body || document.documentElement;
domObserver.observe(observeTarget, {
  childList: true,   // 자식 노드 추가/삭제 감지
  subtree:   true,   // 전체 하위 트리 감지
});

// 페이지 이탈 시 Observer 해제 (메모리 누수 방지)
window.addEventListener('beforeunload', () => {
  domObserver.disconnect();
  console.debug('[DataPicker] MutationObserver disconnected');
});
```

**완료 조건**
- [ ] 무한 스크롤 페이지(쿠팡)에서 스크롤 시 콘솔에 DOM 변경 로그 확인
- [ ] 100개 항목 연속 추가 시 CPU 사용률 1% 이하 유지 (DevTools Performance)
- [ ] 탭 닫기 시 `MutationObserver disconnected` 로그 확인

**의존성:** ENV-01-03  
**우선순위:** Must | **예상 소요:** 1.5h

---

### DYN-06-02 ⬜ Pick Mode 핸들러 신규 요소 적용

**설명**  
MutationObserver 콜백에서 새로 추가된 요소에 Pick Mode 핸들러 자동 적용

**구현 코드 (dynamic.js)**
```javascript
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

  // Pick Mode가 켜져 있으면 새 요소에도 핸들러 등록
  if (window.__dpCore?.isPickMode) {
    for (const node of addedNodes) {
      applyPickModeHandlers(node);
    }
  }

  // Wait-for 셀렉터 체크 (EPIC 07)
  checkWaitForTargets(addedNodes);
}
```

**완료 조건**
- [ ] 무한 스크롤 페이지에서 Pick Mode 활성화 → 스크롤 → 새로 로딩된 요소 클릭 시 캡처
- [ ] Pick Mode 비활성화 중에는 새 요소에 핸들러 등록 안 됨

**의존성:** DYN-06-01, EXT-04-01  
**우선순위:** Must | **예상 소요:** 1h

---

## EPIC 07 · dynamic.js – Wait-for 모드

---

### DYN-07-01 ⬜ registerWaitFor() 함수 구현

**설명**  
CSS 셀렉터 등록 → 요소 DOM 등장 시 자동 캡처

**구현 코드 (dynamic.js)**
```javascript
window.__dpWaitTargets = [];

function registerWaitFor({
  selector, category = '일반', memo = '',
  timeoutMs = 10000, repeat = false
}) {
  // 이미 DOM에 존재하면 즉시 캡처
  const existing = document.querySelector(selector);
  if (existing) {
    captureElement(existing, { category, memo, source: 'wait', selector });
    if (!repeat) return;
  }

  // 타임아웃 타이머
  const target = { selector, category, memo, repeat, timerId: null };
  target.timerId = setTimeout(() => {
    window.__dpWaitTargets = window.__dpWaitTargets.filter(t => t !== target);
    window.__dpCore?.showToast(`⏱ 대기 시간 초과: ${selector}`, 'error');
    hideProgressBar();
  }, timeoutMs);

  window.__dpWaitTargets.push(target);
  showProgressBar(timeoutMs);  // 진행 바 표시 (DYN-07-03)
}

// 외부 노출
window.__dpDynamic = {
  registerWaitFor,
  captureElement,
};
```

**완료 조건**
- [ ] Ajax 로딩 페이지에서 셀렉터 등록 → 데이터 로딩 완료 시 자동 저장
- [ ] 이미 존재하는 요소는 즉시 캡처
- [ ] 10초 후 요소가 안 나타나면 오류 토스트 + 대기 목록에서 제거

**의존성:** DYN-06-01  
**우선순위:** Must | **예상 소요:** 2h

---

### DYN-07-02 ⬜ checkWaitForTargets() MutationObserver 통합

**설명**  
`handleDOMMutations()`에 셀렉터 매칭 로직 통합 (setInterval 폴링 없이 Observer만 사용)

**구현 코드 (dynamic.js)**
```javascript
function checkWaitForTargets(addedNodes) {
  if (window.__dpWaitTargets.length === 0) return;

  for (const target of [...window.__dpWaitTargets]) {
    for (const node of addedNodes) {
      const match =
        node.matches?.(target.selector)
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
        hideProgressBar();

        if (!target.repeat) {
          window.__dpWaitTargets =
            window.__dpWaitTargets.filter(t => t !== target);
        }
        break;
      }
    }
  }
}
```

**완료 조건**
- [ ] 네이버 증권 실시간 시세 셀렉터 등록 → 갱신 시 자동 캡처
- [ ] `repeat: true` 모드에서 DOM 추가마다 계속 캡처
- [ ] setInterval 사용 없음 (Observer 통합 확인)

**의존성:** DYN-07-01, DYN-06-01  
**우선순위:** Must | **예상 소요:** 1.5h

---

### DYN-07-03 ⬜ Wait-for 진행 바 UI 구현

**설명**  
대기 중 페이지 상단에 얇은 진행 바 표시, 타임아웃 시 사라짐

**구현 코드 (core.js 또는 dynamic.js)**
```javascript
function showProgressBar(timeoutMs) {
  let bar = document.getElementById('datapicker-progress');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'datapicker-progress';
    bar.style.cssText = `
      position: fixed; top: 0; left: 0; z-index: 2147483647;
      height: 3px; background: #6366f1; width: 100%;
      transform-origin: left;
      animation: dpProgress ${timeoutMs}ms linear forwards;
    `;
    document.head.insertAdjacentHTML('beforeend', `
      <style>
        @keyframes dpProgress {
          from { transform: scaleX(1); }
          to   { transform: scaleX(0); }
        }
      </style>
    `);
    document.body.prepend(bar);
  }
}

function hideProgressBar() {
  document.getElementById('datapicker-progress')?.remove();
}
```

**완료 조건**
- [ ] 대기 모드 등록 시 상단에 보라색 진행 바가 타임아웃 방향으로 줄어듦
- [ ] 캡처 성공 또는 타임아웃 시 진행 바 사라짐
- [ ] 원본 페이지 레이아웃에 영향 없음 (`position: fixed`)

**의존성:** DYN-07-01  
**우선순위:** Should | **예상 소요:** 1h

---

## EPIC 08 · dynamic.js – Shadow DOM 지원

---

### DYN-08-01 ⬜ Shadow Root 감지 및 스타일 주입

**설명**  
Pick Mode 진입 시 페이지 내 모든 Shadow Root에 하이라이트 CSS 주입

**구현 코드 (dynamic.js)**
```javascript
// Shadow Root에 DP 스타일 주입
function injectShadowStyle(shadowRoot) {
  if (!shadowRoot || shadowRoot.__dpStyled) return;
  const style = document.createElement('style');
  style.textContent = `
    .dp-highlight {
      outline: 2px solid #f59e0b !important;
      outline-offset: 2px !important;
      cursor: crosshair !important;
    }
  `;
  shadowRoot.appendChild(style);
  shadowRoot.__dpStyled = true;
}

// 페이지 전체 Shadow Root 순회
function scanAllShadowRoots(root = document.body) {
  root.querySelectorAll('*').forEach(el => {
    if (el.shadowRoot && el.shadowRoot.mode === 'open') {
      injectShadowStyle(el.shadowRoot);
      scanAllShadowRoots(el.shadowRoot);  // 중첩 Shadow DOM 재귀
    }
  });
}
```

**완료 조건**
- [ ] YouTube 플레이어 컨트롤 위에 마우스 오버 시 노란 하이라이트
- [ ] Closed Shadow Root(`mode === 'closed'`)는 접근 시도 없음
- [ ] 스타일 중복 주입 없음 (`__dpStyled` 플래그)

**의존성:** DYN-06-01  
**우선순위:** Must | **예상 소요:** 2h

---

### DYN-08-02 ⬜ Shadow DOM 이벤트 핸들러 등록

**설명**  
Shadow Root에 mouseover/click 이벤트 캡처 모드 등록, `composedPath()`로 실제 타겟 추출

**구현 코드 (dynamic.js)**
```javascript
function applyPickModeToShadow(shadowRoot) {
  if (!shadowRoot || shadowRoot.mode !== 'open') return;
  injectShadowStyle(shadowRoot);

  // 캡처 모드(3번째 인자 true)로 이벤트가 Shadow 경계를 넘어 동작
  shadowRoot.addEventListener('mouseover', (e) => {
    if (!window.__dpCore?.isPickMode) return;
    const target = e.composedPath()[0];
    shadowRoot.querySelectorAll('.dp-highlight')
      .forEach(el => el.classList.remove('dp-highlight'));
    target?.classList?.add('dp-highlight');
  }, true);

  shadowRoot.addEventListener('click', (e) => {
    if (!window.__dpCore?.isPickMode) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const target = e.composedPath()[0];
    captureElement(target, { source: 'pick' });
  }, true);
}

function applyPickModeHandlers(node) {
  if (node.shadowRoot) applyPickModeToShadow(node.shadowRoot);
  node.querySelectorAll?.('*').forEach(el => {
    if (el.shadowRoot) applyPickModeToShadow(el.shadowRoot);
  });
}
```

**완료 조건**
- [ ] YouTube Shadow DOM 내 요소 클릭 시 텍스트 캡처
- [ ] Shadow DOM 내부 요소의 `innerText` 올바르게 추출
- [ ] 일반 DOM 요소 Pick Mode 동작에 영향 없음

**의존성:** DYN-08-01  
**우선순위:** Must | **예상 소요:** 2h

---

## EPIC 09 · interceptor.js – XHR/Fetch 인터셉트

---

### INT-09-01 ⬜ 인터셉트 ON/OFF 상태 관리

**설명**  
기본값 OFF. Background에서 `SET_INTERCEPT` 메시지 수신 시 상태 변경.

**구현 코드 (interceptor.js)**
```javascript
// ⚠️ document_start에서 실행 → chrome.runtime 사용 가능 확인 필요
let interceptEnabled = false;
let urlPatterns      = [];  // glob 패턴 목록

// Background → interceptor 메시지 수신
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'SET_INTERCEPT') {
    interceptEnabled = msg.enabled;
    urlPatterns      = msg.patterns || [];
    console.debug('[DP Intercept] 상태 변경:', interceptEnabled, urlPatterns);
  }
});

// glob → RegExp 변환
function globToRegex(glob) {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + escaped.replace(/\*/g, '.*') + '$');
}
function matchesPattern(url) {
  return urlPatterns.some(p => globToRegex(p).test(url));
}
```

**완료 조건**
- [ ] 팝업에서 OFF 상태일 때 XHR 이벤트 핸들러 미등록
- [ ] `chrome.runtime.sendMessage({type:'SET_INTERCEPT', enabled:true, patterns:['*api*']})` 후 패턴 매칭 동작
- [ ] 페이지 재로드 후 상태 OFF로 초기화 (의도된 동작)

**의존성:** ENV-01-02  
**우선순위:** Must | **예상 소요:** 1h

---

### INT-09-02 ⬜ XMLHttpRequest 프로토타입 래핑

**설명**  
`XHR.prototype.open`과 `send`를 래핑하여 응답 인터셉트

**구현 코드 (interceptor.js)**
```javascript
const _XHROpen = XMLHttpRequest.prototype.open;
const _XHRSend = XMLHttpRequest.prototype.send;

XMLHttpRequest.prototype.open = function(method, url, ...rest) {
  this.__dpUrl    = url;
  this.__dpMethod = method;
  return _XHROpen.call(this, method, url, ...rest);
};

XMLHttpRequest.prototype.send = function(body) {
  if (interceptEnabled && this.__dpUrl && matchesPattern(this.__dpUrl)) {
    this.addEventListener('load', function() {
      if (this.status >= 200 && this.status < 300) {
        handleInterceptedResponse({
          xhrUrl:       this.__dpUrl,
          method:       this.__dpMethod,
          responseText: this.responseText,
        });
      }
    });
  }
  return _XHRSend.call(this, body);
};
```

**완료 조건**
- [ ] 네이버 증권 페이지에서 패턴 매칭 URL의 응답 JSON 캡처
- [ ] 인터셉트 활성화 안 된 URL은 응답 그대로 통과
- [ ] `XHR.prototype`이 한 번만 래핑됨 (`__dpXHRPatched` 플래그)

**의존성:** INT-09-01  
**우선순위:** Must | **예상 소요:** 2h

---

### INT-09-03 ⬜ fetch() 래핑

**설명**  
`window.fetch`를 래핑하여 응답 body를 `clone()`으로 읽기

**구현 코드 (interceptor.js)**
```javascript
if (!window.__dpFetchPatched) {
  const _origFetch = window.fetch.bind(window);

  window.fetch = async function(input, init) {
    const url = typeof input === 'string' ? input
              : input instanceof URL      ? input.href
              : input.url;

    // 원본 요청 먼저 실행 (인터셉트 오류가 원본에 영향 없게)
    const response = await _origFetch(input, init);

    if (interceptEnabled && url && matchesPattern(url) && response.ok) {
      try {
        response.clone().text().then(text => {
          handleInterceptedResponse({
            xhrUrl: url, method: init?.method || 'GET',
            responseText: text,
          });
        }).catch(() => {});   // clone 실패 조용히 무시
      } catch (e) {
        console.error('[DP Intercept] fetch 래핑 오류:', e);
      }
    }
    return response;  // 항상 원본 반환
  };
  window.__dpFetchPatched = true;
}
```

**완료 조건**
- [ ] Fetch 기반 API 응답 JSON 캡처
- [ ] `response.clone()` 실패 시 원본 요청 영향 없음 확인
- [ ] 이중 래핑 방지 (`__dpFetchPatched` 플래그)

**의존성:** INT-09-01  
**우선순위:** Must | **예상 소요:** 2h

---

### INT-09-04 ⬜ 인터셉트 응답 처리 및 보안 차단

**설명**  
인터셉트된 응답을 처리하고 금융·인증 URL 자동 차단

**구현 코드 (interceptor.js)**
```javascript
const BLOCKED_PATTERNS = [
  /auth|oauth|token|login|signin/i,
  /payment|checkout|card|billing/i,
  /password|secret|credential|api.?key/i,
];

function isSafeUrl(url) {
  return !BLOCKED_PATTERNS.some(p => p.test(url));
}

function handleInterceptedResponse({ xhrUrl, method, responseText }) {
  // 1. 보안 URL 차단
  if (!isSafeUrl(xhrUrl)) {
    console.warn('[DP Intercept] 보안 차단:', xhrUrl);
    return;
  }

  // 2. 크기 제한 (100KB)
  if (responseText.length > 100 * 1024) {
    chrome.runtime.sendMessage({
      type: 'INTERCEPT_LARGE_RESPONSE',
      url:  xhrUrl, size: responseText.length,
    });
    return;
  }

  // 3. 저장
  chrome.runtime.sendMessage({
    type: 'SAVE_DATA',
    data: {
      type:      'xhr',
      text:      responseText,
      category:  '기타',
      url:       location.href,
      title:     document.title,
      xhr_url:   xhrUrl,
      timestamp: new Date().toISOString(),
    },
  });
}
```

**완료 조건**
- [ ] `/api/login` 패턴 URL 응답 → 차단 로그 출력, 저장 안 됨
- [ ] 100KB 초과 응답 → `INTERCEPT_LARGE_RESPONSE` 메시지 전송
- [ ] JSON 응답 저장 후 DB `type='xhr'`, `xhr_url` 컬럼 값 확인

**의존성:** INT-09-02, INT-09-03  
**우선순위:** Must | **예상 소요:** 1.5h

---

## EPIC 10 · popup.js – 동적 수집 UI

---

### POP-10-01 ⬜ 팝업 HTML – 동적 수집 섹션 추가

**설명**  
팝업에 "⚡ 동적 수집" 섹션 추가: Wait-for 모드 입력 + XHR 인터셉트 토글

**추가 HTML (popup.html)**
```html
<!-- 동적 수집 섹션 -->
<div class="section-title" style="margin-top:14px;">⚡ 동적 수집</div>

<!-- Wait-for 모드 -->
<div style="margin-bottom:10px;">
  <div style="font-size:11px; color:#94a3b8; margin-bottom:4px;">
    요소 대기 모드
  </div>
  <input id="wait-selector" type="text"
    placeholder="CSS 셀렉터 (예: .price)" class="dp-input" />
  <div style="display:flex; gap:6px; margin-top:5px; align-items:center;">
    <select id="wait-timeout" class="dp-select-sm">
      <option value="5">5초</option>
      <option value="10" selected>10초</option>
      <option value="30">30초</option>
    </select>
    <select id="wait-category" class="dp-select-sm">
      <option>일반</option><option>가격</option>
      <option>제품</option><option>뉴스</option><option>기타</option>
    </select>
    <label style="display:flex;align-items:center;gap:3px;font-size:10px;color:#64748b;">
      <input type="checkbox" id="wait-repeat"> 반복
    </label>
  </div>
  <button class="btn btn-primary" id="btn-wait-start"
    style="margin-top:6px; width:100%;">
    ⏳ 대기 시작
  </button>
</div>

<!-- XHR 인터셉트 -->
<div class="setting-row">
  <div>
    <div style="font-size:12px;">XHR 인터셉트</div>
    <div style="font-size:10px;color:#475569;">URL 패턴 설정 후 활성화</div>
  </div>
  <label class="toggle">
    <input type="checkbox" id="toggle-intercept">
    <div class="toggle-slider"></div>
  </label>
</div>
<input id="intercept-pattern" type="text"
  placeholder="URL 패턴 (예: *api*/prices*)"
  class="dp-input" style="display:none;" />
```

**완료 조건**
- [ ] 팝업에 동적 수집 섹션 표시
- [ ] XHR 토글 ON 시 패턴 입력창 표시
- [ ] 레이아웃이 기존 팝업과 조화로움

**의존성:** ENV-01-01  
**우선순위:** Must | **예상 소요:** 1.5h

---

### POP-10-02 ⬜ 팝업 JS – Wait-for 모드 제어

**구현 코드 (popup.js 추가)**
```javascript
document.getElementById('btn-wait-start').addEventListener('click', async () => {
  const selector = document.getElementById('wait-selector').value.trim();
  if (!selector) {
    alert('CSS 셀렉터를 입력하세요');
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  chrome.tabs.sendMessage(tab.id, {
    type:       'REGISTER_WAIT_FOR',
    selector,
    timeoutMs:  parseInt(document.getElementById('wait-timeout').value) * 1000,
    category:   document.getElementById('wait-category').value,
    repeat:     document.getElementById('wait-repeat').checked,
  });
  window.close();
});
```

**완료 조건**
- [ ] "대기 시작" 클릭 후 팝업 닫히고 페이지에 진행 바 표시
- [ ] 빈 셀렉터 입력 시 경고 표시

**의존성:** POP-10-01, DYN-07-01  
**우선순위:** Must | **예상 소요:** 1h

---

### POP-10-03 ⬜ 팝업 JS – XHR 인터셉트 토글 제어

**구현 코드 (popup.js 추가)**
```javascript
const interceptToggle = document.getElementById('toggle-intercept');
const patternInput    = document.getElementById('intercept-pattern');

// 저장된 설정 로드
chrome.storage.local.get(['interceptEnabled','interceptPatterns'], (r) => {
  interceptToggle.checked = r.interceptEnabled || false;
  patternInput.value      = (r.interceptPatterns || []).join(',');
  patternInput.style.display = interceptToggle.checked ? 'block' : 'none';
});

interceptToggle.addEventListener('change', () => {
  const enabled  = interceptToggle.checked;
  const patterns = patternInput.value.split(',')
    .map(p => p.trim()).filter(Boolean);

  patternInput.style.display = enabled ? 'block' : 'none';

  // 설정 저장
  chrome.storage.local.set({ interceptEnabled: enabled, interceptPatterns: patterns });

  // 현재 탭의 interceptor.js에 메시지 전송
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    chrome.tabs.sendMessage(tab.id, {
      type: 'SET_INTERCEPT', enabled, patterns,
    });
  });
});
```

**완료 조건**
- [ ] 토글 ON → interceptor.js `interceptEnabled = true`
- [ ] 토글 OFF → 인터셉트 중단
- [ ] 팝업 재열기 시 이전 설정 복원

**의존성:** POP-10-01, INT-09-01  
**우선순위:** Must | **예상 소요:** 1.5h

---

### POP-10-04 ⬜ background.js – INTERCEPT_LARGE_RESPONSE 처리

**구현 코드 (background.js 추가)**
```javascript
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === 'INTERCEPT_LARGE_RESPONSE') {
    // 해당 탭에 확인 요청
    chrome.tabs.sendMessage(sender.tab.id, {
      type:    'CONFIRM_LARGE_SAVE',
      url:     msg.url,
      sizeKb:  Math.round(msg.size / 1024),
    });
  }
});
```

**완료 조건**
- [ ] 100KB 초과 응답 시 페이지에 confirm 토스트 표시
- [ ] 사용자 승인 시 저장, 거부 시 스킵

**의존성:** INT-09-04  
**우선순위:** Should | **예상 소요:** 1h

---

## EPIC 11 · Site Space 대시보드 (React)

---

### SS-11-01 ⬜ 실서버 API 연동 (mock → fetch)

**설명**  
SiteSpaceDashboard.jsx의 Mock 데이터를 실제 Backend API 호출로 교체

**변경 내용 (SiteSpaceDashboard.jsx)**
```javascript
// API 기본 URL (환경 변수 또는 상수)
const API_BASE = 'http://localhost:8000';

// 사이트 목록 로드
async function fetchSites() {
  const res = await fetch(`${API_BASE}/api/sites`);
  const data = await res.json();
  return data.sites;
}

// 사이트별 항목 로드
async function fetchSiteItems(domain, { category, search, page = 1 }) {
  const params = new URLSearchParams({ page, size: 30 });
  if (category && category !== '전체') params.set('category', category);
  if (search) params.set('search', search);
  const res = await fetch(
    `${API_BASE}/api/sites/${encodeURIComponent(domain)}/items?${params}`
  );
  return res.json();
}

// 항목 삭제
async function deleteItem(id) {
  await fetch(`${API_BASE}/api/items/${id}`, { method: 'DELETE' });
}
```

**완료 조건**
- [ ] 실제 DB 데이터가 사이트 목록에 표시됨
- [ ] 사이트 클릭 시 해당 사이트 항목 목록 로드
- [ ] 삭제 버튼 클릭 시 DB에서 실제 삭제 확인

**의존성:** BE-03-01, BE-03-02  
**우선순위:** Must | **예상 소요:** 2h

---

### SS-11-02 ⬜ XHR 타입 항목 JSON 트리뷰

**설명**  
`type='xhr'` 항목은 저장된 JSON을 접기/펼치기 트리뷰로 표시

**구현 코드 (SiteSpaceDashboard.jsx)**
```jsx
function JsonTreeView({ jsonStr }) {
  const [expanded, setExpanded] = useState(false);
  let parsed = null;
  try { parsed = JSON.parse(jsonStr); } catch {}

  if (!parsed) return <code style={{ fontSize: 11 }}>{jsonStr?.slice(0, 200)}</code>;

  return (
    <div>
      <button onClick={() => setExpanded(v => !v)}
        style={{ fontSize: 11, color: '#6366f1', background: 'none',
                 border: 'none', cursor: 'pointer' }}>
        {expanded ? '▼ JSON 접기' : '▶ JSON 펼치기'}
      </button>
      {expanded && (
        <pre style={{ fontSize: 10, color: '#94a3b8', marginTop: 6,
          background: 'rgba(0,0,0,0.2)', padding: 8, borderRadius: 6,
          maxHeight: 200, overflow: 'auto', whiteSpace: 'pre-wrap' }}>
          {JSON.stringify(parsed, null, 2)}
        </pre>
      )}
    </div>
  );
}
```

**완료 조건**
- [ ] `type='xhr'` 항목에 JSON 펼치기 버튼 표시
- [ ] 일반 텍스트 항목에는 표시 안 됨
- [ ] 잘못된 JSON은 원문 200자 표시

**의존성:** SS-11-01  
**우선순위:** Should | **예상 소요:** 1.5h

---

### SS-11-03 ⬜ 사이트별 CSV 내보내기 연동

**구현 코드 (SiteSpaceDashboard.jsx)**
```jsx
// CSV 내보내기 버튼 onClick
const handleExportCSV = () => {
  window.open(
    `${API_BASE}/api/sites/${encodeURIComponent(selectedDomain)}/export`,
    '_blank'
  );
};
```

**완료 조건**
- [ ] CSV 버튼 클릭 시 파일 다운로드
- [ ] 파일명: `datapicker_{domain}.csv`
- [ ] Excel에서 한글 깨짐 없음

**의존성:** BE-03-03, SS-11-01  
**우선순위:** Should | **예상 소요:** 0.5h

---

### SS-11-04 ⬜ 검색 디바운스 처리

**설명**  
검색어 입력 시마다 API 호출 방지 (300ms 디바운스)

**구현 코드**
```javascript
// useDebounce 훅
function useDebounce(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

// 사용
const debouncedSearch = useDebounce(search, 300);
useEffect(() => {
  loadItems(selectedDomain, { category: activeCategory, search: debouncedSearch });
}, [debouncedSearch, activeCategory, selectedDomain]);
```

**완료 조건**
- [ ] 타이핑 중 API 호출 없음, 300ms 후 1회 호출
- [ ] 빠른 타이핑 시 마지막 값으로만 검색

**의존성:** SS-11-01  
**우선순위:** Should | **예상 소요:** 0.5h

---

## EPIC 12 · 통합 테스트 & QA

---

### QA-12-01 ⬜ SPA 사이트 호환성 매트릭스 테스트

| 사이트 | 라우팅 방식 | 테스트 항목 | 결과 |
|--------|-----------|-----------|------|
| Twitter(X) | React Router | 라우트 전환 → 툴바 재활성화 | ⬜ |
| YouTube | Custom | 영상 클릭 → URL 변경 → 선택 | ⬜ |
| GitHub | Turbo | 파일 탐색 → 재초기화 | ⬜ |
| Notion | Next.js | 문서 이동 → 텍스트 선택 | ⬜ |
| 쿠팡 | 무한스크롤 | 스크롤 → Pick Mode 유지 | ⬜ |
| 네이버 증권 | Ajax 갱신 | Wait-for → 시세 자동 캡처 | ⬜ |
| YouTube | Shadow DOM | 컨트롤 요소 선택 | ⬜ |

**완료 조건**
- [ ] 7개 사이트 모두 테스트 완료 및 결과 기록
- [ ] 실패 케이스는 이슈 등록 후 수정

**의존성:** DYN-05-03, DYN-06-02, DYN-07-02, DYN-08-02  
**우선순위:** Must | **예상 소요:** 4h

---

### QA-12-02 ⬜ 성능 테스트

**측정 항목**
```
① MutationObserver 오버헤드
   - 무한 스크롤 100회 스크롤 후 CPU 사용률 측정
   - 목표: < 1%

② SPA 재초기화 시간
   - pushState 이후 reinitialize() 완료까지 측정
   - 목표: < 300ms

③ XHR 인터셉트 오버헤드
   - 인터셉트 ON/OFF 상태에서 API 응답 시간 비교
   - 목표: 오버헤드 < 5ms

④ Wait-for 반응 시간
   - 요소 DOM 추가 → 캡처 완료까지
   - 목표: < 50ms
```

**완료 조건**
- [ ] 4개 항목 모두 목표치 이내
- [ ] 결과를 `performance_results.md`에 기록

**의존성:** QA-12-01  
**우선순위:** Should | **예상 소요:** 2h

---

### QA-12-03 ⬜ 메모리 누수 검증

**검증 절차**
```
1. Chrome DevTools → Memory 탭 열기
2. 무한 스크롤 페이지에서 100회 스크롤
3. Heap Snapshot 촬영
4. SPA에서 50번 라우트 전환
5. 두 번째 Heap Snapshot 촬영
6. 두 스냅샷 비교 → DP 관련 객체 증가 여부 확인
```

**완료 조건**
- [ ] MutationObserver 관련 객체 누수 없음
- [ ] 이벤트 리스너 누적 없음 (reinitialize 반복 후)
- [ ] beforeunload 후 Observer disconnect 확인

**의존성:** DYN-06-01, EXT-04-02  
**우선순위:** Must | **예상 소요:** 2h

---

### QA-12-04 ⬜ 오프라인 큐 통합 테스트

**검증 시나리오**
1. Backend 서버 중단
2. SPA 여러 페이지를 이동하며 5건 수집
3. Backend 서버 재시작
4. 2분 내 자동 동기화 확인

**완료 조건**
- [ ] 오프라인 상태 수집 → 로컬 큐 저장 확인
- [ ] 서버 재시작 후 2분 내 큐 동기화
- [ ] SPA 전환 중 수집 데이터도 큐에 올바르게 저장

**의존성:** DYN-05-03  
**우선순위:** Must | **예상 소요:** 1h

---

## 의존성 맵

```
ENV-01-01 ──► ENV-01-02 ──► ENV-01-03
     │                           │
     └──► DB-02-01 ──► DB-02-02 ──► DB-02-03
                                       │
                              ┌────────┴─────────┐
                              ▼                   ▼
                        BE-03-01           BE-03-02 ──► BE-03-03
                              └─────┬─────────────┘
                                    ▼
                              BE-03-04

ENV-01-03 ──► EXT-04-01 ──► EXT-04-02 ──► EXT-04-03
                   │
          ┌────────┴────────────┬────────────┐
          ▼                     ▼            ▼
    DYN-05-01 ──► DYN-05-02  DYN-06-01   INT-09-01
          │              │         │            │
          └────────────► DYN-05-03 │       ┌───┴────────┐
                                   │       ▼            ▼
                         ┌─────────┘  INT-09-02    INT-09-03
                         ▼                 └────┬───┘
                   DYN-06-02                    ▼
                         │               INT-09-04
                         ▼
                   DYN-07-01 ──► DYN-07-02 ──► DYN-07-03
                   DYN-08-01 ──► DYN-08-02

POP-10-01 ──► POP-10-02 (DYN-07-01 의존)
          └──► POP-10-03 (INT-09-01 의존)

BE-03-01, BE-03-02 ──► SS-11-01 ──► SS-11-02
                               └──► SS-11-03 (BE-03-03 의존)
                               └──► SS-11-04

QA-12-01 ~ QA-12-04 (해당 Epic 완료 후 진행)
```

---

## 스프린트 계획

### Sprint 1 (1주) – 기반 작업
| 태스크 | 예상 소요 |
|--------|----------|
| ENV-01-01, 02, 03 | 1.5h |
| DB-02-01, 02, 03 | 2.5h |
| BE-03-01, 02, 03, 04 | 5.5h |
| EXT-04-01, 02, 03 | 3.5h |
| **Sprint 1 합계** | **13h** |

### Sprint 2 (1주) – 동적 엔진 1
| 태스크 | 예상 소요 |
|--------|----------|
| DYN-05-01, 02, 03 | 4.5h |
| DYN-06-01, 02 | 2.5h |
| DYN-07-01, 02, 03 | 4.5h |
| **Sprint 2 합계** | **11.5h** |

### Sprint 3 (1주) – 동적 엔진 2 + 인터셉트
| 태스크 | 예상 소요 |
|--------|----------|
| DYN-08-01, 02 | 4h |
| INT-09-01, 02, 03, 04 | 6.5h |
| POP-10-01, 02, 03, 04 | 5h |
| **Sprint 3 합계** | **15.5h** |

### Sprint 4 (1주) – Site Space + QA
| 태스크 | 예상 소요 |
|--------|----------|
| SS-11-01, 02, 03, 04 | 4.5h |
| QA-12-01, 02, 03, 04 | 9h |
| **Sprint 4 합계** | **13.5h** |

### 전체 예상 소요
| 구분 | 태스크 수 | 시간 |
|------|---------|------|
| 기반 (EPIC 01~04) | 10개 | 13h |
| 동적 엔진 (EPIC 05~08) | 9개 | 16.5h |
| 인터셉트+팝업 (EPIC 09~10) | 8개 | 12.5h |
| Site Space + QA (EPIC 11~12) | 8개 | 13.5h |
| **합계** | **68개** | **~53.5h** |

---

*Last updated: 2025-04-06 | v2.0.0*
