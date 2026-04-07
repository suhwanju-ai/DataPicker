/**
 * core.js — DataPicker 메인 Content Script
 * Chrome DevTools 스타일 인스펙터 + 수집 패널 + 일괄 저장
 * document_end에서 실행 (dynamic.js 이후)
 */

(() => {
  // ============================================================
  // 상태
  // ============================================================
  const state = { currentSelection: null, currentUrl: location.href, category: '일반' };
  let _isPickMode = false;
  let _lastTarget = null;
  let _collectedItems = [];
  let _pickedElements = [];
  let _contextValid = true;
  const CATEGORIES = ['일반', '가격', '제품', '뉴스', '기타'];
  const DP_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";

  // ============================================================
  // Extension context 체크 + 메시지 전송
  // ============================================================
  function isContextValid() {
    try { return !!(chrome && chrome.runtime && chrome.runtime.id); } catch(e) { return false; }
  }
  function sendMessageAsync(msg) {
    return new Promise(function(resolve) {
      if (!isContextValid()) { resolve({ success:false, error:'context_invalidated' }); return; }
      try {
        chrome.runtime.sendMessage(msg, function(response) {
          if (chrome.runtime.lastError) { resolve({ success:false, error:chrome.runtime.lastError.message }); return; }
          resolve(response || { success:true });
        });
      } catch(e) { resolve({ success:false, error:e.message }); }
    });
  }

  // ============================================================
  // 토스트
  // ============================================================
  function createToast() {
    if (document.getElementById('datapicker-toast')) return;
    var t = document.createElement('div');
    t.id = 'datapicker-toast';
    t.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:2147483647;padding:12px 20px;border-radius:8px;font-size:13px;font-family:'+DP_FONT+';color:#fff;display:none;max-width:320px;box-shadow:0 8px 24px rgba(0,0,0,0.3);transition:opacity 0.3s;pointer-events:none;';
    document.body.appendChild(t);
  }
  function showToast(message, type) {
    var t = document.getElementById('datapicker-toast');
    if (!t) { createToast(); t = document.getElementById('datapicker-toast'); }
    if (!t) return;
    var colors = { success:'#10b981', error:'#ef4444', info:'#6366f1', warning:'#f59e0b' };
    t.style.background = colors[type] || colors.info;
    t.textContent = message;
    t.style.display = 'block'; t.style.opacity = '1';
    clearTimeout(t._timer);
    t._timer = setTimeout(function() { t.style.opacity = '0'; setTimeout(function() { t.style.display = 'none'; }, 300); }, 3000);
  }

  // ============================================================
  // 저장
  // ============================================================
  function saveData(data) {
    return sendMessageAsync({
      type: 'SAVE_DATA',
      data: {
        type: data.type || 'element', text: data.text || '', tag: data.tag || '',
        category: data.category || '일반', memo: data.memo || '',
        url: data.url || location.href, title: data.title || document.title,
        href: data.href || null, src: data.src || null,
        selector: data.selector || null, xhr_url: data.xhr_url || null,
        timestamp: data.timestamp || new Date().toISOString(),
      },
    });
  }

  // ============================================================
  // 하이라이트 오버레이 (DevTools 방식 — DOM class 수정 없이 오버레이로 표시)
  // ============================================================
  var _overlay = null;
  var _overlayLabel = null;

  function createOverlay() {
    if (_overlay) return;
    _overlay = document.createElement('div');
    _overlay.id = 'dp-inspect-overlay';
    _overlay.style.cssText = 'position:fixed;z-index:2147483644;pointer-events:none;border:2px solid #f59e0b;background:rgba(245,158,11,0.08);transition:all 0.05s ease-out;display:none;';
    _overlayLabel = document.createElement('div');
    _overlayLabel.id = 'dp-inspect-label';
    _overlayLabel.style.cssText = 'position:fixed;z-index:2147483645;pointer-events:none;background:#1e293b;color:#f59e0b;font-size:11px;font-family:'+DP_FONT+';padding:2px 8px;border-radius:4px;white-space:nowrap;display:none;box-shadow:0 2px 8px rgba(0,0,0,0.3);';
    document.documentElement.appendChild(_overlay);
    document.documentElement.appendChild(_overlayLabel);
  }

  function showOverlay(el) {
    if (!_overlay) createOverlay();
    var rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) { hideOverlay(); return; }
    _overlay.style.left = rect.left + 'px';
    _overlay.style.top = rect.top + 'px';
    _overlay.style.width = rect.width + 'px';
    _overlay.style.height = rect.height + 'px';
    _overlay.style.display = 'block';
    // 라벨: tag.class 크기
    var tag = el.tagName.toLowerCase();
    var cls = el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0,2).join('.') : '';
    if (cls === '.') cls = '';
    var size = Math.round(rect.width) + ' × ' + Math.round(rect.height);
    _overlayLabel.textContent = tag + cls + '  ' + size;
    _overlayLabel.style.display = 'block';
    // 라벨 위치: 요소 위쪽, 공간 없으면 아래쪽
    var labelTop = rect.top - 22;
    if (labelTop < 2) labelTop = rect.bottom + 4;
    _overlayLabel.style.left = Math.max(2, rect.left) + 'px';
    _overlayLabel.style.top = labelTop + 'px';
  }

  function hideOverlay() {
    if (_overlay) _overlay.style.display = 'none';
    if (_overlayLabel) _overlayLabel.style.display = 'none';
  }

  function removeOverlay() {
    if (_overlay) { _overlay.remove(); _overlay = null; }
    if (_overlayLabel) { _overlayLabel.remove(); _overlayLabel = null; }
  }

  // ============================================================
  // 선택됨 표시 배지
  // ============================================================
  var _badgeOverlays = []; // {el, badge} 쌍

  function addPickedBadge(el, num) {
    var rect = el.getBoundingClientRect();
    var badge = document.createElement('div');
    badge.className = 'dp-picked-badge';
    badge.textContent = num;
    badge.style.cssText = 'position:fixed;z-index:2147483645;width:20px;height:20px;border-radius:50%;background:#6366f1;color:#fff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;font-family:'+DP_FONT+';pointer-events:none;box-shadow:0 2px 6px rgba(0,0,0,0.3);';
    badge.style.left = (rect.right - 10) + 'px';
    badge.style.top = (rect.top - 10) + 'px';
    document.documentElement.appendChild(badge);
    _badgeOverlays.push({ el: el, badge: badge });
    // 선택됨 아웃라인 (간단하게 outline만)
    el.style.setProperty('outline', '2px dashed #6366f1', 'important');
    el.style.setProperty('outline-offset', '2px', 'important');
  }

  function removePickedBadge(el) {
    _badgeOverlays = _badgeOverlays.filter(function(item) {
      if (item.el === el) {
        item.badge.remove();
        try { el.style.removeProperty('outline'); el.style.removeProperty('outline-offset'); } catch(e) {}
        return false;
      }
      return true;
    });
  }

  function clearAllBadges() {
    _badgeOverlays.forEach(function(item) {
      item.badge.remove();
      try { item.el.style.removeProperty('outline'); item.el.style.removeProperty('outline-offset'); } catch(e) {}
    });
    _badgeOverlays = [];
  }

  function refreshBadgePositions() {
    _badgeOverlays.forEach(function(item, i) {
      var rect = item.el.getBoundingClientRect();
      item.badge.textContent = i + 1;
      item.badge.style.left = (rect.right - 10) + 'px';
      item.badge.style.top = (rect.top - 10) + 'px';
    });
  }

  // ============================================================
  // 플로팅 툴바 (텍스트 선택용)
  // ============================================================
  function createToolbar() {
    if (document.getElementById('datapicker-toolbar')) return;
    var toolbar = document.createElement('div');
    toolbar.id = 'datapicker-toolbar';
    toolbar.innerHTML = '<div style="display:flex;align-items:center;gap:6px;padding:8px 12px;background:#1e293b;border-radius:10px;box-shadow:0 8px 32px rgba(0,0,0,0.4);border:1px solid rgba(99,102,241,0.3);font-family:'+DP_FONT+';">' +
      '<span style="color:#6366f1;font-weight:700;font-size:12px;margin-right:4px;">DP</span>' +
      '<button id="dp-btn-save" style="background:#6366f1;color:#fff;border:none;padding:5px 12px;border-radius:6px;font-size:11px;cursor:pointer;">저장</button>' +
      '<select id="dp-category" style="background:#334155;color:#e2e8f0;border:1px solid #475569;padding:4px 8px;border-radius:6px;font-size:11px;cursor:pointer;">' +
        CATEGORIES.map(function(c) { return '<option value="'+c+'"'+(c===state.category?' selected':'')+'>'+c+'</option>'; }).join('') +
      '</select>' +
      '<button id="dp-btn-memo" style="background:#334155;color:#e2e8f0;border:1px solid #475569;padding:5px 10px;border-radius:6px;font-size:11px;cursor:pointer;">📝</button>' +
      '<button id="dp-btn-close" style="background:none;color:#64748b;border:none;padding:2px 6px;font-size:14px;cursor:pointer;line-height:1;">&times;</button>' +
    '</div>';
    toolbar.style.cssText = 'position:fixed;z-index:2147483646;display:none;transition:opacity 0.15s;pointer-events:auto;';
    document.body.appendChild(toolbar);
    toolbar.querySelector('#dp-btn-save').addEventListener('click', handleTextSave);
    toolbar.querySelector('#dp-btn-memo').addEventListener('click', toggleMemo);
    toolbar.querySelector('#dp-btn-close').addEventListener('click', hideToolbar);
    toolbar.querySelector('#dp-category').addEventListener('change', function(e) { state.category = e.target.value; });
  }
  function showToolbar(x, y) {
    var t = document.getElementById('datapicker-toolbar');
    if (!t) return;
    t.style.display = 'block'; t.style.opacity = '1';
    var maxX = window.innerWidth - 300 - 10;
    var maxY = window.innerHeight - 50 - 10;
    t.style.left = Math.min(Math.max(10, x), maxX) + 'px';
    t.style.top = Math.min(Math.max(10, y - 50), maxY) + 'px';
  }
  function hideToolbar() { var t = document.getElementById('datapicker-toolbar'); if (t) t.style.display = 'none'; hideMemo(); }

  // ============================================================
  // 메모
  // ============================================================
  function createMemoContainer() {
    if (document.getElementById('dp-memo-container')) return;
    var c = document.createElement('div');
    c.id = 'dp-memo-container';
    c.style.cssText = 'position:fixed;z-index:2147483646;display:none;background:#1e293b;border:1px solid rgba(99,102,241,0.3);border-radius:10px;padding:12px;box-shadow:0 8px 32px rgba(0,0,0,0.4);font-family:'+DP_FONT+';';
    c.innerHTML = '<textarea id="dp-memo-text" placeholder="메모를 입력하세요..." style="width:220px;height:60px;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:8px;font-size:12px;resize:none;outline:none;font-family:inherit;"></textarea>' +
      '<div style="display:flex;gap:6px;margin-top:8px;">' +
        '<button id="dp-memo-save" style="flex:1;background:#6366f1;color:#fff;border:none;padding:5px;border-radius:6px;font-size:11px;cursor:pointer;">메모와 함께 저장</button>' +
        '<button id="dp-memo-cancel" style="background:#334155;color:#94a3b8;border:1px solid #475569;padding:5px 10px;border-radius:6px;font-size:11px;cursor:pointer;">취소</button>' +
      '</div>';
    document.body.appendChild(c);
    c.querySelector('#dp-memo-save').addEventListener('click', function() { handleTextSave(null, c.querySelector('#dp-memo-text').value.trim()); hideMemo(); });
    c.querySelector('#dp-memo-cancel').addEventListener('click', hideMemo);
  }
  function toggleMemo() {
    var c = document.getElementById('dp-memo-container'); if (!c) return;
    if (c.style.display === 'none' || !c.style.display) {
      var t = document.getElementById('datapicker-toolbar');
      if (t) { var r = t.getBoundingClientRect(); c.style.left = r.left+'px'; c.style.top = (r.bottom+8)+'px'; }
      c.style.display = 'block'; c.querySelector('#dp-memo-text').value = ''; c.querySelector('#dp-memo-text').focus();
    } else hideMemo();
  }
  function hideMemo() { var c = document.getElementById('dp-memo-container'); if (c) c.style.display = 'none'; }

  // ============================================================
  // 텍스트 저장
  // ============================================================
  function handleTextSave(e, memo) {
    if (state.currentSelection) {
      saveData({ type:'text', text:state.currentSelection, category:state.category, memo:memo||'' });
      showToast('저장 완료 ['+state.category+']', 'success');
      hideToolbar(); state.currentSelection = null;
    }
  }

  // ============================================================
  // 수집 패널
  // ============================================================
  function createCollectorPanel() {
    if (document.getElementById('dp-collector-panel')) return;
    var panel = document.createElement('div');
    panel.id = 'dp-collector-panel';
    panel.innerHTML =
      '<div class="dp-panel-header">' +
        '<div class="dp-panel-title"><span style="color:#6366f1;font-weight:800;margin-right:6px;">DP</span><span>인스펙터</span><span id="dp-panel-count" class="dp-panel-badge">0</span></div>' +
        '<div style="display:flex;align-items:center;gap:4px;">' +
          '<select id="dp-panel-category" class="dp-panel-select">'+CATEGORIES.map(function(c){return '<option value="'+c+'"'+(c===state.category?' selected':'')+'>'+c+'</option>';}).join('')+'</select>' +
          '<button id="dp-panel-minimize" class="dp-panel-icon-btn" title="최소화">─</button>' +
          '<button id="dp-panel-close" class="dp-panel-icon-btn" title="종료">&times;</button>' +
        '</div>' +
      '</div>' +
      '<div id="dp-panel-body">' +
        '<div id="dp-panel-hint" class="dp-panel-hint">페이지에서 요소를 클릭하면<br>이곳에 추가됩니다</div>' +
        '<div id="dp-panel-list" class="dp-panel-list"></div>' +
      '</div>' +
      '<div id="dp-panel-footer" class="dp-panel-footer">' +
        '<button id="dp-panel-clear" class="dp-panel-btn-secondary">전체 삭제</button>' +
        '<button id="dp-panel-save" class="dp-panel-btn-primary" disabled>💾 일괄 저장 (<span id="dp-panel-save-count">0</span>건)</button>' +
      '</div>';
    document.body.appendChild(panel);
    panel.querySelector('#dp-panel-close').addEventListener('click', function() { forceExitPickMode(); });
    panel.querySelector('#dp-panel-minimize').addEventListener('click', togglePanelMinimize);
    panel.querySelector('#dp-panel-clear').addEventListener('click', clearCollectedItems);
    panel.querySelector('#dp-panel-save').addEventListener('click', batchSave);
    panel.querySelector('#dp-panel-category').addEventListener('change', function(e) { state.category = e.target.value; });
    makeDraggable(panel, panel.querySelector('.dp-panel-header'));
  }
  function togglePanelMinimize() {
    var body = document.getElementById('dp-panel-body'), footer = document.getElementById('dp-panel-footer'), btn = document.getElementById('dp-panel-minimize');
    if (!body) return;
    var hidden = body.style.display === 'none';
    body.style.display = hidden ? '' : 'none';
    footer.style.display = hidden ? '' : 'none';
    btn.textContent = hidden ? '─' : '□';
  }
  function showCollectorPanel() { createCollectorPanel(); var p = document.getElementById('dp-collector-panel'); if (p) p.style.display = 'flex'; }
  function hideCollectorPanel() { var p = document.getElementById('dp-collector-panel'); if (p) p.style.display = 'none'; }

  function escapeHtml(str) { var d = document.createElement('div'); d.textContent = str || ''; return d.innerHTML; }

  function updatePanelUI() {
    var count = _collectedItems.length;
    var ce = document.getElementById('dp-panel-count');
    var se = document.getElementById('dp-panel-save-count');
    var sb = document.getElementById('dp-panel-save');
    var hint = document.getElementById('dp-panel-hint');
    var list = document.getElementById('dp-panel-list');
    if (ce) ce.textContent = count;
    if (se) se.textContent = count;
    if (sb) sb.disabled = count === 0;
    if (hint) hint.style.display = count === 0 ? 'block' : 'none';
    if (!list) return;
    list.innerHTML = _collectedItems.map(function(item, i) {
      return '<div class="dp-panel-item" data-idx="'+i+'">' +
        '<div class="dp-panel-item-header">' +
          '<span class="dp-panel-item-num">'+(i+1)+'</span>' +
          '<span class="dp-panel-item-tag">&lt;'+item.tag+'&gt;</span>' +
          '<button class="dp-panel-item-remove" data-idx="'+i+'" title="제거">&times;</button>' +
        '</div>' +
        '<div class="dp-panel-item-text">'+escapeHtml(item.text||'(빈 텍스트)').substring(0,120)+'</div>' +
        (item.href ? '<div class="dp-panel-item-meta">🔗 '+escapeHtml(item.href).substring(0,60)+'</div>' : '') +
      '</div>';
    }).join('');
    list.querySelectorAll('.dp-panel-item-remove').forEach(function(btn) {
      btn.addEventListener('click', function(e) { e.stopPropagation(); removeCollectedItem(parseInt(btn.dataset.idx)); });
    });
    list.querySelectorAll('.dp-panel-item').forEach(function(el) {
      el.addEventListener('click', function() {
        var idx = parseInt(el.dataset.idx);
        var domEl = _pickedElements[idx];
        if (domEl) { domEl.scrollIntoView({ behavior:'smooth', block:'center' }); }
      });
    });
    list.scrollTop = list.scrollHeight;
  }

  // ============================================================
  // 수집 항목 관리
  // ============================================================
  function addCollectedItem(el) {
    _collectedItems.push({
      type: 'element',
      text: el.innerText?.trim() || el.textContent?.trim() || el.getAttribute('alt') || el.getAttribute('value') || '',
      tag: el.tagName?.toLowerCase() || '',
      url: location.href, title: document.title,
      href: el.href || null, src: el.src || null,
      timestamp: new Date().toISOString(),
    });
    _pickedElements.push(el);
    addPickedBadge(el, _collectedItems.length);
    updatePanelUI();
  }
  function removeCollectedItem(idx) {
    removePickedBadge(_pickedElements[idx]);
    _collectedItems.splice(idx, 1);
    _pickedElements.splice(idx, 1);
    refreshBadgePositions();
    updatePanelUI();
  }
  function clearCollectedItems() {
    clearAllBadges();
    _collectedItems = [];
    _pickedElements = [];
    updatePanelUI();
  }

  async function batchSave() {
    if (_collectedItems.length === 0) return;
    var category = state.category;
    var items = _collectedItems.slice();
    var count = items.length;
    var saveBtn = document.getElementById('dp-panel-save');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '저장 중...'; }
    var saved = 0;
    for (var i = 0; i < items.length; i++) {
      if (saveBtn) saveBtn.textContent = '저장 중... ('+(i+1)+'/'+count+')';
      items[i].category = category;
      var result = await saveData(items[i]);
      if (result && (result.success || result.id || result.queued)) saved++;
    }
    showToast(saved + '건 일괄 저장 완료 ['+category+']', 'success');
    clearCollectedItems();
    forceExitPickMode();
  }

  // ============================================================
  // 인스펙터 모드
  // ============================================================
  // 이벤트 경로에 DP 자체 요소가 포함되어 있는지 확인
  function isEventOnOwnElement(e) {
    // composedPath의 어느 단계에서든 DP 요소가 있으면 true
    var path = e.composedPath ? e.composedPath() : [e.target];
    for (var i = 0; i < path.length; i++) {
      var node = path[i];
      if (!node || node === document || node === window) break;
      if (node.nodeType !== 1) continue;
      try {
        if (node.id && (node.id.startsWith('dp-') || node.id.startsWith('datapicker-'))) return true;
        if (node.classList && node.classList.contains('dp-picked-badge')) return true;
      } catch(ex) {}
    }
    return false;
  }

  function getPageTargetFromEvent(e) {
    // composedPath에서 DP 요소가 아닌 첫 번째 요소 반환 (Shadow DOM 지원)
    var path = e.composedPath ? e.composedPath() : [e.target];
    for (var i = 0; i < path.length; i++) {
      var node = path[i];
      if (!node || node === document || node === window) break;
      if (node.nodeType !== 1) continue;
      try {
        if (node.id && (node.id.startsWith('dp-') || node.id.startsWith('datapicker-'))) continue;
        if (node.classList && node.classList.contains('dp-picked-badge')) continue;
      } catch(ex) {}
      return node;
    }
    return e.target;
  }

  function enterPickMode() {
    if (_isPickMode) return;
    _isPickMode = true;
    createOverlay();
    hideToolbar();
    showCollectorPanel();
    // 캡처 단계 리스너 (모든 이벤트를 가로챔)
    document.addEventListener('mousemove', onInspectMove, true);
    document.addEventListener('click', onInspectClick, true);
    document.addEventListener('mousedown', onInspectBlock, true);
    document.addEventListener('mouseup', onInspectBlock, true);
    document.addEventListener('pointerdown', onInspectBlock, true);
    document.addEventListener('pointerup', onInspectBlock, true);
    showToast('🔍 인스펙터 ON — 요소 클릭으로 추가 (ESC: 종료)', 'info');
  }

  function exitPickMode() {
    if (!_isPickMode) return;
    _isPickMode = false;
    hideOverlay();
    _lastTarget = null;
    document.removeEventListener('mousemove', onInspectMove, true);
    document.removeEventListener('click', onInspectClick, true);
    document.removeEventListener('mousedown', onInspectBlock, true);
    document.removeEventListener('mouseup', onInspectBlock, true);
    document.removeEventListener('pointerdown', onInspectBlock, true);
    document.removeEventListener('pointerup', onInspectBlock, true);
    if (_collectedItems.length > 0) {
      showToast(_collectedItems.length + '건 미저장 — 패널에서 저장하세요', 'warning');
    } else {
      hideCollectorPanel();
    }
  }

  function forceExitPickMode() {
    _isPickMode = false;
    hideOverlay();
    _lastTarget = null;
    document.removeEventListener('mousemove', onInspectMove, true);
    document.removeEventListener('click', onInspectClick, true);
    document.removeEventListener('mousedown', onInspectBlock, true);
    document.removeEventListener('mouseup', onInspectBlock, true);
    document.removeEventListener('pointerdown', onInspectBlock, true);
    document.removeEventListener('pointerup', onInspectBlock, true);
    clearCollectedItems();
    hideCollectorPanel();
    showToast('인스펙터 종료', 'info');
  }

  function togglePickMode() {
    if (_isPickMode) forceExitPickMode();
    else enterPickMode();
  }

  // 인스펙터 이벤트 (모두 캡처 단계)
  // 핵심: e.target으로 먼저 DP 요소 여부를 판단 → DP 요소면 이벤트를 통과시킴

  function onInspectMove(e) {
    if (!_isPickMode) return;
    if (isEventOnOwnElement(e)) { hideOverlay(); return; }
    var target = getPageTargetFromEvent(e);
    if (target === _lastTarget) return;
    _lastTarget = target;
    showOverlay(target);
  }

  function onInspectClick(e) {
    if (!_isPickMode) return;
    // DP 패널/버튼 클릭 → 이벤트 통과 (차단하지 않음)
    if (isEventOnOwnElement(e)) return;
    // 페이지 클릭 → 가로채기
    e.preventDefault();
    e.stopImmediatePropagation();
    hideOverlay();

    var target = getPageTargetFromEvent(e);
    if (_pickedElements.indexOf(target) !== -1) {
      showToast('이미 선택된 요소입니다', 'warning');
      return;
    }
    addCollectedItem(target);
    showToast('#'+_collectedItems.length+' 추가됨', 'success');
    try { target.style.setProperty('outline','2px solid #10b981','important'); setTimeout(function(){try{target.style.removeProperty('outline');}catch(e){}},600); } catch(e){}
  }

  function onInspectBlock(e) {
    if (!_isPickMode) return;
    // DP 패널/버튼 → 이벤트 통과
    if (isEventOnOwnElement(e)) return;
    // 페이지 요소 → 차단
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  // ============================================================
  // 드래그
  // ============================================================
  function makeDraggable(el, handle) {
    var ox = 0, oy = 0, dragging = false;
    handle.style.cursor = 'grab';
    handle.addEventListener('mousedown', function(e) {
      if (e.target.tagName === 'BUTTON' || e.target.tagName === 'SELECT') return;
      dragging = true; handle.style.cursor = 'grabbing';
      var r = el.getBoundingClientRect(); ox = e.clientX - r.left; oy = e.clientY - r.top;
      e.preventDefault(); e.stopPropagation();
    }, true);
    document.addEventListener('mousemove', function(e) {
      if (!dragging) return;
      el.style.right = 'auto'; el.style.left = (e.clientX-ox)+'px'; el.style.top = (e.clientY-oy)+'px';
    });
    document.addEventListener('mouseup', function() { if (dragging) { dragging = false; handle.style.cursor = 'grab'; } });
  }

  // ============================================================
  // 텍스트 선택 이벤트
  // ============================================================
  function handleMouseUp(e) {
    if (_isPickMode) return;
    try { if (e.target.closest('#datapicker-toolbar') || e.target.closest('#dp-memo-container') || e.target.closest('#dp-collector-panel')) return; } catch(ex){}
    var sel = window.getSelection();
    var text = sel ? sel.toString().trim() : '';
    if (text && text.length > 0) {
      state.currentSelection = text;
      showToolbar(e.clientX, e.clientY);
    } else {
      setTimeout(function() {
        try { if (!document.querySelector('#datapicker-toolbar:hover') && !document.querySelector('#dp-memo-container:hover')) hideToolbar(); } catch(ex) { hideToolbar(); }
      }, 150);
    }
  }
  function handleKeydown(e) {
    if (e.key === 'Escape') {
      if (_isPickMode) exitPickMode();
      hideToolbar();
    }
  }

  // ============================================================
  // 이벤트 등록
  // ============================================================
  function registerEventListeners() {
    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('keydown', handleKeydown);
  }
  function removeEventListeners() {
    document.removeEventListener('mouseup', handleMouseUp);
    document.removeEventListener('keydown', handleKeydown);
  }

  // ============================================================
  // 재초기화
  // ============================================================
  function reinitialize() {
    try {
      if (_isPickMode) forceExitPickMode();
      ['datapicker-toolbar','dp-memo-container','datapicker-toast','datapicker-progress','dp-collector-panel','dp-inspect-overlay','dp-inspect-label'].forEach(function(id) {
        var el = document.getElementById(id); if (el) el.remove();
      });
      removeOverlay();
      removeEventListeners();
      state.currentSelection = null; state.currentUrl = location.href;
      _isPickMode = false; _lastTarget = null;
      _collectedItems = []; _pickedElements = [];
      clearAllBadges();
      _overlay = null; _overlayLabel = null;
      createToolbar(); createMemoContainer(); createToast(); registerEventListeners();
    } catch(e) {
      setTimeout(function() { try { createToolbar(); createMemoContainer(); createToast(); registerEventListeners(); } catch(e2){} }, 500);
    }
  }

  // ============================================================
  // 메시지 리스너
  // ============================================================
  if (isContextValid()) {
    try {
      chrome.runtime.onMessage.addListener(function(msg, sender, sendResponse) {
        if (!isContextValid()) return false;
        if (msg.type === 'TOGGLE_PICK_MODE') {
          togglePickMode();
          sendResponse({ isPickMode: _isPickMode });
          return true;
        }
        if (msg.type === 'CONFIRM_LARGE_SAVE') {
          var ok = confirm('[DataPicker] '+msg.sizeKb+'KB 크기의 XHR 응답을 저장하시겠습니까?\nURL: '+msg.url);
          if (ok) sendMessageAsync({ type:'FORCE_SAVE_LARGE', url:msg.url });
          sendResponse({ confirmed:ok });
          return true;
        }
        return false;
      });
    } catch(e) {}
  }

  // ============================================================
  // 초기화
  // ============================================================
  function init() { createToolbar(); createMemoContainer(); createToast(); registerEventListeners(); console.log('[DP] core.js loaded at:', performance.now()); }
  if (document.body) init(); else document.addEventListener('DOMContentLoaded', init);

  // ============================================================
  // 공개 인터페이스
  // ============================================================
  window.__dpCore = {
    get isPickMode() { return _isPickMode; },
    set isPickMode(val) { _isPickMode = val; },
    reinitialize: reinitialize,
    showToast: showToast,
    saveData: saveData,
    togglePickMode: togglePickMode,
  };
})();
