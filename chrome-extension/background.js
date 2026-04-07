/**
 * background.js — DataPicker Service Worker (Manifest V3)
 * API 통신, 오프라인 큐, 컨텍스트 메뉴, 알람
 */

const API_BASE = 'http://localhost:8002';

// ============================================================
// 1. 오프라인 큐 관리
// ============================================================
async function getQueue() {
  const result = await chrome.storage.local.get('offlineQueue');
  return result.offlineQueue || [];
}

async function addToQueue(data) {
  const queue = await getQueue();
  queue.push(data);
  await chrome.storage.local.set({ offlineQueue: queue });
  console.debug('[DP BG] 오프라인 큐에 추가. 큐 크기:', queue.length);
}

async function clearQueue() {
  await chrome.storage.local.set({ offlineQueue: [] });
}

async function flushQueue() {
  const queue = await getQueue();
  if (queue.length === 0) return;

  console.debug('[DP BG] 오프라인 큐 동기화 시작:', queue.length, '건');
  const remaining = [];

  for (const data of queue) {
    try {
      const response = await fetch(`${API_BASE}/api/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        remaining.push(data);
      }
    } catch (e) {
      remaining.push(data);
      break; // 서버 다운이면 나머지도 실패할 것
    }
  }

  await chrome.storage.local.set({ offlineQueue: remaining });
  if (remaining.length === 0) {
    console.debug('[DP BG] 오프라인 큐 동기화 완료');
  } else {
    console.debug('[DP BG] 오프라인 큐 남은 항목:', remaining.length);
  }
}

// ============================================================
// 2. API 호출
// ============================================================
async function saveToServer(data) {
  if (!data) {
    console.warn('[DP BG] saveToServer: data가 null/undefined');
    return { success: false, error: 'no data' };
  }
  console.debug('[DP BG] 저장 시도:', data.type, data.text?.substring(0, 50));
  try {
    const response = await fetch(`${API_BASE}/api/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`HTTP ${response.status}: ${errText}`);
    }
    const result = await response.json();
    console.debug('[DP BG] 저장 성공:', result.id);
    return { success: true, id: result.id };
  } catch (e) {
    console.warn('[DP BG] 서버 저장 실패, 오프라인 큐에 추가:', e.message);
    await addToQueue(data);
    return { success: false, queued: true };
  }
}

async function getStats() {
  try {
    const response = await fetch(`${API_BASE}/api/stats`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (e) {
    console.warn('[DP BG] 통계 조회 실패:', e.message);
    return { total: 0, today: 0, recent: [] };
  }
}

// ============================================================
// 3. 메시지 핸들러
// ============================================================
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'SAVE_DATA') {
    saveToServer(msg.data).then(result => {
      try { sendResponse(result); } catch (e) {}
    }).catch(e => {
      console.error('[DP BG] SAVE_DATA 처리 오류:', e);
      try { sendResponse({ success: false, error: e.message }); } catch (e2) {}
    });
    return true; // async response
  }

  if (msg.type === 'GET_STATS') {
    getStats().then(stats => {
      sendResponse(stats);
    });
    return true;
  }

  if (msg.type === 'INTERCEPT_LARGE_RESPONSE') {
    // 해당 탭에 확인 요청 릴레이
    if (sender.tab?.id) {
      chrome.tabs.sendMessage(sender.tab.id, {
        type: 'CONFIRM_LARGE_SAVE',
        url: msg.url,
        sizeKb: Math.round(msg.size / 1024),
      });
    }
    sendResponse({ relayed: true });
  }

  if (msg.type === 'SET_INTERCEPT') {
    // 현재 활성 탭에 메시지 전달
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (tab?.id) {
        chrome.tabs.sendMessage(tab.id, {
          type: 'SET_INTERCEPT',
          enabled: msg.enabled,
          patterns: msg.patterns,
        });
      }
    });
    sendResponse({ relayed: true });
  }

  if (msg.type === 'FORCE_SAVE_LARGE') {
    // 대용량 저장 강제 처리 — 실제로는 원본을 다시 가져와야 하므로 로그만
    console.debug('[DP BG] 대용량 저장 승인:', msg.url);
    sendResponse({ ok: true });
  }

  if (msg.type === 'FLUSH_QUEUE') {
    flushQueue().then(() => sendResponse({ ok: true }));
    return true;
  }

  // Dashboard API 프록시 — extension 페이지에서 localhost fetch 불가하므로 background가 대신 호출
  if (msg.type === 'API_PROXY') {
    (async () => {
      try {
        const opts = { method: msg.method || 'GET', headers: { 'Content-Type': 'application/json' } };
        if (msg.body) opts.body = JSON.stringify(msg.body);
        const res = await fetch(API_BASE + msg.path, opts);
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await res.json();
          sendResponse({ ok: res.ok, status: res.status, data: data });
        } else {
          const text = await res.text();
          sendResponse({ ok: res.ok, status: res.status, data: text });
        }
      } catch (e) {
        sendResponse({ ok: false, status: 0, error: e.message });
      }
    })();
    return true;
  }
});

// ============================================================
// 4. 컨텍스트 메뉴
// ============================================================
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'datapicker-save',
    title: 'DataPicker로 저장',
    contexts: ['selection'],
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'datapicker-save' && info.selectionText) {
    saveToServer({
      type: 'text',
      text: info.selectionText,
      category: '일반',
      url: tab?.url || '',
      title: tab?.title || '',
      timestamp: new Date().toISOString(),
    }).then(result => {
      // 성공/실패 알림을 Content Script에 전달
      if (tab?.id) {
        chrome.tabs.sendMessage(tab.id, {
          type: result.success ? 'SAVE_SUCCESS' : 'SAVE_QUEUED',
        });
      }
    });
  }
});

// ============================================================
// 5. 알람 — 오프라인 큐 자동 동기화 (2분마다)
// ============================================================
chrome.alarms.create('dp-queue-sync', { periodInMinutes: 2 });

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'dp-queue-sync') {
    flushQueue();
  }
});

// ============================================================
// 6. webNavigation — SPA 라우트 전환 보조 감지
// ============================================================
chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
  if (details.frameId === 0) {
    // 메인 프레임의 History State 변경만 처리
    console.debug('[DP BG] SPA 라우트 감지 (webNavigation):', details.url);
  }
});

// ============================================================
// 초기 큐 동기화
// ============================================================
flushQueue();

console.log('[DP] background.js (Service Worker) loaded');
