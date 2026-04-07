/**
 * dynamic.js — SPA 라우트 감지 + MutationObserver + Wait-for + Shadow DOM
 * document_end에서 실행 (core.js보다 먼저)
 */

// ============================================================
// 1. SPA 라우트 감지 — History API 래핑
// ============================================================
let lastUrl = location.href;

function onRouteChange(newUrl) {
  if (newUrl === lastUrl) return;
  lastUrl = newUrl;

  console.debug('[DataPicker] 라우트 전환 감지:', newUrl);
  clearTimeout(window.__dpRouteTimer);
  window.__dpRouteTimer = setTimeout(() => {
    window.dispatchEvent(
      new CustomEvent('dp:routechange', { detail: { url: newUrl } })
    );
  }, 300);
}

// pushState / replaceState 래핑 (중복 방지)
if (!history.__dpPatched) {
  const _origPush = history.pushState.bind(history);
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

// hashchange도 감지 (Vue Router hash mode 등)
window.addEventListener('hashchange', () => onRouteChange(location.href));

// core.js의 reinitialize 호출
window.addEventListener('dp:routechange', () => {
  window.__dpCore?.reinitialize();
});

// ============================================================
// 2. MutationObserver — 동적 DOM 변경 감지
// ============================================================
let mutationThrottleTimer = null;

const domObserver = new MutationObserver((mutations) => {
  if (mutationThrottleTimer) return;
  mutationThrottleTimer = requestAnimationFrame(() => {
    mutationThrottleTimer = null;
    handleDOMMutations(mutations);
  });
});

function startObserver() {
  const observeTarget = document.body || document.documentElement;
  if (observeTarget) {
    domObserver.observe(observeTarget, {
      childList: true,
      subtree: true,
    });
  }
}

// document_end이므로 body는 보통 존재
startObserver();

// 페이지 이탈 시 Observer 해제
window.addEventListener('beforeunload', () => {
  domObserver.disconnect();
  console.debug('[DataPicker] MutationObserver disconnected');
});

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

  // Wait-for 셀렉터 체크
  checkWaitForTargets(addedNodes);
}

// ============================================================
// 3. Wait-for 모드 — 요소 등장 시 자동 캡처
// ============================================================
window.__dpWaitTargets = [];

function registerWaitFor({
  selector,
  category = '일반',
  memo = '',
  timeoutMs = 10000,
  repeat = false,
}) {
  // 이미 DOM에 존재하면 즉시 캡처
  const existing = document.querySelector(selector);
  if (existing) {
    captureElement(existing, { category, memo, source: 'wait', selector });
    window.__dpCore?.showToast(`✅ 요소 발견 (즉시): ${selector}`, 'success');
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
  showProgressBar(timeoutMs);
  console.debug('[DataPicker] Wait-for 등록:', selector, timeoutMs + 'ms');
}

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
          memo: target.memo,
          source: 'wait',
          selector: target.selector,
        });
        hideProgressBar();
        window.__dpCore?.showToast(`✅ 대기 요소 캡처: ${target.selector}`, 'success');

        if (!target.repeat) {
          window.__dpWaitTargets = window.__dpWaitTargets.filter(t => t !== target);
        } else {
          // 반복 모드: 타이머 재설정
          target.timerId = setTimeout(() => {
            window.__dpWaitTargets = window.__dpWaitTargets.filter(t => t !== target);
          }, 60000);
        }
        break;
      }
    }
  }
}

// ============================================================
// 4. Wait-for 진행 바 UI
// ============================================================
function showProgressBar(timeoutMs) {
  let bar = document.getElementById('datapicker-progress');
  if (!bar) {
    // 애니메이션 스타일 주입
    if (!document.getElementById('dp-progress-style')) {
      const style = document.createElement('style');
      style.id = 'dp-progress-style';
      style.textContent = `
        @keyframes dpProgress {
          from { transform: scaleX(1); }
          to   { transform: scaleX(0); }
        }
      `;
      (document.head || document.documentElement).appendChild(style);
    }

    bar = document.createElement('div');
    bar.id = 'datapicker-progress';
    bar.style.cssText = `
      position: fixed; top: 0; left: 0; z-index: 2147483647;
      height: 3px; background: linear-gradient(90deg, #6366f1, #8b5cf6);
      width: 100%; transform-origin: left;
      animation: dpProgress ${timeoutMs}ms linear forwards;
      pointer-events: none;
    `;
    document.body.prepend(bar);
  }
}

function hideProgressBar() {
  document.getElementById('datapicker-progress')?.remove();
}

// ============================================================
// 5. Shadow DOM 지원
// ============================================================

// Shadow Root에 DP 스타일 주입
function injectShadowStyle(shadowRoot) {
  if (!shadowRoot || shadowRoot.__dpStyled) return;
  try {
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
  } catch (e) {
    // Closed shadow root 등 접근 불가 시 무시
  }
}

// 페이지 전체 Shadow Root 순회
function scanAllShadowRoots(root) {
  if (!root) return;
  const elements = root.querySelectorAll ? root.querySelectorAll('*') : [];
  elements.forEach(el => {
    try {
      if (el.shadowRoot && el.shadowRoot.mode === 'open') {
        injectShadowStyle(el.shadowRoot);
        scanAllShadowRoots(el.shadowRoot);
      }
    } catch (e) {
      // 접근 불가 시 무시
    }
  });
}

// Shadow Root 이벤트 핸들러 등록
function applyPickModeToShadow(shadowRoot) {
  if (!shadowRoot || shadowRoot.mode !== 'open' || shadowRoot.__dpEventsAttached) return;
  injectShadowStyle(shadowRoot);

  shadowRoot.addEventListener('mouseover', (e) => {
    if (!window.__dpCore?.isPickMode) return;
    // 이전 하이라이트 제거
    shadowRoot.querySelectorAll('.dp-highlight')
      .forEach(el => el.classList.remove('dp-highlight'));
    const target = e.composedPath()[0];
    target?.classList?.add('dp-highlight');
  }, true);

  shadowRoot.addEventListener('mouseout', (e) => {
    if (!window.__dpCore?.isPickMode) return;
    const target = e.composedPath()[0];
    target?.classList?.remove('dp-highlight');
  }, true);

  shadowRoot.addEventListener('click', (e) => {
    if (!window.__dpCore?.isPickMode) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const target = e.composedPath()[0];
    captureElement(target, { source: 'pick' });
  }, true);

  shadowRoot.__dpEventsAttached = true;
}

// 노드에 Pick Mode 핸들러 적용
function applyPickModeHandlers(node) {
  if (!node) return;
  try {
    if (node.shadowRoot) applyPickModeToShadow(node.shadowRoot);
    if (node.querySelectorAll) {
      node.querySelectorAll('*').forEach(el => {
        if (el.shadowRoot) applyPickModeToShadow(el.shadowRoot);
      });
    }
  } catch (e) {
    // 접근 불가 시 무시
  }
}

// ============================================================
// 6. 요소 캡처 공통 함수
// ============================================================
function captureElement(el, { category = '일반', memo = '', source = 'pick', selector = null } = {}) {
  if (!el) return;

  const data = {
    type: source === 'wait' ? 'wait' : 'element',
    text: el.innerText?.trim() || el.textContent?.trim() || el.getAttribute('alt') || el.getAttribute('value') || '',
    tag: el.tagName?.toLowerCase() || '',
    category,
    memo,
    url: location.href,
    title: document.title,
    href: el.href || null,
    src: el.src || null,
    selector,
    timestamp: new Date().toISOString(),
    source,
  };

  // 시각 피드백 — 초록 아웃라인
  try {
    el.style.outline = '2px solid #10b981';
    setTimeout(() => {
      try { el.style.outline = ''; } catch (e) {}
    }, 800);
  } catch (e) {}

  // 저장
  window.__dpCore?.saveData(data);
}

// ============================================================
// 7. 페이지 셀렉터 스캔 — popup에 목록 제공
// ============================================================
function scanPageSelectors() {
  const selectorMap = new Map();

  document.querySelectorAll('*').forEach(el => {
    // DataPicker 자체 요소 제외
    if (el.id?.startsWith('datapicker-') || el.id?.startsWith('dp-')) return;
    if (el.closest('#datapicker-toolbar') || el.closest('#dp-memo-container')) return;
    // 비가시 요소 제외
    if (el.offsetParent === null && el.tagName !== 'BODY' && el.tagName !== 'HTML') return;
    // script, style, meta 등 제외
    const skipTags = ['SCRIPT','STYLE','META','LINK','NOSCRIPT','BR','HR','HEAD'];
    if (skipTags.includes(el.tagName)) return;

    const text = (el.innerText || el.textContent || '').trim();
    if (!text || text.length < 2 || text.length > 500) return;

    // 셀렉터 생성 우선순위: id > class 조합 > tag
    let selector = '';
    let label = '';

    if (el.id && !el.id.startsWith('datapicker') && !el.id.startsWith('dp-')) {
      selector = `#${CSS.escape(el.id)}`;
      label = `#${el.id}`;
    } else if (el.classList.length > 0) {
      const classes = Array.from(el.classList)
        .filter(c => !c.startsWith('dp-') && c.length > 1 && c.length < 60);
      if (classes.length > 0) {
        selector = '.' + classes.map(c => CSS.escape(c)).join('.');
        label = '.' + classes.join('.');
      }
    }

    if (!selector) {
      // tag 기반 (너무 일반적이므로 부모 컨텍스트 추가)
      const parent = el.parentElement;
      if (parent && parent.classList.length > 0) {
        const pc = Array.from(parent.classList).filter(c => !c.startsWith('dp-') && c.length > 1);
        if (pc.length > 0) {
          selector = '.' + pc.map(c => CSS.escape(c)).join('.') + ' > ' + el.tagName.toLowerCase();
          label = '.' + pc.join('.') + ' > ' + el.tagName.toLowerCase();
        }
      }
    }
    if (!selector) return;

    // 중복 셀렉터는 더 짧은 텍스트 미리보기만 유지
    if (selectorMap.has(selector)) {
      const existing = selectorMap.get(selector);
      existing.count += 1;
      return;
    }

    // 매칭 개수 확인
    let count = 0;
    try { count = document.querySelectorAll(selector).length; } catch (e) { return; }
    if (count === 0) return;

    selectorMap.set(selector, {
      selector,
      label,
      tag: el.tagName.toLowerCase(),
      text: text.substring(0, 80),
      count,
    });
  });

  // 결과 정렬: 텍스트가 있는 것 우선, count 적은 것(구체적) 우선
  const results = Array.from(selectorMap.values())
    .sort((a, b) => a.count - b.count)
    .slice(0, 100);

  return results;
}

// ============================================================
// 8. 메시지 리스너 — popup에서 Wait-for 등록 / 페이지 스캔
// ============================================================
function _dpIsContextValid() {
  try { return !!(chrome && chrome.runtime && chrome.runtime.id); }
  catch (e) { return false; }
}

if (_dpIsContextValid()) {
  try {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (!_dpIsContextValid()) return false;
      if (msg.type === 'SCAN_PAGE_SELECTORS') {
        try {
          const selectors = scanPageSelectors();
          sendResponse({ status: 'ok', selectors });
        } catch (e) {
          console.error('[DataPicker] 페이지 스캔 오류:', e);
          sendResponse({ status: 'error', selectors: [] });
        }
        return true;
      }
      if (msg.type === 'REGISTER_WAIT_FOR') {
        registerWaitFor({
          selector: msg.selector,
          category: msg.category || '일반',
          memo: msg.memo || '',
          timeoutMs: msg.timeoutMs || 10000,
          repeat: msg.repeat || false,
        });
        sendResponse({ status: 'ok' });
        return true;
      }
      if (msg.type === 'CANCEL_WAIT_FOR') {
        window.__dpWaitTargets = window.__dpWaitTargets.filter(t => {
          if (t.selector === msg.selector) {
            clearTimeout(t.timerId);
            return false;
          }
          return true;
        });
        hideProgressBar();
        sendResponse({ status: 'ok' });
        return true;
      }
      // 이 리스너가 처리하지 않는 메시지 → false 반환
      return false;
    });
  } catch (e) { /* context already invalidated */ }
}

// ============================================================
// 외부 노출
// ============================================================
window.__dpDynamic = {
  registerWaitFor,
  captureElement,
  scanAllShadowRoots,
  applyPickModeHandlers,
};

console.log('[DP] dynamic.js loaded at:', performance.now());
