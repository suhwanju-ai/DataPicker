# DataPicker v2.0

> 정적·동적 웹 환경 통합 선택형 데이터 수집 Chrome Extension

---

## 소개

DataPicker는 웹 페이지에서 원하는 데이터를 즉시 수집하여 로컬 DB에 저장하는 Chrome Extension 시스템입니다.  
React/Vue/Angular 기반 SPA, 무한 스크롤, Ajax 동적 로딩, Shadow DOM 등 모든 유형의 웹 페이지를 지원합니다.

### 수집 방식

| 방식 | 설명 |
|------|------|
| **텍스트 선택** | 마우스 드래그 → 플로팅 툴바 → 저장 |
| **요소 선택 (Pick Mode)** | 🎯 모드 → 마우스오버 하이라이트 → 클릭 캡처 |
| **Wait-for 모드** | CSS 셀렉터 등록 → 요소 DOM 등장 시 자동 캡처 |
| **XHR/Fetch 인터셉트** | URL 패턴 매칭 → API 응답 자동 저장 |

### 주요 특징

- **SPA 완벽 지원** — History API 래핑으로 라우트 전환 시 자동 재초기화
- **MutationObserver** — 무한 스크롤 등 동적 DOM에 자동 대응
- **Shadow DOM** — Open Shadow Root 내부 요소 선택 가능
- **오프라인 큐** — 서버 다운 시 자동 큐잉, 2분 간격 재시도
- **Site Space 대시보드** — 도메인별 데이터 관리, 검색, 필터, CSV 내보내기
- **보안** — XHR 인터셉트 기본 OFF, 인증/결제 URL 자동 차단

---

## 시스템 구조

```
┌─────────────────────────────────────────────────────────────┐
│                     Chrome Browser                           │
│                                                              │
│  ┌────────────┐  ┌────────��─────────────────────────────┐   │
│  │  Popup UI  │  │         Content Scripts               │   │
│  │  popup.*   │  │  ① interceptor.js (document_start)   │   │
│  └─────┬──────┘  │  ② dynamic.js     (document_end)     │   │
│        │         │  ③ core.js         (document_end)     │   │
│        │         └──────────┬───────────────────────────┘   │
│        └────────┬───────────┘                                │
│                 │  chrome.runtime                             │
│       ┌─────────▼──────────┐     ┌───────────────────────┐  │
│       │  background.js     │     │  dashboard/index.html  │  │
│       │  (Service Worker)  │     │  (React 18 SPA)        │  │
│       └─────────┬──────────┘     └───────────┬───────────┘  │
└─────────────────┼────────────────────────────┼──────────────┘
                  │ HTTP                        │ HTTP
          ┌───────▼────────────────────────────▼───┐
          │          FastAPI Backend (:8000)         │
          │          backend/main.py                 │
          └───────────────┬────────────────────────┘
                          │ SQLAlchemy
                   ┌──────▼──────┐
                   │  SQLite DB  │
                   │ datapicker  │
                   │    .db      │
                   └─────────────┘
```

---

## 빠른 시작

### 1. 요구 사항

- Python 3.11+
- Chrome 120+ (또는 Edge 120+)

### 2. 백엔드 실행

```bash
cd chrome-extension/backend

# Windows: 더블클릭으로 실행
start.bat

# 또는 수동 실행
python -m venv venv
venv\Scripts\activate          # Windows
# source venv/bin/activate     # macOS/Linux
pip install -r requirements.txt
python main.py
```

서버 시작 후 확인: http://localhost:8002/docs (Swagger UI)

### 3. Extension 설치

1. Chrome에서 `chrome://extensions/` 이동
2. 우측 상단 **개발자 모드** ON
3. **압축해제된 확장 프로그램을 로드합니다** 클릭
4. `chrome-extension/` 디렉토리 선택
5. 툴바에 DataPicker 아이콘 확인

### 4. 동작 확인

아무 웹 페이지에서 텍스트를 드래그하면 플로팅 툴바가 나타납니다.

---

## 프로젝트 구조

```
chrome-extension/
├── manifest.json            # Manifest V3 설정
├── interceptor.js           # XHR/Fetch 인터셉트 (document_start)
├── dynamic.js               # SPA 감지, MutationObserver, Wait-for, Shadow DOM
├── core.js                  # 플로팅 툴바, Pick Mode, 저장, 토스트
├── toolbar.css              # Content Script 스타일
├── background.js            # Service Worker (API 통신, 오프라인 큐)
├── popup.html               # 팝업 UI
├── popup.js                 # 팝업 로직
├── dashboard/
│   └── index.html           # Site Space 대시보드 (React 18)
├── documents/
│   ├── 01_Architecture.md   # 아키텍처 문서
│   ├── 02_API_Reference.md  # API 레퍼런스
│   ├── 03_Extension_DevGuide.md  # 확장 프로그램 개발 가이드
│   ├── 04_Database_Schema.md     # DB 스키마
│   └── 05_Deployment_Guide.md    # 배포·운영 가이드
└── backend/
    ├── main.py              # FastAPI 서버 (:8000)
    ├── migrate_v2.py        # DB 마이그레이션 스크립트
    ├── test_v2_api.py       # API 통합 테스트
    ├── requirements.txt     # Python 의존성
    └── start.bat            # 자동 실행 스크립트
```

---

## 기술 스택

| 구분 | 기술 |
|------|------|
| **Extension** | Chrome Manifest V3, Vanilla JS, MutationObserver, History API |
| **Backend** | Python 3.11+, FastAPI, SQLAlchemy 2.0, SQLite |
| **Dashboard** | React 18 (CDN, 빌드 불필요) |
| **통신** | chrome.runtime 메시지, HTTP REST API |

---

## API 엔드포인트

| Method | Path | 설명 |
|--------|------|------|
| `POST` | `/api/collect` | 데이터 저장 (domain/path 자동 추출) |
| `GET` | `/api/stats` | 수집 통계 (전체, 오늘, 최근 5건) |
| `GET` | `/api/items` | 전체 항목 조회 |
| `DELETE` | `/api/items/{id}` | 항목 삭제 |
| `GET` | `/api/export/csv` | 전체 CSV 내보내기 |
| `GET` | `/api/sites` | 도메인별 수집 현황 |
| `GET` | `/api/sites/{domain}/items` | 사이트별 항목 조회 (필터/검색/페이지네이션) |
| `GET` | `/api/sites/{domain}/export` | 사이트별 CSV 내보내기 |

상세 API 문서: [documents/02_API_Reference.md](documents/02_API_Reference.md)

---

## DB 스키마

단일 테이블 `collected_items` — 15개 컬럼:

| 컬럼 | 타입 | 설명 |
|------|------|------|
| `id` | VARCHAR(36) PK | UUID v4 |
| `type` | VARCHAR(20) | text / element / xhr / wait |
| `text` | TEXT | 수집 텍스트 또는 JSON |
| `tag` | VARCHAR(50) | HTML 태그명 |
| `category` | VARCHAR(20) | 일반 / 가격 / 제품 / 뉴스 / 기타 |
| `memo` | TEXT | 사용자 메모 |
| `url` | TEXT | 전체 URL |
| `domain` | VARCHAR(255) | 도메인 (인덱스) |
| `path` | VARCHAR(500) | URL 경로 |
| `title` | VARCHAR(500) | 페이지 제목 |
| `href` | TEXT | 링크 URL |
| `src` | TEXT | 미디어 URL |
| `selector` | VARCHAR(500) | CSS 셀렉터 (Wait-for) |
| `xhr_url` | TEXT | XHR 원본 URL |
| `collected_at` | DATETIME | 수집 일시 UTC (인덱스) |

상세 스키마: [documents/04_Database_Schema.md](documents/04_Database_Schema.md)

---

## 사용 가이드

### 텍스트 수집

1. 웹 페이지에서 텍스트를 마우스로 드래그
2. 플로팅 툴바에서 카테고리 선택
3. **저장** 클릭 (또는 📝 메모 추가 후 저장)

### 요소 선택 (Pick Mode)

1. 플로팅 툴바에서 🎯 클릭 (또는 팝업에서 **요소 선택 모드**)
2. 마우스를 올리면 노란색 아웃라인으로 하이라이트
3. 원하는 요소 클릭 → 자동 캡처
4. `ESC`로 모드 종료

### 요소 대기 (Wait-for)

1. 팝업 → **⚡ 동적 수집** → CSS 셀렉터 입력
2. 타임아웃/카테고리/반복 설정
3. **⏳ 대기 시작** 클릭
4. 상단 진행 바 표시 → 요소 등장 시 자동 캡처

### XHR/Fetch 인터셉트

1. 팝업 → **XHR 인터셉트** 토글 ON
2. URL 패턴 입력 (예: `*api*/products*`)
3. 매칭되는 API 응답이 자동으로 `type=xhr`로 저장

### Site Space 대시보드

1. 팝업 → **📊 데이터 보기** 클릭
2. 좌측: 도메인별 사이트 목록
3. 중앙: 항목 목록 (카테고리 필터, 검색, 페이지네이션)
4. 우측: 사이트 통계, CSV 내보내기

### 우클릭 저장

텍스트를 선택한 후 우클릭 → **DataPicker로 저장**

---

## 오프라인 지원

- 백엔드 서버가 꺼져 있어도 데이터 수집 가능
- Chrome Storage의 오프라인 큐에 자동 저장
- 2분 간격으로 자동 동기화 시도
- 팝업에서 큐 상태 확인 가능

---

## 보안

- XHR/Fetch 인터셉트는 **기본 OFF**, 사용자가 명시적으로 활성화
- 인증/결제 관련 URL 패턴 자동 차단:
  - `auth`, `oauth`, `token`, `login`, `payment`, `checkout`, `password`, `credential`
- 100KB 초과 응답은 저장 전 사용자 확인
- Shadow DOM은 **open** 모드만 접근 (closed는 브라우저 보안 정책)
- Cross-origin iframe 접근 불가 (브라우저 보안 정책)
- 모든 데이터는 로컬에만 저장 (클라우드 동기화 없음)

---

## 개발 문서

| 문서 | 내용 |
|------|------|
| [01_Architecture.md](documents/01_Architecture.md) | 시스템 아키텍처, 모듈 구조, 데이터 흐름 |
| [02_API_Reference.md](documents/02_API_Reference.md) | 8개 API 엔드포인트 상세 |
| [03_Extension_DevGuide.md](documents/03_Extension_DevGuide.md) | 글로벌 인터페이스, 메시지 프로토콜, 구현 상세 |
| [04_Database_Schema.md](documents/04_Database_Schema.md) | DB 스키마, 마이그레이션, SQL 예제 |
| [05_Deployment_Guide.md](documents/05_Deployment_Guide.md) | 배포, 설정, 트러블슈팅 |

---

## 테스트

```bash
# Backend API 테스트
cd chrome-extension/backend
python test_v2_api.py
```

---

## 향후 로드맵

- [ ] AI 자동 카테고리 분류 (Claude API)
- [ ] 자동 수집 규칙 + 스케줄러
- [ ] 이미지 저장 (img src + alt)
- [ ] 클라우드 동기화
- [ ] PostgreSQL 마이그레이션

---

## 라이선스

H&J International &copy; 2025
