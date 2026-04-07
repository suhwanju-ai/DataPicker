# DataPicker v2.0 — 설치 가이드

> **버전:** 2.0.0  
> **작성일:** 2025-04-06  
> **작성자:** H&J International  

---

## 목차

1. [사전 준비](#1-사전-준비)
2. [Backend 서버 설치 및 실행](#2-backend-서버-설치-및-실행)
3. [Chrome Extension 설치](#3-chrome-extension-설치)
4. [설치 확인](#4-설치-확인)
5. [코드 수정 후 재로드](#5-코드-수정-후-재로드)
6. [아이콘 파일 생성](#6-아이콘-파일-생성)
7. [자주 발생하는 오류](#7-자주-발생하는-오류)
8. [제거 방법](#8-제거-방법)

---

## 1. 사전 준비

### 1.1 시스템 요구사항

| 항목 | 최소 버전 |
|------|---------|
| Chrome | 120 이상 |
| Python | 3.11 이상 |
| OS | Windows 10+ / macOS 12+ / Ubuntu 22+ |

### 1.2 프로젝트 폴더 구조 확인

설치 전 아래 파일 구조가 완성되어 있어야 합니다.

```
chrome-extension/
├── manifest.json          ← Extension 설정
├── interceptor.js         ← XHR/Fetch 인터셉트 (document_start)
├── dynamic.js             ← 동적 사이트 엔진
├── core.js                ← 플로팅 툴바 핵심 로직
├── toolbar.css            ← 툴바 스타일
├── background.js          ← Service Worker
├── popup.html             ← 팝업 UI
├── popup.js               ← 팝업 로직
├── icons/
│   ├── icon16.png         ← 필수 (없으면 설치 오류)
│   ├── icon48.png         ← 필수
│   └── icon128.png        ← 필수
└── backend/
    ├── main.py            ← FastAPI 서버
    ├── migrate_v2.py      ← DB 마이그레이션 (최초 1회)
    └── requirements.txt   ← Python 패키지 목록
```

> **아이콘 파일이 없다면** → [6. 아이콘 파일 생성](#6-아이콘-파일-생성) 먼저 진행하세요.

---

## 2. Backend 서버 설치 및 실행

Extension이 수집한 데이터를 저장하려면 FastAPI 서버가 실행되고 있어야 합니다.

### 2.1 Python 가상환경 생성

```bash
cd chrome-extension/backend

# 가상환경 생성
python -m venv venv

# 가상환경 활성화
# Windows
venv\Scripts\activate

# macOS / Linux
source venv/bin/activate
```

### 2.2 패키지 설치

```bash
pip install -r requirements.txt
```

`requirements.txt` 내용:
```
fastapi==0.115.0
uvicorn[standard]==0.30.0
sqlalchemy==2.0.35
pydantic==2.9.0
```

### 2.3 DB 마이그레이션 (최초 1회만 실행)

```bash
python migrate_v2.py
```

정상 실행 시 출력:
```
✅ 컬럼 추가: domain
✅ 컬럼 추가: path
✅ 컬럼 추가: selector
✅ 컬럼 추가: xhr_url
✅ 인덱스 생성: ix_domain
✅ 인덱스 생성: ix_collected_at
✅ 인덱스 생성: ix_category
🎉 마이그레이션 완료 — 0건 domain 컬럼 업데이트
```

### 2.4 서버 실행

```bash
python main.py
```

정상 실행 시 출력:
```
INFO:     Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)
INFO:     Started reloader process
INFO:     Application startup complete.
```

브라우저에서 `http://localhost:8000/docs` 접속 → Swagger UI가 보이면 정상입니다.

> **서버는 Extension 사용 전에 항상 먼저 실행되어 있어야 합니다.**  
> 서버가 꺼진 상태에서 수집하면 chrome.storage.local 큐에 임시 저장되고, 서버 재시작 후 2분 이내에 자동 동기화됩니다.

### 2.5 서버 자동 시작 설정 (선택)

매번 터미널을 열지 않으려면 아래와 같이 자동 시작을 설정하세요.

**Windows — 배치 파일 시작 프로그램 등록**
```batch
@echo off
:: start_datapicker.bat
cd /d C:\경로\chrome-extension\backend
call venv\Scripts\activate
python main.py
```
`시작 메뉴 → 시작 프로그램 폴더`에 배치 파일 바로가기 추가

**macOS — launchd 서비스**
```xml
<!-- ~/Library/LaunchAgents/com.datapicker.backend.plist -->
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.datapicker.backend</string>
    <key>ProgramArguments</key>
    <array>
        <string>/경로/chrome-extension/backend/venv/bin/python</string>
        <string>/경로/chrome-extension/backend/main.py</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
</dict>
</plist>
```
```bash
launchctl load ~/Library/LaunchAgents/com.datapicker.backend.plist
```

---

## 3. Chrome Extension 설치

### 3.1 Chrome 확장 프로그램 페이지 열기

Chrome 주소창에 아래 주소를 입력하고 Enter:

```
chrome://extensions/
```

### 3.2 개발자 모드 활성화

페이지 **우측 상단**의 "개발자 모드" 토글을 **ON** 으로 켜세요.

```
┌─────────────────────────────────────────────┐
│  확장 프로그램              개발자 모드  [●] │  ← 파란색으로
└─────────────────────────────────────────────┘
```

개발자 모드를 켜면 상단에 3개 버튼이 새로 나타납니다:

```
[압축해제된 확장 프로그램을 로드합니다]  [확장 프로그램 압축]  [업데이트]
```

### 3.3 폴더 로드

**"압축해제된 확장 프로그램을 로드합니다"** 버튼을 클릭합니다.

파일 탐색기가 열리면 `chrome-extension/` **폴더** 를 선택하고 확인을 누릅니다.

```
📁 프로젝트/
  📁 chrome-extension/    ← 이 폴더를 선택
    📄 manifest.json
    📄 core.js
    ...
```

> **주의:** `manifest.json` 파일을 선택하는 것이 아니라 **폴더** 자체를 선택해야 합니다.

---

## 4. 설치 확인

### 4.1 Extensions 페이지 확인

설치가 완료되면 Extensions 페이지에 DataPicker 카드가 나타납니다.

```
┌──────────────────────────────┐
│  🎯 DataPicker               │
│  버전 2.0.0                  │
│                              │
│  [세부정보]  [삭제]    [●]   │
└──────────────────────────────┘
```

### 4.2 브라우저 아이콘 확인

Chrome 우측 상단 **퍼즐 아이콘(🧩)** 클릭 → DataPicker가 목록에 보이면 정상입니다.  
자주 사용한다면 **📌 (고정)** 버튼을 눌러 항상 표시되게 하세요.

### 4.3 동작 테스트

1. 아무 웹 페이지나 방문합니다 (예: `https://news.ycombinator.com`)
2. 텍스트를 마우스로 드래그합니다
3. 플로팅 툴바가 텍스트 위에 나타나면 정상입니다
4. **저장** 버튼 클릭 → 우측 하단에 "저장 완료 ✅" 토스트가 나타나면 완전히 동작하는 것입니다

---

## 5. 코드 수정 후 재로드

파일을 수정할 때마다 Extension을 새로고침해야 변경사항이 반영됩니다.

### 방법 1 — Extensions 페이지에서 새로고침 (권장)

```
chrome://extensions/ 접속
→ DataPicker 카드 하단의 🔄 아이콘 클릭
```

### 방법 2 — 단축키

Extensions 페이지가 열린 상태에서:
```
Windows / Linux : Ctrl + R
macOS           : Cmd  + R
```

### 방법 3 — 방문 중인 페이지에서 확인

Content Script(`core.js`, `dynamic.js`, `interceptor.js`) 변경 시에는 Extension 새로고침 후 **해당 탭도 새로고침(F5)** 해야 합니다.

### 파일별 재로드 필요 여부

| 파일 | 재로드 필요 | 탭 새로고침 필요 |
|------|-----------|--------------|
| `manifest.json` | ✅ 필수 | ✅ 필수 |
| `background.js` | ✅ 필수 | ❌ 불필요 |
| `core.js` | ✅ 필수 | ✅ 필수 |
| `dynamic.js` | ✅ 필수 | ✅ 필수 |
| `interceptor.js` | ✅ 필수 | ✅ 필수 |
| `popup.html/js` | ✅ 필수 | ❌ 불필요 |
| `toolbar.css` | ✅ 필수 | ✅ 필수 |
| `backend/main.py` | ❌ 불필요 | ❌ 불필요 (서버 재시작만) |

---

## 6. 아이콘 파일 생성

`icons/` 폴더의 PNG 파일이 없으면 Extension 설치 시 오류가 납니다.  
아래 스크립트로 임시 아이콘을 빠르게 생성하세요.

```bash
pip install Pillow
mkdir icons
```

```python
# create_icons.py
from PIL import Image, ImageDraw

for size in [16, 48, 128]:
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 배경 원 (인디고)
    draw.ellipse([0, 0, size, size], fill=(99, 102, 241, 255))

    # 중앙 흰색 원
    margin = size // 5
    draw.ellipse(
        [margin, margin, size - margin, size - margin],
        fill=(255, 255, 255, 220)
    )
    img.save(f'icons/icon{size}.png')
    print(f'✅ icon{size}.png 생성 완료')
```

```bash
python create_icons.py
```

---

## 7. 자주 발생하는 오류

### 오류 1 — `manifest.json 파일을 찾을 수 없습니다`

**원인:** 폴더 선택을 잘못했습니다.  
**해결:** `chrome-extension/` 폴더 자체를 선택하세요. `manifest.json` 파일을 직접 선택하면 안 됩니다.

---

### 오류 2 — `Service worker registration failed`

**원인:** `background.js`에 문법 오류가 있습니다.  
**해결:**
```
chrome://extensions/ → DataPicker → "서비스 워커" 링크 클릭
→ 콘솔에서 오류 내용 확인 후 수정
```

---

### 오류 3 — `Could not load icon 'icons/icon48.png'`

**원인:** 아이콘 PNG 파일이 없습니다.  
**해결:** [6. 아이콘 파일 생성](#6-아이콘-파일-생성)을 따라 아이콘을 만드세요.

---

### 오류 4 — 툴바가 나타나지 않음

**원인 및 해결 순서:**

1. Backend 서버가 실행 중인지 확인
   ```bash
   # 실행 중이 아니라면
   cd backend && python main.py
   ```
2. Extension이 최신 코드로 로드되어 있는지 확인 (새로고침)
3. 해당 탭을 F5로 새로고침
4. 페이지에서 F12 → Console 탭에서 `[DataPicker]` 관련 오류 확인

---

### 오류 5 — `ERR_CONNECTION_REFUSED` (저장 실패)

**원인:** FastAPI 서버가 실행되지 않았습니다.  
**해결:** 터미널에서 서버를 먼저 실행하세요.
```bash
cd chrome-extension/backend
source venv/bin/activate   # Windows: venv\Scripts\activate
python main.py
```

서버 없이 수집한 데이터는 자동으로 로컬 큐에 저장되며, 서버 실행 후 2분 이내에 자동 동기화됩니다.

---

### 오류 6 — `Uncaught SyntaxError` (Content Script)

**원인:** `core.js`, `dynamic.js`, `interceptor.js` 중 하나에 문법 오류가 있습니다.  
**해결:**
```
F12 → Console 탭 → 오류 파일명과 라인 번호 확인 → 코드 수정 후 Extension 재로드
```

---

### 오류 7 — SPA 사이트에서 툴바가 안 나타남 (라우트 전환 후)

**원인:** `dynamic.js`가 올바르게 로드되지 않았거나 `pushState` 래핑이 실패했습니다.  
**해결:**
```
chrome://extensions/ → DataPicker → 새로고침
→ 해당 사이트 탭 새로고침 (F5)
→ 콘솔에서 [DataPicker] 라우트 감지 로그 확인
```

---

## 8. 제거 방법

### Extension 제거

```
chrome://extensions/ 접속
→ DataPicker 카드 → [삭제] 버튼 클릭
→ "제거" 확인
```

### Backend 및 DB 제거

```bash
# 서버 종료
Ctrl + C

# DB 파일 삭제 (수집 데이터 전체 삭제)
rm chrome-extension/backend/datapicker.db

# 가상환경 삭제
rm -rf chrome-extension/backend/venv
```

---

## 빠른 시작 요약

```bash
# 1. Backend 설치 및 실행
cd chrome-extension/backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
python migrate_v2.py        # 최초 1회
python main.py              # 서버 실행 (종료하지 말 것)

# 2. 아이콘 생성 (없는 경우)
mkdir icons && python create_icons.py

# 3. Chrome Extension 설치
# chrome://extensions/ → 개발자 모드 ON
# → 압축해제된 확장 프로그램 로드 → chrome-extension/ 폴더 선택

# 4. 동작 확인
# 아무 웹 페이지에서 텍스트 드래그 → 플로팅 툴바 등장 확인
```

---

*Last updated: 2025-04-06 | v2.0.0*
