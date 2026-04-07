# DataPicker v2.0 — Database Schema

> **Engine:** SQLite 3  
> **ORM:** SQLAlchemy 2.0  
> **DB File:** `chrome-extension/backend/datapicker.db`

---

## 1. ERD (ASCII)

```
collected_items
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PK  id            VARCHAR(36)     UUID v4
    type          VARCHAR(20)     'text'|'element'|'xhr'|'wait'
    text          TEXT            수집된 텍스트 또는 JSON
    tag           VARCHAR(50)     HTML 태그명
    category      VARCHAR(20)     카테고리 (INDEX)
    memo          TEXT            사용자 메모
    url           TEXT            전체 URL
    domain        VARCHAR(255)    도메인 (INDEX) ★v2
    path          VARCHAR(500)    URL 경로 ★v2
    title         VARCHAR(500)    페이지 제목
    href          TEXT            링크 URL
    src           TEXT            미디어 URL
    selector      VARCHAR(500)    CSS 셀렉터 ★v2
    xhr_url       TEXT            XHR 원본 URL ★v2
    collected_at  DATETIME        수집 일시 UTC (INDEX)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

> `★v2` 표시는 v2.0에서 새로 추가된 컬럼입니다.

---

## 2. 컬럼 상세

| Column | Type | Nullable | Default | Index | 설명 | 추가 버전 |
|---|---|---|---|---|---|---|
| `id` | VARCHAR(36) | NOT NULL | `uuid4()` | PK | UUID v4 기본키. 백엔드에서 `str(uuid.uuid4())`로 자동 생성 | v1.0 |
| `type` | VARCHAR(20) | NOT NULL | — | — | 수집 유형: `text`, `element`, `xhr`, `wait` 중 하나 | v1.0 |
| `text` | TEXT | YES | `NULL` | — | 수집된 텍스트 내용 또는 XHR 응답 JSON 문자열 | v1.0 |
| `tag` | VARCHAR(50) | YES | `NULL` | — | 수집된 HTML 요소의 태그명 (예: `DIV`, `SPAN`, `A`) | v1.0 |
| `category` | VARCHAR(20) | YES | `'일반'` | `ix_category` | 데이터 분류 카테고리 | v1.0 |
| `memo` | TEXT | YES | `NULL` | — | 사용자가 직접 입력하는 메모 | v1.0 |
| `url` | TEXT | YES | `NULL` | — | 데이터를 수집한 페이지의 전체 URL | v1.0 |
| `domain` | VARCHAR(255) | YES | `NULL` | `ix_domain` | URL에서 자동 추출된 도메인. 백엔드에서 `extract_domain(url)` 호출 | **v2.0** |
| `path` | VARCHAR(500) | YES | `NULL` | — | URL에서 자동 추출된 경로. 백엔드에서 `extract_path(url)` 호출 | **v2.0** |
| `title` | VARCHAR(500) | YES | `NULL` | — | 수집 시점의 페이지 제목 (`document.title`) | v1.0 |
| `href` | TEXT | YES | `NULL` | — | `<a>` 태그의 링크 URL (`href` 속성) | v1.0 |
| `src` | TEXT | YES | `NULL` | — | `<img>`, `<video>` 등 미디어 요소의 소스 URL | v1.0 |
| `selector` | VARCHAR(500) | YES | `NULL` | — | Pick Mode / Wait-for Mode에서 사용된 CSS 셀렉터 | **v2.0** |
| `xhr_url` | TEXT | YES | `NULL` | — | 인터셉트된 XHR/Fetch 요청의 원본 URL | **v2.0** |
| `collected_at` | DATETIME | NOT NULL | `datetime.utcnow` | `ix_collected_at` | 수집 일시 (UTC). SQLAlchemy `default=datetime.utcnow` | v1.0 |

---

## 3. 인덱스 상세

| 인덱스명 | 대상 컬럼 | 용도 | 복잡도 |
|---|---|---|---|
| `ix_domain` | `domain` | Site Space 그룹화 쿼리. 도메인별 데이터 조회 및 사이트 목록 생성에 사용 | O(log n) |
| `ix_collected_at` | `collected_at` | 시간순 정렬 및 오늘 수집 건수(`today count`) 조회에 사용 | O(log n) |
| `ix_category` | `category` | 카테고리별 필터링 쿼리에 사용 | O(log n) |

> 모든 인덱스는 B-Tree 기반이며, SQLite가 자동으로 관리합니다.

---

## 4. type 값 정의

| type | 소스 | 설명 |
|---|---|---|
| `text` | 텍스트 선택 | 사용자가 페이지에서 텍스트를 드래그하여 선택한 경우. 선택된 텍스트가 `text` 컬럼에 저장됨 |
| `element` | Pick Mode | Pick Mode에서 요소를 클릭하여 수집한 경우. 요소의 `innerText`, `tag`, `href`, `src` 등이 함께 저장됨 |
| `xhr` | XHR 인터셉트 | 인터셉트된 XHR/Fetch 응답 JSON. `text`에 응답 본문, `xhr_url`에 요청 URL이 저장됨 |
| `wait` | Wait-for Mode | CSS 셀렉터 매칭으로 자동 캡처된 데이터. `selector`에 매칭 셀렉터가 저장됨 |

---

## 5. category 값 정의

| category | 설명 |
|---|---|
| `일반` | 기본값. 별도 카테고리를 지정하지 않은 경우 |
| `가격` | 가격 정보 데이터 |
| `제품` | 제품 관련 데이터 |
| `뉴스` | 뉴스/기사 관련 데이터 |
| `기타` | 위 카테고리에 해당하지 않는 데이터 |

> 사용자가 저장 시 카테고리를 선택하지 않으면 `일반`이 기본값으로 적용됩니다.

---

## 6. 데이터 흐름

데이터가 DB에 저장되기까지의 전체 흐름은 다음과 같습니다:

```
[웹 페이지] → [Content Script] → [Background] → [Backend API] → [SQLite DB]
```

1. **Content Script 캡처** — `core.js`가 텍스트 선택, 요소 클릭, XHR 응답 등의 데이터를 캡처합니다.
2. **메시지 전송** — `chrome.runtime.sendMessage({ action: 'SAVE_DATA', payload })` 로 Background에 전달합니다.
3. **API 호출** — `background.js`가 메시지를 수신하여 `POST /api/collect` 엔드포인트에 JSON payload를 전송합니다.
4. **도메인/경로 자동 추출** — `main.py`의 `extract_domain()`과 `extract_path()` 함수가 `url` 필드에서 `domain`과 `path`를 자동으로 추출하여 채웁니다.
5. **ORM 저장** — SQLAlchemy가 `CollectedItem` 객체를 생성합니다. `id`는 `uuid4()`로, `collected_at`은 `datetime.utcnow`로 자동 설정됩니다.
6. **DB 기록** — `datapicker.db` 파일의 `collected_items` 테이블에 레코드가 저장됩니다.

> 백엔드가 오프라인인 경우 `background.js`의 오프라인 큐에 저장되며, 2분 간격으로 재시도합니다.

---

## 7. 마이그레이션 (v1 → v2)

### 변경 사항

`migrate_v2.py` 스크립트가 다음 작업을 수행합니다:

- **4개 컬럼 추가**: `domain`, `path`, `selector`, `xhr_url`
- **기존 데이터 백필**: 기존 `url` 값에서 `urlparse`를 사용하여 `domain`과 `path`를 자동 추출하여 채움
- **3개 인덱스 생성**: `ix_domain`, `ix_collected_at`, `ix_category`

### 특성

- **멱등성 보장**: 여러 번 실행해도 안전합니다. 이미 존재하는 컬럼이나 인덱스는 건너뜁니다.
- **데이터 손실 없음**: 기존 데이터를 수정하지 않으며, 새 컬럼만 추가합니다.

### 실행 방법

```bash
cd chrome-extension/backend
python migrate_v2.py
```

---

## 8. 쿼리 예제

### 특정 도메인의 전체 항목 조회
```sql
SELECT * FROM collected_items 
WHERE domain = 'github.com' 
ORDER BY collected_at DESC;
```

### 도메인별 카테고리 분포
```sql
SELECT category, COUNT(*) 
FROM collected_items 
WHERE domain = 'github.com' 
GROUP BY category;
```

### 오늘 수집된 항목
```sql
SELECT * FROM collected_items 
WHERE date(collected_at) = date('now');
```

### 텍스트/메모 검색
```sql
SELECT * FROM collected_items 
WHERE text LIKE '%keyword%' OR memo LIKE '%keyword%';
```

### 도메인별 요약 (사이트 목록)
```sql
SELECT domain, COUNT(*) as cnt, MAX(collected_at) as last_saved 
FROM collected_items 
GROUP BY domain 
ORDER BY last_saved DESC;
```

---

## 9. 백업

### 파일 복사 (간단 백업)

```bash
# 단순 파일 복사
cp datapicker.db datapicker_backup_$(date +%Y%m%d).db
```

### SQL 덤프 (이식 가능한 백업)

```bash
# SQLite 덤프
sqlite3 datapicker.db .dump > backup.sql
```

> 백업 시 백엔드 서버를 중지할 필요는 없지만, 대량 쓰기 중에는 서버를 중지한 후 백업하는 것을 권장합니다.
