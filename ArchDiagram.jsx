import { useState } from "react";

// ─── 색상 팔레트 ───────────────────────────────────────────
const C = {
  bg:       "#050d1a",
  panel:    "#0a1628",
  border:   "rgba(99,102,241,0.2)",
  ext:      "#6366f1",   // Extension
  dynamic:  "#f59e0b",   // dynamic.js
  intercept:"#ef4444",   // interceptor.js
  core:     "#10b981",   // core.js
  bg_svc:   "#8b5cf6",   // background
  popup:    "#3b82f6",   // popup
  api:      "#06b6d4",   // FastAPI
  db:       "#f97316",   // DB
  site:     "#ec4899",   // Site Space
  text:     "#e2e8f0",
  muted:    "#64748b",
  line:     "rgba(99,102,241,0.35)",
};

// ─── 탭 데이터 ───────────────────────────────────────────
const TABS = ["전체 아키텍처", "데이터 흐름", "동적 엔진", "DB 스키마"];

// ─── 공통 컴포넌트 ────────────────────────────────────────

function Box({ x, y, w = 160, h = 56, color, label, sub, badge, onClick, selected, dimmed }) {
  const opacity = dimmed ? 0.25 : 1;
  return (
    <g style={{ cursor: onClick ? "pointer" : "default", opacity }}
       onClick={onClick}>
      <rect x={x} y={y} width={w} height={h} rx={10}
        fill={`${color}18`}
        stroke={selected ? color : `${color}55`}
        strokeWidth={selected ? 2 : 1.5} />
      {selected && (
        <rect x={x} y={y} width={w} height={h} rx={10}
          fill="none" stroke={color} strokeWidth={1}
          opacity={0.3} strokeDasharray="4 3" />
      )}
      {/* 상단 색상 바 */}
      <rect x={x+1} y={y+1} width={w-2} height={4} rx={4} fill={color} opacity={0.6} />
      <text x={x + w/2} y={y + (sub ? 26 : h/2 + 5)} textAnchor="middle"
        fill={C.text} fontSize={11.5} fontWeight={600}
        fontFamily="'DM Mono', monospace, sans-serif">
        {label}
      </text>
      {sub && (
        <text x={x + w/2} y={y + 42} textAnchor="middle"
          fill={C.muted} fontSize={9.5} fontFamily="sans-serif">
          {sub}
        </text>
      )}
      {badge && (
        <g>
          <rect x={x + w - 32} y={y - 8} width={32} height={16} rx={8}
            fill={color} opacity={0.9} />
          <text x={x + w - 16} y={y + 4} textAnchor="middle"
            fill="white" fontSize={8.5} fontWeight={700}>
            {badge}
          </text>
        </g>
      )}
    </g>
  );
}

function Arrow({ x1, y1, x2, y2, color = C.line, dash = false, label, bend }) {
  let d;
  if (bend === "h") {
    const mx = (x1 + x2) / 2;
    d = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
  } else if (bend === "v") {
    const my = (y1 + y2) / 2;
    d = `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`;
  } else {
    d = `M${x1},${y1} L${x2},${y2}`;
  }
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  return (
    <g>
      <defs>
        <marker id={`arr-${color.replace(/[^a-z0-9]/gi,"")}`}
          markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto">
          <polygon points="0 0, 7 3.5, 0 7" fill={color} opacity={0.8} />
        </marker>
      </defs>
      <path d={d} fill="none" stroke={color} strokeWidth={1.5}
        strokeDasharray={dash ? "5 3" : undefined}
        markerEnd={`url(#arr-${color.replace(/[^a-z0-9]/gi,"")})`}
        opacity={0.75} />
      {label && (
        <text x={mx} y={my - 5} textAnchor="middle"
          fill={color} fontSize={8.5} opacity={0.9}
          fontFamily="monospace">
          {label}
        </text>
      )}
    </g>
  );
}

function GroupBox({ x, y, w, h, label, color }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={14}
        fill={`${color}07`} stroke={`${color}30`} strokeWidth={1.5}
        strokeDasharray="6 4" />
      <rect x={x + 12} y={y - 9} width={label.length * 7 + 16} height={18} rx={9}
        fill={C.panel} stroke={`${color}40`} strokeWidth={1} />
      <text x={x + 20} y={y + 4} fill={color} fontSize={10} fontWeight={700}
        fontFamily="monospace" opacity={0.9}>
        {label}
      </text>
    </g>
  );
}

// ─── 상세 정보 패널 ────────────────────────────────────────
const DETAILS = {
  interceptor: {
    title: "interceptor.js",
    color: C.intercept,
    desc: "XHR/Fetch 프로토타입을 페이지 스크립트보다 먼저 래핑합니다.",
    items: [
      "document_start에서 주입 (최초 실행)",
      "XMLHttpRequest.prototype.open/send 래핑",
      "window.fetch 비동기 래핑 (clone 방식)",
      "glob 패턴으로 대상 URL 필터링",
      "금융·인증 URL 자동 차단",
      "100KB 초과 응답 → 사용자 확인 요청",
      "기본값: OFF (팝업에서 명시적 활성화 필요)",
    ],
  },
  dynamic: {
    title: "dynamic.js",
    color: C.dynamic,
    desc: "현대 동적 웹을 위한 4가지 수집 엔진을 제공합니다.",
    items: [
      "① SPA 라우트 감지: pushState/replaceState 래핑 + popstate",
      "② MutationObserver: RAF throttle 기반 DOM 변경 감지",
      "③ Wait-for 모드: CSS 셀렉터 등록 → 요소 등장 시 자동 캡처",
      "④ Shadow DOM: composedPath() + 스타일 주입",
      "300ms 디바운스로 연속 라우트 전환 방지",
      "beforeunload 시 Observer 자동 disconnect",
    ],
  },
  core: {
    title: "core.js",
    color: C.core,
    desc: "플로팅 툴바의 생성·표시·저장 흐름을 담당합니다.",
    items: [
      "플로팅 툴바 DOM 생성 및 위치 계산",
      "텍스트 드래그 감지 (mouseup + Selection API)",
      "카테고리 선택 드롭다운",
      "메모 입력 패널 (슬라이드 확장)",
      "window.__dpCore 인터페이스 노출",
      "reinitialize(): SPA 전환 시 DOM 재생성",
      "saveData(): chrome.runtime.sendMessage 전송",
    ],
  },
  background: {
    title: "background.js",
    color: C.bg_svc,
    desc: "Service Worker. API 전송 및 오프라인 큐를 관리합니다.",
    items: [
      "SAVE_DATA 메시지 수신 → POST /api/collect",
      "API 실패 시 chrome.storage.local 큐 저장",
      "chrome.alarms 2분 주기 큐 자동 동기화",
      "컨텍스트 메뉴 (우클릭 '저장') 등록·처리",
      "SET_INTERCEPT 메시지 content_script에 릴레이",
      "INTERCEPT_LARGE_RESPONSE 처리 → 탭 확인 요청",
    ],
  },
  popup: {
    title: "popup.html/js",
    color: C.popup,
    desc: "Extension 팝업 UI. 통계·설정·동적 수집 제어.",
    items: [
      "전체/오늘 수집 건수 실시간 표시",
      "서버 연결 상태 표시 (온라인/오프라인)",
      "최근 저장 5건 목록",
      "요소 선택 모드 토글",
      "Wait-for 셀렉터·타임아웃·카테고리 입력",
      "XHR 인터셉트 ON/OFF + URL 패턴 설정",
      "Site Space 대시보드 열기 링크",
    ],
  },
  backend: {
    title: "FastAPI Backend",
    color: C.api,
    desc: "localhost:8000. 수집 데이터 저장·조회 API.",
    items: [
      "POST /api/collect — 데이터 저장 (domain 자동 추출)",
      "GET  /api/stats   — 전체/오늘 통계 + 최근 5건",
      "GET  /api/items   — 전체 목록 (카테고리·페이지네이션)",
      "GET  /api/sites   — 도메인별 수집 현황",
      "GET  /api/sites/{domain}/items — 사이트별 항목",
      "GET  /api/sites/{domain}/export — 사이트별 CSV",
      "DELETE /api/items/{id} — 항목 삭제",
      "CORS: allow_origins=['*'] (로컬 전용)",
    ],
  },
  database: {
    title: "SQLite DB",
    color: C.db,
    desc: "datapicker.db. 수집 데이터 영구 저장소.",
    items: [
      "collected_items 단일 테이블",
      "type: text | element | xhr | wait",
      "domain, path 컬럼 (v2.0 신규, INDEX)",
      "selector 컬럼 (Wait-for 셀렉터 기록)",
      "xhr_url 컬럼 (원본 XHR URL)",
      "INDEX: domain, category, collected_at",
      "migrate_v2.py로 v1.0 → v2.0 마이그레이션",
    ],
  },
  sitespace: {
    title: "Site Space Dashboard",
    color: C.site,
    desc: "React SPA 대시보드. 도메인별 수집 데이터 통합 뷰.",
    items: [
      "3단 레이아웃: 사이트 목록 | 항목 뷰 | 통계 패널",
      "도메인 기준 자동 그룹핑",
      "카테고리 분포 컬러 바 시각화",
      "카테고리 탭 필터 + 키워드 검색 (디바운스)",
      "type='xhr' 항목 JSON 트리뷰",
      "사이트별 CSV 내보내기",
      "파비콘 자동 로딩 (Google S2 API)",
    ],
  },
};

// ══════════════════════════════════════════════════════════
// VIEW 1: 전체 아키텍처
// ══════════════════════════════════════════════════════════
function ArchView({ selected, onSelect }) {
  const dim = (k) => selected && selected !== k;
  return (
    <svg width="860" height="580" viewBox="0 0 860 580">
      {/* ── 레이어 박스 ── */}
      <GroupBox x={20}  y={20}  w={820} h={320} label="Chrome Browser" color={C.ext} />
      <GroupBox x={40}  y={44}  w={200} h={200} label="Popup" color={C.popup} />
      <GroupBox x={260} y={44}  w={560} h={288} label="Web Page + Content Scripts" color={C.core} />
      <GroupBox x={280} y={64}  w={520} h={240} label="Content Script Layer" color={C.dynamic} />

      {/* ── Popup ── */}
      <Box x={55} y={80} w={170} h={52} color={C.popup}
        label="popup.html / popup.js"
        sub="통계 · 설정 · 동적수집 UI"
        onClick={() => onSelect("popup")} selected={selected==="popup"} dimmed={dim("popup")} />

      {/* ── Content Scripts ── */}
      <Box x={300} y={88} w={155} h={52} color={C.intercept}
        label="interceptor.js"
        sub="XHR/Fetch 래핑 · document_start"
        badge="START"
        onClick={() => onSelect("interceptor")} selected={selected==="interceptor"} dimmed={dim("interceptor")} />
      <Box x={475} y={88} w={155} h={52} color={C.dynamic}
        label="dynamic.js"
        sub="SPA · MO · Wait-for · ShadowDOM"
        onClick={() => onSelect("dynamic")} selected={selected==="dynamic"} dimmed={dim("dynamic")} />
      <Box x={650} y={88} w={120} h={52} color={C.core}
        label="core.js"
        sub="툴바 · 저장 · reinit"
        onClick={() => onSelect("core")} selected={selected==="core"} dimmed={dim("core")} />

      {/* Floating Toolbar */}
      <rect x={300} y={178} width={480} height={30} rx={8}
        fill={`${C.core}15`} stroke={`${C.core}30`} strokeWidth={1} />
      <text x={540} y={197} textAnchor="middle" fill={C.core} fontSize={10}
        opacity={0.7} fontFamily="monospace">
        🎯 Floating Toolbar · 토스트 · 진행 바 · 메모 패널
      </text>

      {/* ── module 연결선 ── */}
      <Arrow x1={455} y1={114} x2={475} y2={114} color={C.dynamic} />
      <Arrow x1={630} y1={114} x2={650} y2={114} color={C.core} />
      <Arrow x1={378} y1={140} x2={378} y2={178} color={C.core} />
      <Arrow x1={552} y1={140} x2={552} y2={178} color={C.dynamic} />
      <Arrow x1={710} y1={140} x2={710} y2={178} color={C.core} />

      {/* __dpCore 인터페이스 */}
      <line x1={630} y1={95} x2={650} y2={95} stroke={C.core} strokeWidth={1} strokeDasharray="3 2" opacity={0.5} />

      {/* ── Background Service Worker ── */}
      <Box x={40} y={260} w={780} h={52} color={C.bg_svc}
        label="Background Service Worker  (background.js)"
        sub="API 전송 · 오프라인 큐 · 알람 동기화 · 컨텍스트 메뉴 · 메시지 라우팅"
        onClick={() => onSelect("background")} selected={selected==="background"} dimmed={dim("background")} />

      {/* popup → background */}
      <Arrow x1={140} y1={132} x2={140} y2={260} color={C.popup} label="chrome.runtime" bend="v" />
      {/* content → background */}
      <Arrow x1={460} y1={208} x2={460} y2={260} color={C.ext} label="sendMessage" />

      {/* ── Backend ── */}
      <Box x={260} y={376} w={340} h={68} color={C.api}
        label="FastAPI Backend  :8000"
        sub="/api/collect · /api/stats · /api/items · /api/sites · /api/export"
        onClick={() => onSelect("backend")} selected={selected==="backend"} dimmed={dim("backend")} />

      {/* background → backend */}
      <Arrow x1={430} y1={312} x2={430} y2={376} color={C.api} label="HTTP fetch" />

      {/* ── DB ── */}
      <Box x={100} y={380} w={140} h={60} color={C.db}
        label="SQLite DB"
        sub="datapicker.db"
        onClick={() => onSelect("database")} selected={selected==="database"} dimmed={dim("database")} />
      <Arrow x1={260} y1={410} x2={240} y2={410} color={C.db} label="SQLAlchemy" />

      {/* ── Site Space ── */}
      <Box x={630} y={376} w={200} h={68} color={C.site}
        label="Site Space Dashboard"
        sub="React SPA · 도메인별 통합 뷰"
        onClick={() => onSelect("sitespace")} selected={selected==="sitespace"} dimmed={dim("sitespace")} />
      <Arrow x1={600} y1={410} x2={630} y2={410} color={C.site} label="GET /api/sites" />

      {/* ── 범례 ── */}
      <g transform="translate(20, 510)">
        {[
          [C.intercept, "interceptor.js"],
          [C.dynamic,   "dynamic.js"],
          [C.core,      "core.js"],
          [C.bg_svc,    "background.js"],
          [C.popup,     "popup"],
          [C.api,       "FastAPI"],
          [C.db,        "SQLite"],
          [C.site,      "Site Space"],
        ].map(([color, label], i) => (
          <g key={i} transform={`translate(${i * 106}, 0)`}>
            <rect width={10} height={10} y={-2} rx={3} fill={color} opacity={0.8} />
            <text x={14} y={8} fill={C.muted} fontSize={9} fontFamily="monospace">{label}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}

// ══════════════════════════════════════════════════════════
// VIEW 2: 데이터 흐름
// ══════════════════════════════════════════════════════════
function FlowView() {
  const steps = [
    { x: 60,  y: 60,  color: C.text,      icon: "🖱", label: "사용자 액션",  sub: "텍스트 드래그\n요소 클릭\nWait-for 등록" },
    { x: 60,  y: 180, color: C.core,      icon: "🎯", label: "core.js",      sub: "선택 감지\n툴바 표시\n카테고리·메모" },
    { x: 60,  y: 300, color: C.dynamic,   icon: "⚡", label: "dynamic.js",   sub: "MO 감지\nSPA 재초기화\nWait-for 자동캡처" },
    { x: 60,  y: 420, color: C.intercept, icon: "🔌", label: "interceptor",  sub: "XHR/Fetch 래핑\nURL 패턴 매칭\n보안 차단" },
    { x: 340, y: 240, color: C.bg_svc,    icon: "⚙️", label: "background.js", sub: "메시지 수신\nAPI 전송\n오프라인 큐" },
    { x: 340, y: 380, color: "#94a3b8",   icon: "💾", label: "로컬 큐",        sub: "chrome.storage\n오프라인 임시저장\n2분 자동 동기화" },
    { x: 580, y: 180, color: C.api,       icon: "🚀", label: "FastAPI",        sub: "POST /api/collect\ndomain 자동 추출\nSQLAlchemy 저장" },
    { x: 580, y: 320, color: C.db,        icon: "🗄", label: "SQLite DB",      sub: "collected_items\n17개 컬럼\nINDEX: domain, cat" },
    { x: 580, y: 440, color: C.site,      icon: "📊", label: "Site Space",     sub: "도메인별 뷰\nCSV 내보내기\n카테고리 필터" },
  ];

  const W = 160, H = 80;
  return (
    <svg width="820" height="560" viewBox="0 0 820 560">
      {steps.map(({ x, y, color, icon, label, sub }, i) => (
        <g key={i}>
          <rect x={x} y={y} width={W} height={H} rx={12}
            fill={`${color}15`} stroke={`${color}50`} strokeWidth={1.5} />
          <rect x={x+1} y={y+1} width={W-2} height={5} rx={4} fill={color} opacity={0.5} />
          <text x={x+14} y={y+22} fontSize={16}>{icon}</text>
          <text x={x+36} y={y+22} fill={C.text} fontSize={11.5} fontWeight={700}
            fontFamily="monospace">{label}</text>
          {sub.split("\n").map((s, j) => (
            <text key={j} x={x+14} y={y+38+j*13} fill={C.muted} fontSize={9.5}>{s}</text>
          ))}
        </g>
      ))}

      {/* 흐름 화살표 */}
      {/* 사용자 → core */}
      <Arrow x1={140} y1={140} x2={140} y2={180} color={C.core} label="mouseup / click" />
      {/* 사용자 → dynamic */}
      <Arrow x1={100} y1={140} x2={100} y2={300} color={C.dynamic} label="DOM 변경" bend="v" />
      {/* 사용자 → interceptor */}
      <Arrow x1={80} y1={140} x2={80} y2={420} color={C.intercept} label="XHR 발생" bend="v" />

      {/* core → background */}
      <Arrow x1={220} y1={240} x2={340} y2={280} color={C.core} label="sendMessage\nSAVE_DATA" bend="h" />
      {/* dynamic → background */}
      <Arrow x1={220} y1={300} x2={340} y2={290} color={C.dynamic} label="" bend="h" />
      {/* interceptor → background */}
      <Arrow x1={220} y1={420} x2={340} y2={320} color={C.intercept} bend="h" />

      {/* background → API (성공) */}
      <Arrow x1={500} y1={265} x2={580} y2={220} color={C.api} label="HTTP POST\n(온라인)" bend="h" />
      {/* background → 큐 (실패) */}
      <Arrow x1={420} y1={320} x2={420} y2={380} color="#475569" label="API 실패시" />
      {/* 큐 → API (동기화) */}
      <Arrow x1={500} y1={410} x2={580} y2={280} color={C.api} label="2분 자동\n동기화" bend="h" />

      {/* API → DB */}
      <Arrow x1={660} y1={260} x2={660} y2={320} color={C.db} label="SQLAlchemy ORM" />
      {/* DB → SiteSpace */}
      <Arrow x1={660} y1={400} x2={660} y2={440} color={C.site} label="GET /api/sites" />

      {/* 수집 타입 레이블 */}
      <g transform="translate(30, 510)">
        <text fill={C.muted} fontSize={9.5} fontFamily="monospace">수집 타입: </text>
        {[["text", C.core], ["element", C.dynamic], ["xhr", C.intercept], ["wait", C.dynamic]].map(([t, c], i) => (
          <g key={i} transform={`translate(${70 + i * 90}, 0)`}>
            <rect width={50} height={14} y={-11} rx={7} fill={`${c}25`} stroke={`${c}60`} strokeWidth={1} />
            <text x={25} y={0} textAnchor="middle" fill={c} fontSize={9} fontWeight={600} fontFamily="monospace">{t}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}

// ══════════════════════════════════════════════════════════
// VIEW 3: 동적 엔진 상세
// ══════════════════════════════════════════════════════════
function DynamicView() {
  const engines = [
    {
      x: 30, y: 40, w: 185, h: 200, color: C.dynamic,
      title: "① SPA 라우트 감지",
      items: [
        "history.pushState 래핑",
        "history.replaceState 래핑",
        "window.popstate 이벤트",
        "300ms 디바운스 처리",
        "중복 패치 방지 __dpPatched",
        "→ reinitialize() 호출",
      ],
    },
    {
      x: 235, y: 40, w: 185, h: 200, color: C.core,
      title: "② MutationObserver",
      items: [
        "childList: true",
        "subtree: true (전체 감시)",
        "RAF throttle 100ms",
        "Pick Mode 핸들러 재적용",
        "Wait-for 셀렉터 체크",
        "beforeunload 시 disconnect",
      ],
    },
    {
      x: 440, y: 40, w: 185, h: 200, color: C.api,
      title: "③ Wait-for 모드",
      items: [
        "CSS 셀렉터 등록",
        "이미 존재 시 즉시 캡처",
        "타임아웃: 5/10/30초",
        "상단 진행 바 표시",
        "repeat 모드 지원",
        "타임아웃 시 오류 토스트",
      ],
    },
    {
      x: 645, y: 40, w: 185, h: 200, color: C.intercept,
      title: "④ Shadow DOM",
      items: [
        "composedPath()[0] 타겟 추출",
        "Open Shadow Root만 지원",
        "Shadow Root 스타일 주입",
        "중첩 Shadow DOM 재귀 탐색",
        "__dpStyled 중복 주입 방지",
        "Closed Shadow Root: 스킵",
      ],
    },
  ];

  return (
    <svg width="860" height="560" viewBox="0 0 860 560">
      <GroupBox x={20} y={20} w={820} h={240} label="dynamic.js 동적 수집 엔진" color={C.dynamic} />

      {engines.map(({ x, y, w, h, color, title, items }) => (
        <g key={title}>
          <rect x={x} y={y} width={w} height={h} rx={10}
            fill={`${color}12`} stroke={`${color}40`} strokeWidth={1.5} />
          <rect x={x+1} y={y+1} width={w-2} height={4} rx={4} fill={color} opacity={0.7} />
          <text x={x + w/2} y={y + 24} textAnchor="middle"
            fill={color} fontSize={11} fontWeight={700} fontFamily="monospace">
            {title}
          </text>
          {items.map((item, i) => (
            <g key={i} transform={`translate(${x+10}, ${y + 42 + i * 24})`}>
              <rect width={5} height={5} y={-4} rx={2} fill={color} opacity={0.6} />
              <text x={12} y={0} fill={C.text} fontSize={9.5} fontFamily="sans-serif">
                {item}
              </text>
            </g>
          ))}
        </g>
      ))}

      {/* 동적 사이트 흐름 다이어그램 */}
      <GroupBox x={20} y={290} w={820} h={230} label="처리 흐름 (동적 사이트 시나리오)" color={C.api} />

      {/* 시나리오 플로우 */}
      {/* SPA 플로우 */}
      <g transform="translate(40, 318)">
        <text fill={C.dynamic} fontSize={10} fontWeight={700} fontFamily="monospace">SPA 전환</text>
        {["pushState()", "onRouteChange()", "300ms debounce", "reinitialize()", "툴바 재생성"].map((s, i) => (
          <g key={i} transform={`translate(${i * 140}, 22)`}>
            <rect width={120} height={30} rx={8}
              fill={`${C.dynamic}15`} stroke={`${C.dynamic}40`} strokeWidth={1} />
            <text x={60} y={19} textAnchor="middle" fill={C.text} fontSize={9.5} fontFamily="monospace">{s}</text>
            {i < 4 && <Arrow x1={120} y1={15} x2={140} y2={15} color={C.dynamic} />}
          </g>
        ))}
      </g>

      {/* Wait-for 플로우 */}
      <g transform="translate(40, 388)">
        <text fill={C.api} fontSize={10} fontWeight={700} fontFamily="monospace">Wait-for 모드</text>
        {["셀렉터 등록", "MO 감시 시작", "요소 DOM 추가", "셀렉터 매칭", "자동 캡처·저장"].map((s, i) => (
          <g key={i} transform={`translate(${i * 140}, 22)`}>
            <rect width={120} height={30} rx={8}
              fill={`${C.api}15`} stroke={`${C.api}40`} strokeWidth={1} />
            <text x={60} y={19} textAnchor="middle" fill={C.text} fontSize={9.5} fontFamily="monospace">{s}</text>
            {i < 4 && <Arrow x1={120} y1={15} x2={140} y2={15} color={C.api} />}
          </g>
        ))}
      </g>

      {/* XHR 플로우 */}
      <g transform="translate(40, 458)">
        <text fill={C.intercept} fontSize={10} fontWeight={700} fontFamily="monospace">XHR 인터셉트</text>
        {["패턴 활성화", "XHR.prototype 래핑", "URL 패턴 매칭", "보안 URL 차단", "JSON 저장(xhr)"].map((s, i) => (
          <g key={i} transform={`translate(${i * 140}, 22)`}>
            <rect width={120} height={30} rx={8}
              fill={`${C.intercept}15`} stroke={`${C.intercept}40`} strokeWidth={1} />
            <text x={60} y={19} textAnchor="middle" fill={C.text} fontSize={9.5} fontFamily="monospace">{s}</text>
            {i < 4 && <Arrow x1={120} y1={15} x2={140} y2={15} color={C.intercept} />}
          </g>
        ))}
      </g>
    </svg>
  );
}

// ══════════════════════════════════════════════════════════
// VIEW 4: DB 스키마
// ══════════════════════════════════════════════════════════
const SCHEMA_COLS = [
  { name: "id",          type: "VARCHAR(36)",  pk: true,  idx: false, v2: false, desc: "UUID 기본키" },
  { name: "type",        type: "VARCHAR(20)",  pk: false, idx: false, v2: false, desc: "text | element | xhr | wait" },
  { name: "text",        type: "TEXT",         pk: false, idx: false, v2: false, desc: "수집 텍스트 / JSON 직렬화" },
  { name: "tag",         type: "VARCHAR(50)",  pk: false, idx: false, v2: false, desc: "HTML 태그명" },
  { name: "category",    type: "VARCHAR(20)",  pk: false, idx: true,  v2: false, desc: "일반/가격/제품/뉴스/기타" },
  { name: "memo",        type: "TEXT",         pk: false, idx: false, v2: false, desc: "사용자 메모" },
  { name: "url",         type: "TEXT",         pk: false, idx: false, v2: false, desc: "전체 URL (SPA 경로 포함)" },
  { name: "domain",      type: "VARCHAR(255)", pk: false, idx: true,  v2: true,  desc: "추출된 도메인 ★ 신규" },
  { name: "path",        type: "VARCHAR(500)", pk: false, idx: false, v2: true,  desc: "URL 경로 ★ 신규" },
  { name: "title",       type: "VARCHAR(500)", pk: false, idx: false, v2: false, desc: "페이지 제목" },
  { name: "href",        type: "TEXT",         pk: false, idx: false, v2: false, desc: "요소 링크 URL" },
  { name: "src",         type: "TEXT",         pk: false, idx: false, v2: false, desc: "미디어 URL" },
  { name: "selector",    type: "VARCHAR(500)", pk: false, idx: false, v2: true,  desc: "CSS 셀렉터 ★ 신규" },
  { name: "xhr_url",     type: "TEXT",         pk: false, idx: false, v2: true,  desc: "원본 XHR URL ★ 신규" },
  { name: "collected_at",type: "DATETIME",     pk: false, idx: true,  v2: false, desc: "수집 일시 (UTC)" },
];

const APIS = [
  { method: "POST", path: "/api/collect",            color: C.core,    desc: "데이터 저장 · domain 자동 추출" },
  { method: "GET",  path: "/api/stats",              color: C.api,     desc: "전체/오늘 건수 · 최근 5건" },
  { method: "GET",  path: "/api/items",              color: C.api,     desc: "목록 조회 · 카테고리·페이지네이션" },
  { method: "DEL",  path: "/api/items/{id}",         color: C.intercept, desc: "항목 삭제" },
  { method: "GET",  path: "/api/sites",              color: C.site,    desc: "도메인별 집계 ★ v2.0" },
  { method: "GET",  path: "/api/sites/{d}/items",    color: C.site,    desc: "사이트별 항목 · 검색 ★ v2.0" },
  { method: "GET",  path: "/api/sites/{d}/export",   color: C.site,    desc: "사이트별 CSV ★ v2.0" },
  { method: "GET",  path: "/api/export/csv",         color: C.db,      desc: "전체 CSV 내보내기" },
];

function SchemaView() {
  return (
    <svg width="860" height="570" viewBox="0 0 860 570">
      {/* DB 테이블 */}
      <GroupBox x={20} y={20} w={430} h={510} label="collected_items (SQLite)" color={C.db} />

      {/* 테이블 헤더 */}
      <rect x={30} y={40} width={410} height={22} rx={6} fill={`${C.db}30`} />
      {["컬럼명", "타입", "IDX", "v2"].map((h, i) => (
        <text key={i} x={[50, 190, 360, 400][i]} y={55}
          fill={C.db} fontSize={9.5} fontWeight={700} fontFamily="monospace">{h}</text>
      ))}

      {SCHEMA_COLS.map((col, i) => (
        <g key={i} transform={`translate(0, ${66 + i * 28})`}>
          <rect x={30} y={0} width={410} height={26} rx={4}
            fill={col.v2 ? `${C.dynamic}15` : col.pk ? `${C.db}20` : `${C.panel}`}
            stroke={col.v2 ? `${C.dynamic}40` : "transparent"} strokeWidth={1} />
          {col.pk && (
            <rect x={32} y={2} width={3} height={22} rx={2} fill={C.db} opacity={0.8} />
          )}
          <text x={50} y={18} fill={col.pk ? C.db : col.v2 ? C.dynamic : C.text}
            fontSize={10} fontWeight={col.pk ? 700 : 400} fontFamily="monospace">
            {col.name}
          </text>
          <text x={190} y={18} fill={C.muted} fontSize={9} fontFamily="monospace">
            {col.type}
          </text>
          {col.idx && (
            <rect x={358} y={5} width={20} height={16} rx={8} fill={`${C.api}30`} />
          )}
          {col.idx && (
            <text x={368} y={17} textAnchor="middle" fill={C.api} fontSize={8} fontWeight={700}>IDX</text>
          )}
          {col.v2 && (
            <rect x={392} y={5} width={24} height={16} rx={8} fill={`${C.dynamic}30`} />
          )}
          {col.v2 && (
            <text x={404} y={17} textAnchor="middle" fill={C.dynamic} fontSize={8} fontWeight={700}>NEW</text>
          )}
        </g>
      ))}

      {/* API 엔드포인트 */}
      <GroupBox x={468} y={20} w={372} h={510} label="FastAPI Endpoints" color={C.api} />
      <rect x={478} y={40} width={352} height={22} rx={6} fill={`${C.api}25`} />
      <text x={490} y={55} fill={C.api} fontSize={9.5} fontWeight={700} fontFamily="monospace">METHOD  PATH</text>
      <text x={730} y={55} fill={C.api} fontSize={9.5} fontWeight={700} fontFamily="monospace">설명</text>

      {APIS.map((api, i) => {
        const mColors = { POST: "#10b981", GET: "#3b82f6", DEL: "#ef4444" };
        return (
          <g key={i} transform={`translate(0, ${66 + i * 55})`}>
            <rect x={478} y={0} width={352} height={48} rx={8}
              fill={`${api.color}10`} stroke={`${api.color}30`} strokeWidth={1} />
            <rect x={480} y={4} width={34} height={18} rx={9}
              fill={`${mColors[api.method]}30`} />
            <text x={497} y={17} textAnchor="middle"
              fill={mColors[api.method]} fontSize={8.5} fontWeight={700} fontFamily="monospace">
              {api.method}
            </text>
            <text x={522} y={17} fill={C.text} fontSize={9.5} fontFamily="monospace">
              {api.path}
            </text>
            <text x={490} y={36} fill={C.muted} fontSize={9} fontFamily="sans-serif">
              {api.desc}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ══════════════════════════════════════════════════════════
// 메인 컴포넌트
// ══════════════════════════════════════════════════════════
export default function ArchDiagram() {
  const [tab, setTab]         = useState(0);
  const [selected, setSelected] = useState(null);

  const detail = selected ? DETAILS[selected] : null;

  const handleSelect = (key) => {
    setSelected(prev => prev === key ? null : key);
  };

  return (
    <div style={{
      minHeight: "100vh", background: C.bg, color: C.text,
      fontFamily: "'DM Mono', 'Fira Code', monospace, sans-serif",
      display: "flex", flexDirection: "column",
    }}>
      {/* ── 헤더 ── */}
      <div style={{
        padding: "16px 28px", borderBottom: `1px solid ${C.border}`,
        display: "flex", alignItems: "center", gap: 16,
        background: C.panel,
      }}>
        <div style={{
          width: 36, height: 36, borderRadius: 10,
          background: `linear-gradient(135deg, ${C.ext}, ${C.bg_svc})`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 18, flexShrink: 0,
        }}>🎯</div>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-0.3px" }}>
            DataPicker v2.0 — 시스템 아키텍처
          </div>
          <div style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>
            Chrome Extension · FastAPI · SQLite · Site Space · 동적 사이트 엔진
          </div>
        </div>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          {["v1.0 정적", "v2.0 동적", "Site Space"].map((badge, i) => (
            <span key={i} style={{
              padding: "3px 10px", borderRadius: 12, fontSize: 9.5, fontWeight: 600,
              background: [`${C.core}25`,`${C.dynamic}25`,`${C.site}25`][i],
              color: [C.core, C.dynamic, C.site][i],
              border: `1px solid ${[`${C.core}40`,`${C.dynamic}40`,`${C.site}40`][i]}`,
            }}>{badge}</span>
          ))}
        </div>
      </div>

      {/* ── 탭 ── */}
      <div style={{
        display: "flex", gap: 4, padding: "10px 24px",
        borderBottom: `1px solid ${C.border}`, background: C.panel,
      }}>
        {TABS.map((t, i) => (
          <button key={i} onClick={() => { setTab(i); setSelected(null); }}
            style={{
              padding: "6px 16px", borderRadius: 8, border: "none",
              cursor: "pointer", fontSize: 11, fontWeight: 600, fontFamily: "inherit",
              background: tab === i ? `${C.ext}30` : "transparent",
              color: tab === i ? C.ext : C.muted,
              transition: "all 0.15s",
              outline: tab === i ? `1px solid ${C.ext}50` : "none",
            }}>
            {["🏗", "🔄", "⚡", "🗄"][i]} {t}
          </button>
        ))}
        {tab === 0 && (
          <span style={{ marginLeft: "auto", fontSize: 9.5, color: C.muted, alignSelf: "center" }}>
            컴포넌트 클릭 → 상세 정보
          </span>
        )}
      </div>

      {/* ── 본문 ── */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

        {/* 다이어그램 영역 */}
        <div style={{ flex: 1, overflow: "auto", padding: "20px 24px" }}>
          {tab === 0 && <ArchView selected={selected} onSelect={handleSelect} />}
          {tab === 1 && <FlowView />}
          {tab === 2 && <DynamicView />}
          {tab === 3 && <SchemaView />}
        </div>

        {/* 상세 패널 (탭 0에서만) */}
        {tab === 0 && detail && (
          <div style={{
            width: 280, flexShrink: 0,
            background: C.panel,
            borderLeft: `1px solid ${detail.color}30`,
            padding: "20px 18px",
            overflowY: "auto",
            animation: "fadeIn 0.2s ease",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <div style={{
                width: 10, height: 10, borderRadius: "50%",
                background: detail.color, flexShrink: 0,
              }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: detail.color }}>
                {detail.title}
              </span>
              <button onClick={() => setSelected(null)}
                style={{
                  marginLeft: "auto", background: "none", border: "none",
                  color: C.muted, cursor: "pointer", fontSize: 16, lineHeight: 1,
                }}>✕</button>
            </div>

            <p style={{ fontSize: 11, color: C.muted, lineHeight: 1.65,
              marginBottom: 16, borderLeft: `2px solid ${detail.color}40`,
              paddingLeft: 10 }}>
              {detail.desc}
            </p>

            <div style={{ fontSize: 10, color: C.muted, textTransform: "uppercase",
              letterSpacing: 1, marginBottom: 8 }}>주요 기능</div>

            {detail.items.map((item, i) => (
              <div key={i} style={{
                display: "flex", gap: 8, alignItems: "flex-start",
                padding: "7px 0",
                borderBottom: `1px solid rgba(255,255,255,0.04)`,
              }}>
                <div style={{
                  width: 16, height: 16, borderRadius: 4, flexShrink: 0,
                  background: `${detail.color}25`, display: "flex",
                  alignItems: "center", justifyContent: "center",
                  fontSize: 8, color: detail.color, fontWeight: 700,
                }}>
                  {i + 1}
                </div>
                <span style={{ fontSize: 10.5, color: C.text, lineHeight: 1.5 }}>
                  {item}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* 탭 0 & 패널 없을 때 안내 */}
        {tab === 0 && !detail && (
          <div style={{
            width: 220, flexShrink: 0, display: "flex", flexDirection: "column",
            alignItems: "center", justifyContent: "center", gap: 12,
            color: C.muted, fontSize: 11, textAlign: "center",
            borderLeft: `1px solid ${C.border}`, padding: 20,
          }}>
            <div style={{ fontSize: 32, opacity: 0.3 }}>👆</div>
            <div>컴포넌트를<br/>클릭하면<br/>상세 정보가<br/>표시됩니다</div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes fadeIn { from { opacity:0; transform:translateX(12px); } to { opacity:1; transform:translateX(0); } }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #1e293b; border-radius: 3px; }
      `}</style>
    </div>
  );
}
