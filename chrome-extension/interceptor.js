/**
 * interceptor.js — XHR / Fetch 인터셉트
 * document_start에서 실행. 기본값 OFF.
 */

// ============================================================
// 1. 상태 관리
// ============================================================
let interceptEnabled = false;
let urlPatterns = [];

function _intIsContextValid() {
  try { return !!(chrome && chrome.runtime && chrome.runtime.id); }
  catch (e) { return false; }
}

function _intSafeSend(msg) {
  if (!_intIsContextValid()) return;
  try { chrome.runtime.sendMessage(msg); } catch (e) {}
}

// Background/popup → interceptor 메시지 수신
if (_intIsContextValid()) {
  try {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (!_intIsContextValid()) return false;
      if (msg.type === 'SET_INTERCEPT') {
        interceptEnabled = msg.enabled;
        urlPatterns = msg.patterns || [];
        console.debug('[DP Intercept] 상태 변경:', interceptEnabled, urlPatterns);
        return true;
      }
      return false;
    });
  } catch (e) {}
}

// ============================================================
// 2. glob → RegExp 변환
// ============================================================
function globToRegex(glob) {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + escaped.replace(/\*/g, '.*') + '$');
}

function matchesPattern(url) {
  if (urlPatterns.length === 0) return false;
  return urlPatterns.some(p => globToRegex(p).test(url));
}

// ============================================================
// 3. 보안 URL 차단 패턴
// ============================================================
const BLOCKED_PATTERNS = [
  /auth|oauth|token|login|signin/i,
  /payment|checkout|card|billing/i,
  /password|secret|credential|api.?key/i,
];

function isSafeUrl(url) {
  return !BLOCKED_PATTERNS.some(p => p.test(url));
}

// ============================================================
// 4. 인터셉트 응답 처리
// ============================================================
function handleInterceptedResponse({ xhrUrl, method, responseText }) {
  // 보안 URL 차단
  if (!isSafeUrl(xhrUrl)) {
    console.warn('[DP Intercept] 보안 차단:', xhrUrl);
    return;
  }

  // 크기 제한 (100KB)
  if (responseText.length > 100 * 1024) {
    _intSafeSend({
      type: 'INTERCEPT_LARGE_RESPONSE',
      url: xhrUrl,
      size: responseText.length,
    });
    return;
  }

  // 저장
  _intSafeSend({
    type: 'SAVE_DATA',
    data: {
      type: 'xhr',
      text: responseText,
      category: '기타',
      url: location.href,
      title: document.title,
      xhr_url: xhrUrl,
      timestamp: new Date().toISOString(),
    },
  });
}

// ============================================================
// 5. XMLHttpRequest 프로토타입 래핑
// ============================================================
if (!window.__dpXHRPatched) {
  const _XHROpen = XMLHttpRequest.prototype.open;
  const _XHRSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    this.__dpUrl = url;
    this.__dpMethod = method;
    return _XHROpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.send = function(body) {
    if (interceptEnabled && this.__dpUrl && matchesPattern(this.__dpUrl)) {
      this.addEventListener('load', function() {
        try {
          if (this.status >= 200 && this.status < 300) {
            handleInterceptedResponse({
              xhrUrl: this.__dpUrl,
              method: this.__dpMethod,
              responseText: this.responseText,
            });
          }
        } catch (e) {
          console.error('[DP Intercept] XHR 처리 오류:', e);
        }
      });
    }
    return _XHRSend.call(this, body);
  };

  window.__dpXHRPatched = true;
}

// ============================================================
// 6. fetch() 래핑
// ============================================================
if (!window.__dpFetchPatched) {
  const _origFetch = window.fetch.bind(window);

  window.fetch = async function(input, init) {
    const url = typeof input === 'string' ? input
              : input instanceof URL ? input.href
              : input?.url || '';

    // 원본 요청 먼저 실행
    const response = await _origFetch(input, init);

    if (interceptEnabled && url && matchesPattern(url) && response.ok) {
      try {
        response.clone().text().then(text => {
          handleInterceptedResponse({
            xhrUrl: url,
            method: init?.method || 'GET',
            responseText: text,
          });
        }).catch(() => {}); // clone 실패 조용히 무시
      } catch (e) {
        console.error('[DP Intercept] fetch 래핑 오류:', e);
      }
    }
    return response; // 항상 원본 반환
  };

  window.__dpFetchPatched = true;
}

// ============================================================
// 로드 확인
// ============================================================
console.log('[DP] interceptor.js loaded at:', performance.now());
