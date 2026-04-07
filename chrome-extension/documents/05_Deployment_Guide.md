# DataPicker v2.0 — Deployment & Operations Guide

---

## 1. 시스템 요구 사항

| 항목 | 요구 사항 |
|---|---|
| **Python** | 3.11 이상 |
| **브라우저** | Chrome 120+ 또는 Edge 120+ |
| **운영체제** | Windows 10/11 (테스트 완료), macOS, Linux |
| **디스크** | ~50MB (앱) + DB 크기 |
| **메모리** | ~100MB (백엔드) + Chrome 확장 프로그램 오버헤드 |

---

## 2. 설치 단계

### 2.1 백엔드 설정

```bash
cd chrome-extension/backend
```

**옵션 A: start.bat 사용 (Windows)**

```bash
start.bat
```

> `start.bat`이 가상환경 생성, 의존성 설치, 서버 실행을 자동으로 처리합니다.

**옵션 B: 수동 설치**

```bash
# 가상환경 생성
python -m venv venv

# 가상환경 활성화
venv\Scripts\activate       # Windows
source venv/bin/activate    # macOS/Linux

# 의존성 설치
pip install -r requirements.txt

# 서버 실행
python main.py
```

> 서버가 정상 실행되면 `http://localhost:8002`에서 접근 가능합니다.

### 2.2 DB 마이그레이션 (기존 v1 사용자)

v1에서 업그레이드하는 경우 마이그레이션 스크립트를 실행해야 합니다:

```bash
cd chrome-extension/backend
python migrate_v2.py
```

> 마이그레이션은 멱등성이 보장되므로 여러 번 실행해도 안전합니다.

### 2.3 Chrome 확장 프로그램 설치

1. Chrome 주소창에 `chrome://extensions/` 입력
2. 오른쪽 상단의 **"개발자 모드"** 토글 활성화
3. **"압축해제된 확장 프로그램을 로드합니다"** 버튼 클릭
4. `chrome-extension/` 디렉토리 선택
5. **확인**: 도구 모음에 DataPicker 아이콘이 표시되는지 확인
6. **확인**: 아무 페이지나 열고 개발자 도구 콘솔에서 `[DP]` 로그가 출력되는지 확인

---

## 3. 설정 (Configuration)

| 설정 항목 | 위치 | 기본값 | 설명 |
|---|---|---|---|
| `API_BASE` | `core.js`, `popup.js`, `dashboard/` | `http://localhost:8002` | 백엔드 서버 URL |
| `DATABASE_URL` | `backend/main.py` | `sqlite:///datapicker.db` | SQLite 파일 경로 |
| Port | `backend/main.py` | `8000` | 서버 포트 |
| 오프라인 큐 동기화 | `background.js` | 2분 | 오프라인 큐 재시도 알람 간격 |
| XHR 크기 제한 | `interceptor.js` | 100KB | 인터셉트할 최대 응답 크기 |
| 라우트 디바운스 | `dynamic.js` | 300ms | SPA 라우트 변경 감지 디바운스 시간 |

---

## 4. 디렉토리 구조

```
chrome-extension/
├── manifest.json          # 확장 프로그램 매니페스트
├── interceptor.js         # XHR/Fetch 인터셉터 (MAIN world)
├── dynamic.js             # SPA 동적 라우트 감지
├── core.js                # 핵심 기능 (툴바, Pick Mode, Wait-for)
├── toolbar.css            # 툴바 및 하이라이트 스타일
├── background.js          # Service Worker (API 통신, 오프라인 큐)
├── popup.html             # 팝업 UI
├── popup.js               # 팝업 로직
├── dashboard/
│   └── index.html         # 대시보드 (Site Space, 검색, CSV 내보내기)
├── icons/                 # 확장 프로그램 아이콘
├── documents/
│   ├── 01_Architecture.md
│   ├── 02_API_Reference.md
│   ├── 03_Extension_DevGuide.md
│   ├── 04_Database_Schema.md
│   └── 05_Deployment_Guide.md
└── backend/
    ├── main.py            # FastAPI 서버
    ├── migrate_v2.py      # v1→v2 마이그레이션 스크립트
    ├── test_v2_api.py     # API 테스트
    ├── requirements.txt   # Python 의존성
    ├── start.bat          # Windows 원클릭 실행
    └── datapicker.db      # SQLite DB (자동 생성)
```

---

## 5. 설치 확인 체크리스트

설치 완료 후 다음 항목을 순서대로 확인하세요:

- [ ] **백엔드 Swagger**: `http://localhost:8002/docs`에서 Swagger UI가 로드되는지 확인
- [ ] **API 테스트**: `python test_v2_api.py` 실행 시 모든 테스트 통과
- [ ] **확장 프로그램 상태**: `chrome://extensions/`에서 오류 없음
- [ ] **콘솔 로그**: 아무 페이지에서 개발자 도구 콘솔에 3개의 `[DP]` 로드 메시지가 올바른 순서로 출력
- [ ] **툴바 표시**: 페이지에서 텍스트 선택 시 툴바가 나타남
- [ ] **저장 기능**: 저장 버튼 클릭 시 "저장 완료" 토스트 표시, `/api/stats`에서 건수 증가 확인
- [ ] **Pick Mode**: 🎯 버튼 클릭 시 요소 호버 하이라이트 동작, 클릭 시 캡처
- [ ] **팝업**: 확장 프로그램 아이콘 클릭 시 통계 표시
- [ ] **대시보드**: "데이터 보기" 클릭 시 사이트 목록 로드
- [ ] **CSV 내보내기**: Export 시 유효한 CSV 파일 다운로드

---

## 6. 문제 해결 (Troubleshooting)

| 문제 | 원인 | 해결 방법 |
|---|---|---|
| 툴바가 나타나지 않음 | Content Script 미주입 | `manifest.json` 확인 후 확장 프로그램 새로고침 |
| 저장 실패 | 백엔드 미실행 | 백엔드 시작 (`start.bat` 또는 `python main.py`) |
| "오프라인 큐에 추가" 토스트 | 백엔드 접속 불가 | 백엔드 상태 확인. 큐에 저장된 데이터는 백엔드 복구 시 자동 동기화 |
| XHR 인터셉트 미동작 | 기능 비활성 상태 | 팝업에서 XHR 인터셉트 토글 활성화 |
| Shadow DOM 요소 선택 불가 | Closed Shadow Root | 지원 불가 (브라우저 보안 정책) |
| CSV에서 한글 깨짐 | BOM 누락 | 백엔드가 UTF-8 BOM을 자동으로 추가함. 최신 버전 확인 |
| 업데이트 후 확장 오류 | 오래된 Service Worker | `chrome://extensions/`에서 제거 후 다시 로드 |
| 대시보드가 비어 있음 | 수집된 데이터 없음 | 먼저 데이터를 수집한 후 확인 |
| Pick Mode 하이라이트 미동작 | CSS 충돌 | `toolbar.css`가 `!important`를 사용하여 우선순위 보장. 페이지 새로고침 시도 |
| SPA 네비게이션 미감지 | 커스텀 라우터 | 대부분의 프레임워크는 `pushState` 래핑으로 지원됨 |

---

## 7. 데이터 관리

### 백업

```bash
cd chrome-extension/backend
copy datapicker.db datapicker_backup.db
```

### 초기화 (전체 데이터 삭제)

```bash
cd chrome-extension/backend
del datapicker.db
# 서버를 재시작하면 새로운 빈 DB가 자동 생성됩니다
```

### 내보내기 (Export)

| 방법 | URL / 경로 |
|---|---|
| 전체 데이터 CSV | `http://localhost:8002/api/export/csv` |
| 사이트별 CSV | `http://localhost:8002/api/sites/{domain}/export` |
| 대시보드에서 내보내기 | 각 사이트의 CSV 버튼 클릭 |

---

## 8. 성능 참고 사항

| 지표 | 목표 | 구현 방식 |
|---|---|---|
| MutationObserver 오버헤드 | CPU 1% 미만 | `requestAnimationFrame` 스로틀링 |
| SPA 재초기화 시간 | 300ms 미만 | 300ms 디바운스 |
| XHR 인터셉트 오버헤드 | 5ms 미만 | 비동기 `clone().text()` 처리 |
| Wait-for 반응 시간 | 50ms 미만 | `MutationObserver` 사용 (폴링 없음) |

---

## 9. 보안 참고 사항

### 기본 원칙

- **XHR 인터셉트**: 기본적으로 **OFF** 상태. 사용자가 명시적으로 활성화해야 동작
- **모든 데이터는 로컬에 저장** — 클라우드 동기화 없음

### 차단 URL 패턴

다음 패턴이 포함된 URL의 XHR 응답은 자동으로 인터셉트에서 제외됩니다:

`auth`, `oauth`, `token`, `login`, `payment`, `checkout`, `card`, `password`, `secret`, `credential`, `api_key`

### 접근 제한

| 항목 | 정책 |
|---|---|
| Shadow DOM | Open 모드만 접근 가능 |
| Cross-origin iframe | 접근 불가 (브라우저 보안 정책) |
| CORS | 모든 출처 허용 (로컬 개발 전용) |

> **주의**: 현재 CORS 설정은 로컬 개발 환경 기준입니다. 외부에 배포하는 경우 CORS 정책을 반드시 제한하세요.