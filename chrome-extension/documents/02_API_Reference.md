# DataPicker v2.0 — API Reference

> **Base URL:** `http://localhost:8002`
> **API Docs (Swagger UI):** `http://localhost:8002/docs`
> **프레임워크:** FastAPI + SQLAlchemy (SQLite)

---

## 목차

1. [POST /api/collect](#1-post-apicollect) — 데이터 수집 저장
2. [GET /api/stats](#2-get-apistats) — 수집 통계
3. [GET /api/items](#3-get-apiitems) — 전체 아이템 조회
4. [DELETE /api/items/{item_id}](#4-delete-apiitemsitem_id) — 아이템 삭제
5. [GET /api/export/csv](#5-get-apiexportcsv) — 전체 CSV 내보내기
6. [GET /api/sites](#6-get-apisites) — 도메인별 수집 요약
7. [GET /api/sites/{domain}/items](#7-get-apisitesdomainitems) — 도메인별 아이템 조회
8. [GET /api/sites/{domain}/export](#8-get-apisitesdomainexport) — 도메인별 CSV 내보내기
9. [DB 스키마](#db-스키마) — collected_items 테이블 구조
10. [오류 처리](#오류-처리) — 에러 코드 및 CORS 설정

---

## 1. POST /api/collect

수집된 데이터 아이템을 저장합니다. `url` 필드에서 `domain`과 `path`를 자동으로 추출합니다.

### 요청 (Request Body — JSON)

| 필드 | 타입 | 필수 | 기본값 | 설명 |
|------|------|------|--------|------|
| `type` | string | 아니오 | `"text"` | 수집 유형: `text`, `element`, `xhr`, `wait` |
| `text` | string | 아니오 | `null` | 수집된 텍스트 또는 JSON 문자열 |
| `tag` | string | 아니오 | `null` | HTML 태그 이름 (예: `div`, `span`) |
| `category` | string | 아니오 | `"일반"` | 카테고리: `일반` / `가격` / `제품` / `뉴스` / `기타` |
| `memo` | string | 아니오 | `null` | 사용자 메모 |
| `url` | string | 아니오 | `null` | 수집한 페이지의 전체 URL |
| `title` | string | 아니오 | `null` | 페이지 제목 |
| `href` | string | 아니오 | `null` | 요소의 링크 URL |
| `src` | string | 아니오 | `null` | 미디어(이미지/동영상) URL |
| `selector` | string | 아니오 | `null` | CSS 셀렉터 (wait 모드에서 사용) |
| `xhr_url` | string | 아니오 | `null` | 원본 XHR 요청 URL |
| `timestamp` | string | 아니오 | `null` | ISO 8601 타임스탬프 |

### 응답 (200 OK)

```json
{
  "status": "ok",
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
}
```

### 예시 (curl)

```bash
curl -X POST http://localhost:8002/api/collect \
  -H "Content-Type: application/json" \
  -d '{
    "type": "text",
    "text": "수집할 텍스트 내용",
    "category": "뉴스",
    "url": "https://example.com/article/123",
    "title": "기사 제목",
    "memo": "중요한 기사"
  }'
```

### 참고 사항

- `domain`과 `path`는 DB에 별도 컬럼으로 저장되지만, 요청 본문에 포함하지 않습니다.
- `url` 필드가 존재하면 Python `urlparse`를 사용하여 자동 추출합니다:
  - `domain` = `urlparse(url).netloc` (예: `"example.com"`)
  - `path` = `urlparse(url).path` (예: `"/article/123"`)
- `collected_at`은 서버 시간(`datetime.utcnow()`)으로 자동 설정됩니다.
- `src` 필드는 요청에 전달해도 현재 구현에서 `None`으로 저장됩니다 (향후 지원 예정).

---

## 2. GET /api/stats

전체 수집 통계를 반환합니다.

### 요청

파라미터 없음.

### 응답 (200 OK)

```json
{
  "total": 142,
  "today": 12,
  "recent": [
    {
      "id": "uuid-1",
      "type": "text",
      "text": "수집 텍스트...",
      "tag": null,
      "category": "일반",
      "memo": null,
      "url": "https://example.com",
      "domain": "example.com",
      "path": "/",
      "title": "Example",
      "href": null,
      "src": null,
      "selector": null,
      "xhr_url": null,
      "collected_at": "2025-04-06T09:12:00"
    }
  ]
}
```

| 필드 | 타입 | 설명 |
|------|------|------|
| `total` | int | 전체 수집 아이템 수 |
| `today` | int | 오늘(UTC 00:00 기준) 수집된 아이템 수 |
| `recent` | array | 최근 수집된 아이템 5개 (`collected_at` 내림차순) |

### 예시 (curl)

```bash
curl http://localhost:8002/api/stats
```

---

## 3. GET /api/items

전체 수집 아이템을 `collected_at` 내림차순으로 반환합니다.

### 요청

파라미터 없음.

### 응답 (200 OK)

```json
[
  {
    "id": "uuid-1",
    "type": "text",
    "text": "수집된 텍스트",
    "tag": "p",
    "category": "일반",
    "memo": null,
    "url": "https://example.com/page",
    "domain": "example.com",
    "path": "/page",
    "title": "Example Page",
    "href": null,
    "src": null,
    "selector": null,
    "xhr_url": null,
    "collected_at": "2025-04-06T09:12:00"
  },
  {
    "id": "uuid-2",
    "type": "xhr",
    "text": "{\"key\": \"value\"}",
    "tag": null,
    "category": "가격",
    "memo": "API 응답 데이터",
    "url": "https://shop.example.com/products",
    "domain": "shop.example.com",
    "path": "/products",
    "title": "상품 목록",
    "href": null,
    "src": null,
    "selector": null,
    "xhr_url": "https://api.example.com/v1/products",
    "collected_at": "2025-04-06T08:30:00"
  }
]
```

### 예시 (curl)

```bash
curl http://localhost:8002/api/items
```

---

## 4. DELETE /api/items/{item_id}

특정 아이템을 삭제합니다.

### 경로 파라미터 (Path Parameters)

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| `item_id` | string (UUID) | 삭제할 아이템의 고유 ID |

### 응답 (200 OK)

```json
{
  "status": "ok"
}
```

### 응답 (404 Not Found)

```json
{
  "detail": "Item not found"
}
```

### 예시 (curl)

```bash
curl -X DELETE http://localhost:8002/api/items/a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

---

## 5. GET /api/export/csv

전체 수집 데이터를 CSV 파일로 내보냅니다.

### 요청

파라미터 없음.

### 응답

- **Content-Type:** `text/csv; charset=utf-8`
- **Content-Disposition:** `attachment; filename=datapicker_export.csv`
- **인코딩:** UTF-8 BOM (`\ufeff`) 포함 (Excel 한글 호환)

### CSV 컬럼

| 순서 | 컬럼명 | 원본 필드 |
|------|--------|-----------|
| 1 | ID | `id` |
| 2 | 유형 | `type` |
| 3 | 텍스트 | `text` |
| 4 | 카테고리 | `category` |
| 5 | 메모 | `memo` |
| 6 | URL | `url` |
| 7 | 제목 | `title` |
| 8 | 셀렉터 | `selector` |
| 9 | XHR URL | `xhr_url` |
| 10 | 수집일시 | `collected_at` (ISO 8601) |

### 예시 (curl)

```bash
curl -o datapicker_export.csv http://localhost:8002/api/export/csv
```

---

## 6. GET /api/sites

도메인별로 그룹화된 수집 요약 정보를 반환합니다.

### 요청

파라미터 없음.

### 응답 (200 OK)

```json
{
  "total_sites": 8,
  "sites": [
    {
      "domain": "github.com",
      "count": 34,
      "categories": {
        "일반": 20,
        "뉴스": 14
      },
      "last_saved": "2025-04-06T09:12:00",
      "page_titles": ["GitHub - Repository A", "GitHub - Repository B"]
    },
    {
      "domain": "news.ycombinator.com",
      "count": 12,
      "categories": {
        "뉴스": 12
      },
      "last_saved": "2025-04-05T18:45:00",
      "page_titles": ["Hacker News"]
    }
  ]
}
```

| 필드 | 타입 | 설명 |
|------|------|------|
| `total_sites` | int | 고유 도메인 수 |
| `sites` | array | 도메인별 요약 목록 (`last_saved` 내림차순 정렬) |
| `sites[].domain` | string | 도메인명 |
| `sites[].count` | int | 해당 도메인에서 수집된 아이템 수 |
| `sites[].categories` | object | 카테고리별 아이템 수 |
| `sites[].last_saved` | string | 최신 수집 일시 (ISO 8601) |
| `sites[].page_titles` | array | 수집된 페이지 제목 목록 (최대 5개, 중복 제거) |

### 참고 사항

- `domain`이 `null`이거나 빈 문자열인 아이템은 제외됩니다.
- `page_titles`는 수집 순서대로 최대 5개까지만 포함합니다.
- 정렬은 `last_saved` 기준 내림차순이며, 가장 최근에 데이터를 수집한 도메인이 먼저 표시됩니다.

### 예시 (curl)

```bash
curl http://localhost:8002/api/sites
```

---

## 7. GET /api/sites/{domain}/items

특정 도메인에 속하는 아이템을 페이지네이션과 함께 조회합니다.

### 경로 파라미터 (Path Parameters)

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| `domain` | string | 도메인명 (예: `github.com`) |

### 쿼리 파라미터 (Query Parameters)

| 파라미터 | 타입 | 기본값 | 설명 |
|----------|------|--------|------|
| `category` | string | `null` | 카테고리 필터 (예: `일반`, `가격`, `뉴스`) |
| `search` | string | `null` | `text` 및 `memo` 필드에서 검색 (`LIKE '%keyword%'`) |
| `page` | int | `1` | 페이지 번호 (최소 1) |
| `size` | int | `30` | 페이지당 아이템 수 (최소 1, 최대 200) |

### 응답 (200 OK)

```json
{
  "domain": "github.com",
  "total": 34,
  "page": 1,
  "category_counts": {
    "일반": 20,
    "뉴스": 14
  },
  "items": [
    {
      "id": "uuid-1",
      "type": "text",
      "text": "수집된 텍스트",
      "tag": "p",
      "category": "일반",
      "memo": null,
      "url": "https://github.com/user/repo",
      "title": "GitHub - Repository",
      "href": null,
      "selector": null,
      "xhr_url": null,
      "collected_at": "2025-04-06T09:12:00"
    }
  ]
}
```

| 필드 | 타입 | 설명 |
|------|------|------|
| `domain` | string | 요청된 도메인명 |
| `total` | int | 필터 적용 후 전체 아이템 수 |
| `page` | int | 현재 페이지 번호 |
| `category_counts` | object | 필터 적용 후 카테고리별 아이템 수 |
| `items` | array | 현재 페이지의 아이템 목록 (`collected_at` 내림차순) |

### 필터 로직

- **도메인 매칭:** `domain` 컬럼이 일치하거나 `url` 컬럼에 해당 도메인 문자열이 포함된 경우 (`url LIKE '%domain%'`)
- **카테고리 필터:** `category` 파라미터 지정 시 해당 카테고리만 포함
- **검색 필터:** `search` 파라미터 지정 시 `text LIKE '%keyword%'` 또는 `memo LIKE '%keyword%'`와 일치하는 항목만 포함
- **category_counts:** 페이지네이션 적용 전 필터링된 전체 결과에 대한 카테고리별 카운트

### 예시 (curl)

```bash
# 기본 조회
curl "http://localhost:8002/api/sites/github.com/items"

# 카테고리 필터 + 검색 + 페이지네이션
curl "http://localhost:8002/api/sites/github.com/items?category=뉴스&search=react&page=2&size=10"
```

---

## 8. GET /api/sites/{domain}/export

특정 도메인의 수집 데이터를 CSV 파일로 내보냅니다.

### 경로 파라미터 (Path Parameters)

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| `domain` | string | 도메인명 (예: `github.com`) |

### 응답

- **Content-Type:** `text/csv; charset=utf-8`
- **Content-Disposition:** `attachment; filename=datapicker_{safe_domain}.csv`
- **인코딩:** UTF-8 BOM (`\ufeff`) 포함

### 파일명 규칙

도메인명에서 `.`, `:`, `/` 문자가 `_`로 치환됩니다.

| 도메인 | 파일명 |
|--------|--------|
| `github.com` | `datapicker_github_com.csv` |
| `news.ycombinator.com` | `datapicker_news_ycombinator_com.csv` |
| `localhost:3000` | `datapicker_localhost_3000.csv` |

### CSV 컬럼

[GET /api/export/csv](#5-get-apiexportcsv)와 동일한 컬럼 구조입니다.

### 필터 로직

- `domain` 컬럼이 일치하거나 `url` 컬럼에 해당 도메인 문자열이 포함된 경우 (`url LIKE '%domain%'`)
- `collected_at` 내림차순 정렬

### 예시 (curl)

```bash
curl -o github_data.csv "http://localhost:8002/api/sites/github.com/export"
```

---

## DB 스키마

### 테이블: `collected_items`

| 컬럼 | 타입 | 제약 조건 | 인덱스 | 설명 |
|------|------|-----------|--------|------|
| `id` | String(36) | PRIMARY KEY | PK | UUID v4 (자동 생성) |
| `type` | String(20) | DEFAULT `"text"` | - | 수집 유형 (`text`, `element`, `xhr`, `wait`) |
| `text` | Text | NULLABLE | - | 수집된 텍스트 또는 JSON |
| `tag` | String(50) | NULLABLE | - | HTML 태그 이름 |
| `category` | String(20) | DEFAULT `"일반"` | - | 카테고리 |
| `memo` | Text | NULLABLE | - | 사용자 메모 |
| `url` | Text | NULLABLE | - | 원본 페이지 URL |
| `domain` | String(255) | NULLABLE | **YES** | URL에서 추출된 도메인 |
| `path` | String(500) | NULLABLE | - | URL에서 추출된 경로 |
| `title` | String(500) | NULLABLE | - | 페이지 제목 |
| `href` | Text | NULLABLE | - | 요소의 링크 URL |
| `src` | Text | NULLABLE | - | 미디어 URL |
| `selector` | String(500) | NULLABLE | - | CSS 셀렉터 |
| `xhr_url` | Text | NULLABLE | - | 원본 XHR 요청 URL |
| `collected_at` | DateTime | DEFAULT `utcnow()` | **YES** | 수집 일시 (UTC) |

### 인덱스

- `domain` — 도메인별 조회 성능 최적화 (`/api/sites` 관련 엔드포인트)
- `collected_at` — 시간순 정렬 및 오늘 수집 건수 필터링 성능 최적화

### 데이터베이스 파일

- **경로:** `datapicker.db` (SQLite, 실행 디렉토리 기준)
- **엔진 옵션:** `check_same_thread=False` (FastAPI 비동기 환경 호환)
- **테이블 생성:** 앱 시작 시 `on_startup` 이벤트에서 자동 생성 (`Base.metadata.create_all`)

---

## 오류 처리

### HTTP 상태 코드

| 상태 코드 | 설명 | 발생 조건 |
|-----------|------|-----------|
| **200** | 성공 | 정상 요청 처리 |
| **404** | Not Found | 존재하지 않는 `item_id`로 DELETE 요청 시 |
| **422** | Validation Error | Pydantic 모델 유효성 검사 실패 (잘못된 타입, 범위 초과 등) |

### 404 응답 예시

```json
{
  "detail": "Item not found"
}
```

### 422 응답 예시 (Pydantic 유효성 검사 오류)

```json
{
  "detail": [
    {
      "loc": ["query", "page"],
      "msg": "ensure this value is greater than or equal to 1",
      "type": "value_error.number.not_ge"
    }
  ]
}
```

### CORS 설정

모든 출처(origin)에서의 접근을 허용합니다:

```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],        # 모든 출처 허용
    allow_credentials=True,     # 인증 정보 포함 허용
    allow_methods=["*"],        # 모든 HTTP 메서드 허용
    allow_headers=["*"],        # 모든 헤더 허용
)
```

> **주의:** 프로덕션 환경에서는 `allow_origins`를 특정 도메인으로 제한하는 것을 권장합니다.
