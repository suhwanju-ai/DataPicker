/**
 * popup.js — DataPicker 팝업 로직
 */

const API_BASE = 'http://localhost:8002';

// ============================================================
// 안전한 탭 메시지 전송 (content script가 없는 탭에서 에러 방지)
// ============================================================
async function safeSendToTab(msg, callback) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || tab.url?.startsWith('chrome://') || tab.url?.startsWith('edge://') ||
        tab.url?.startsWith('chrome-extension://') || tab.url?.startsWith('about:')) {
      if (callback) callback(null);
      return;
    }
    chrome.tabs.sendMessage(tab.id, msg, function(response) {
      if (chrome.runtime.lastError) {
        // content script가 아직 주입되지 않은 탭 — 무시
        if (callback) callback(null);
        return;
      }
      if (callback) callback(response);
    });
  } catch (e) {
    if (callback) callback(null);
  }
}

// ============================================================
// 1. 통계 로드
// ============================================================
async function loadStats() {
  chrome.runtime.sendMessage({ type: 'GET_STATS' }, (stats) => {
    if (chrome.runtime.lastError || !stats) {
      document.getElementById('stat-total').textContent = '0';
      document.getElementById('stat-today').textContent = '0';
      renderRecentItems([]);
      return;
    }
    document.getElementById('stat-total').textContent = stats.total || 0;
    document.getElementById('stat-today').textContent = stats.today || 0;
    renderRecentItems(stats.recent || []);
  });

  // 오프라인 큐 배지
  chrome.storage.local.get('offlineQueue', (result) => {
    const queue = result.offlineQueue || [];
    const badge = document.getElementById('queue-badge');
    if (queue.length > 0) {
      badge.textContent = '\uD050 ' + queue.length;
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  });
}

// ============================================================
// 2. 최근 항목 렌더링
// ============================================================
const CATEGORY_COLORS = {
  '일반': '#6366f1', '가격': '#10b981', '제품': '#f59e0b',
  '뉴스': '#3b82f6', '기타': '#8b5cf6',
};

function renderRecentItems(items) {
  const container = document.getElementById('recent-list');
  if (!items || items.length === 0) {
    container.innerHTML = '<div style="color:#475569;font-size:11px;text-align:center;padding:16px;">저장된 데이터가 없습니다</div>';
    return;
  }
  container.innerHTML = items.map(item => {
    const cc = CATEGORY_COLORS[item.category] || '#6366f1';
    return '<div class="recent-item">' +
      '<div class="text">' +
        '<span class="category-badge" style="background:' + cc + '22;color:' + cc + '">' + (item.category || '일반') + '</span>' +
        escapeHtml((item.text || '(빈 텍스트)').substring(0, 80)) +
      '</div>' +
      '<div class="meta">' + escapeHtml(item.title || item.url || '') + '</div>' +
    '</div>';
  }).join('');
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ============================================================
// 3. 요소 선택 모드
// ============================================================
document.getElementById('btn-pick').addEventListener('click', async () => {
  safeSendToTab({ type: 'TOGGLE_PICK_MODE' }, () => {
    window.close();
  });
});

// ============================================================
// 4. 데이터 보기 (대시보드)
// ============================================================
document.getElementById('btn-dashboard').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/index.html') });
});

// ============================================================
// 5. CSV 내보내기
// ============================================================
document.getElementById('btn-csv').addEventListener('click', () => {
  chrome.tabs.create({ url: API_BASE + '/api/export/csv' });
});

// ============================================================
// 6. Wait-for 모드 — 셀렉터 목록 스캔 & 선택
// ============================================================
let allSelectors = [];
let selectedSelector = null;

// 페이지 셀렉터 스캔
async function scanSelectors() {
  const listEl = document.getElementById('selector-list');
  listEl.innerHTML = '<div style="color:#475569;font-size:11px;text-align:center;padding:20px;">페이지 스캔 중...</div>';

  safeSendToTab({ type: 'SCAN_PAGE_SELECTORS' }, (response) => {
    if (!response || !response.selectors) {
      listEl.innerHTML = '<div style="color:#ef4444;font-size:11px;text-align:center;padding:20px;">스캔 실패 — 일반 웹 페이지에서 시도하세요</div>';
      return;
    }
    allSelectors = response.selectors;
    renderSelectorList(allSelectors);
  });
}

// 셀렉터 목록 렌더링
function renderSelectorList(selectors) {
  const listEl = document.getElementById('selector-list');

  if (selectors.length === 0) {
    listEl.innerHTML = '<div style="color:#475569;font-size:11px;text-align:center;padding:20px;">검색 결과 없음</div>';
    return;
  }

  listEl.innerHTML = selectors.map(function(s, i) {
    return '<div class="sel-item' + (selectedSelector === s.selector ? ' active' : '') + '" data-idx="' + i + '">' +
      '<div class="sel-label">' + escapeHtml(s.label) + '</div>' +
      '<div class="sel-preview">' + escapeHtml(s.text) + '</div>' +
      '<div class="sel-meta">' +
        '<span class="sel-tag">&lt;' + s.tag + '&gt;</span>' +
        '<span class="sel-count">' + s.count + '개 매칭</span>' +
      '</div>' +
    '</div>';
  }).join('');

  // 클릭 이벤트
  listEl.querySelectorAll('.sel-item').forEach(function(el) {
    el.addEventListener('click', function() {
      const idx = parseInt(el.dataset.idx);
      const s = selectors[idx];
      selectSelector(s.selector, s.label);
      listEl.querySelectorAll('.sel-item').forEach(function(e) { e.classList.remove('active'); });
      el.classList.add('active');
    });
  });
}

// 셀렉터 선택
function selectSelector(selector, label) {
  selectedSelector = selector;
  document.getElementById('wait-selector').value = selector;
  document.getElementById('selected-selector').style.display = 'block';
  document.getElementById('selected-selector-text').textContent = label || selector;
  document.getElementById('btn-wait-start').disabled = false;
}

// 선택 해제
document.getElementById('btn-clear-selector').addEventListener('click', function() {
  selectedSelector = null;
  document.getElementById('wait-selector').value = '';
  document.getElementById('selected-selector').style.display = 'none';
  document.getElementById('btn-wait-start').disabled = true;
  document.getElementById('selector-list').querySelectorAll('.sel-item').forEach(function(e) { e.classList.remove('active'); });
});

// 검색 필터
document.getElementById('selector-search').addEventListener('input', function(e) {
  const query = e.target.value.trim().toLowerCase();
  if (!query) {
    renderSelectorList(allSelectors);
    return;
  }
  var filtered = allSelectors.filter(function(s) {
    return s.label.toLowerCase().includes(query) ||
      s.text.toLowerCase().includes(query) ||
      s.tag.toLowerCase().includes(query);
  });
  renderSelectorList(filtered);
});

// 새로고침 버튼
document.getElementById('btn-scan-refresh').addEventListener('click', function() {
  selectedSelector = null;
  document.getElementById('wait-selector').value = '';
  document.getElementById('selected-selector').style.display = 'none';
  document.getElementById('btn-wait-start').disabled = true;
  document.getElementById('selector-search').value = '';
  scanSelectors();
});

// 대기 시작
document.getElementById('btn-wait-start').addEventListener('click', async function() {
  const selector = document.getElementById('wait-selector').value.trim();
  if (!selector) return;

  safeSendToTab({
    type: 'REGISTER_WAIT_FOR',
    selector: selector,
    timeoutMs: parseInt(document.getElementById('wait-timeout').value) * 1000,
    category: document.getElementById('wait-category').value,
    repeat: document.getElementById('wait-repeat').checked,
  }, function() {
    window.close();
  });
});

// 팝업 열릴 때 자동 스캔
scanSelectors();

// ============================================================
// 7. XHR 인터셉트 토글
// ============================================================
const interceptToggle = document.getElementById('toggle-intercept');
const patternInput = document.getElementById('intercept-pattern');

// 저장된 설정 로드
chrome.storage.local.get(['interceptEnabled', 'interceptPatterns'], function(r) {
  interceptToggle.checked = r.interceptEnabled || false;
  patternInput.value = (r.interceptPatterns || []).join(', ');
  patternInput.style.display = interceptToggle.checked ? 'block' : 'none';
});

interceptToggle.addEventListener('change', function() {
  const enabled = interceptToggle.checked;
  const patterns = patternInput.value.split(',').map(function(p) { return p.trim(); }).filter(Boolean);

  patternInput.style.display = enabled ? 'block' : 'none';
  chrome.storage.local.set({ interceptEnabled: enabled, interceptPatterns: patterns });

  safeSendToTab({ type: 'SET_INTERCEPT', enabled: enabled, patterns: patterns });
});

patternInput.addEventListener('change', function() {
  const patterns = patternInput.value.split(',').map(function(p) { return p.trim(); }).filter(Boolean);
  chrome.storage.local.set({ interceptPatterns: patterns });

  if (interceptToggle.checked) {
    safeSendToTab({ type: 'SET_INTERCEPT', enabled: true, patterns: patterns });
  }
});

// ============================================================
// 초기화
// ============================================================
loadStats();
