/* ── State ── */
const API_BASE = 'http://localhost:8002';
const CAT_COLORS = {'일반':'#6366f1','가격':'#10b981','제품':'#f59e0b','뉴스':'#3b82f6','기타':'#8b5cf6'};
const TYPE_BADGE = {
  text:{bg:'#312e81',fg:'#a5b4fc'}, element:{bg:'#064e3b',fg:'#6ee7b7'},
  xhr:{bg:'#7f1d1d',fg:'#fca5a5'}, wait:{bg:'#78350f',fg:'#fcd34d'},
};

let allSites = [];
let selectedDomain = null;
let currentItems = [];
let currentItemsData = null;
let activeCategory = null;
let currentPage = 1;
let sortBy = 'recent';
let searchTimer = null;

/* ── Helpers ── */
function esc(s) { var d = document.createElement('div'); d.textContent = s || ''; return d.innerHTML; }
function timeAgo(d) {
  if (!d) return '';
  var diff = Math.max(0, Date.now() - new Date(d).getTime());
  var s = Math.floor(diff / 1000);
  if (s < 60) return '방금 전';
  var m = Math.floor(s / 60); if (m < 60) return m + '분 전';
  var h = Math.floor(m / 60); if (h < 24) return h + '시간 전';
  return Math.floor(h / 24) + '일 전';
}
function showError(msg) {
  document.getElementById('error-msg').textContent = '⚠ ' + msg;
  document.getElementById('error-bar').classList.add('show');
}
function hideError() { document.getElementById('error-bar').classList.remove('show'); }

/* ── API via background proxy ── */
function apiCall(path, method, body) {
  return new Promise(function(resolve, reject) {
    chrome.runtime.sendMessage(
      { type: 'API_PROXY', path: path, method: method || 'GET', body: body || null },
      function(response) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!response) {
          reject(new Error('No response from background'));
          return;
        }
        if (!response.ok) {
          reject(new Error('HTTP ' + response.status + (response.error ? ': ' + response.error : '')));
          return;
        }
        resolve(response.data);
      }
    );
  });
}

async function loadSites() {
  try {
    var data = await apiCall('/api/sites');
    allSites = data.sites || [];
    renderSiteList();
    hideError();
  } catch (e) { showError('사이트 목록 로드 실패: ' + e.message); }
}

async function loadItems() {
  if (!selectedDomain) return;
  var params = 'page=' + currentPage + '&size=30';
  if (activeCategory) params += '&category=' + encodeURIComponent(activeCategory);
  var q = document.getElementById('item-search').value.trim();
  if (q) params += '&search=' + encodeURIComponent(q);
  try {
    var data = await apiCall('/api/sites/' + encodeURIComponent(selectedDomain) + '/items?' + params);
    currentItems = data.items || [];
    currentItemsData = data;
    renderItems();
    renderStats();
    hideError();
  } catch (e) { showError('아이템 로드 실패: ' + e.message); }
}

async function deleteItemById(id) {
  if (!confirm('이 아이템을 삭제하시겠습니까?')) return;
  try {
    await apiCall('/api/items/' + id, 'DELETE');
    await loadItems();
    await loadSites();
  } catch (e) { showError('삭제 실패: ' + e.message); }
}

function exportCSV() {
  if (selectedDomain) {
    // CSV 다운로드는 background 프록시 대신 새 탭으로 열기
    chrome.tabs.create({ url: API_BASE + '/api/sites/' + encodeURIComponent(selectedDomain) + '/export' });
  }
}

/* ── Render: Site List ── */
function renderSiteList() {
  var filter = (document.getElementById('site-search').value || '').toLowerCase();
  var list = allSites.filter(function(s) { return s.domain.toLowerCase().includes(filter); });
  if (sortBy === 'count') list.sort(function(a, b) { return (b.count || 0) - (a.count || 0); });
  else list.sort(function(a, b) { return new Date(b.last_saved || 0) - new Date(a.last_saved || 0); });

  var el = document.getElementById('site-list');
  if (list.length === 0) {
    el.innerHTML = '<div style="color:#94a3b8;font-size:13px;text-align:center;padding:20px;">사이트 없음</div>';
    return;
  }

  el.innerHTML = list.map(function(s) {
    var sel = s.domain === selectedDomain;
    var cats = s.categories || {};
    var total = Object.values(cats).reduce(function(a, b) { return a + b; }, 0) || 1;
    var barHtml = Object.entries(cats).map(function(e) {
      return '<div style="width:' + (e[1] / total * 100) + '%;background:' + (CAT_COLORS[e[0]] || '#8b5cf6') + ';min-width:' + (e[1] > 0 ? 2 : 0) + 'px;"></div>';
    }).join('');
    return '<div class="site-card' + (sel ? ' selected' : '') + '" data-domain="' + esc(s.domain) + '">' +
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">' +
        '<img src="https://www.google.com/s2/favicons?domain=' + esc(s.domain) + '&sz=32" style="width:20px;height:20px;border-radius:4px;" onerror="this.style.display=\'none\'" />' +
        '<span style="font-size:13px;font-weight:600;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(s.domain) + '</span>' +
        '<span style="font-size:11px;color:#94a3b8;flex-shrink:0;">' + (s.count || 0) + '건</span>' +
      '</div>' +
      '<div class="cat-bar">' + barHtml + '</div>' +
      '<div style="font-size:11px;color:#64748b;">' + timeAgo(s.last_saved) + '</div>' +
    '</div>';
  }).join('');

  el.querySelectorAll('.site-card').forEach(function(card) {
    card.addEventListener('click', function() {
      selectSite(card.dataset.domain);
    });
  });
}

function selectSite(domain) {
  selectedDomain = domain;
  activeCategory = null;
  currentPage = 1;
  document.getElementById('item-search').value = '';
  document.getElementById('center-empty').style.display = 'none';
  document.getElementById('center-content').style.display = 'flex';
  document.getElementById('panel-right').style.display = 'flex';
  renderSiteList();
  loadItems();
}

function setSortByValue(s) {
  sortBy = s;
  document.querySelectorAll('.sort-btn').forEach(function(b) {
    b.classList.toggle('active', b.dataset.sort === s);
  });
  renderSiteList();
}

/* ── Render: Items ── */
function renderItems() {
  var data = currentItemsData;
  document.getElementById('center-title').innerHTML =
    esc(selectedDomain) + ' <span style="font-size:12px;color:#94a3b8;font-weight:400;margin-left:8px;">' + (data ? data.total || 0 : 0) + '건</span>';

  var cats = (data && data.category_counts) ? data.category_counts : {};
  var tabsEl = document.getElementById('cat-tabs');
  tabsEl.innerHTML = '';

  var allBtn = document.createElement('button');
  allBtn.className = 'tab-btn' + (!activeCategory ? ' active' : '');
  allBtn.textContent = '전체';
  allBtn.addEventListener('click', function() { setCategory(null); });
  tabsEl.appendChild(allBtn);

  Object.entries(cats).forEach(function(entry) {
    var cat = entry[0], cnt = entry[1];
    var isActive = activeCategory === cat;
    var btn = document.createElement('button');
    btn.className = 'tab-btn' + (isActive ? ' active' : '');
    btn.style.background = isActive ? (CAT_COLORS[cat] || '#8b5cf6') : '#334155';
    btn.style.color = isActive ? '#fff' : '#94a3b8';
    btn.textContent = cat + ' (' + cnt + ')';
    btn.addEventListener('click', function() { setCategory(cat); });
    tabsEl.appendChild(btn);
  });

  var listEl = document.getElementById('item-list');
  if (currentItems.length === 0) {
    listEl.innerHTML = '<div style="text-align:center;padding:40px;color:#64748b;"><div style="font-size:36px;margin-bottom:8px;">🔍</div>아이템이 없습니다</div>';
  } else {
    listEl.innerHTML = currentItems.map(function(item) {
      var tb = TYPE_BADGE[item.type] || TYPE_BADGE.text;
      var cc = CAT_COLORS[item.category] || '#8b5cf6';
      var text = item.text || '';
      var contentHtml;
      if (item.type === 'xhr') {
        contentHtml = renderJsonView(text, item.id);
      } else {
        contentHtml = '<div style="font-size:13px;line-height:1.5;word-break:break-word;">' + esc(text.length > 150 ? text.slice(0, 150) + '...' : text) + '</div>';
      }
      return '<div class="item-card">' +
        '<div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:wrap;">' +
          '<span class="badge" style="background:' + tb.bg + ';color:' + tb.fg + ';">' + esc(item.type || 'text') + '</span>' +
          (item.category ? '<span class="badge" style="background:' + cc + ';color:#fff;">' + esc(item.category) + '</span>' : '') +
          '<span style="margin-left:auto;font-size:11px;color:#64748b;flex-shrink:0;">' + timeAgo(item.collected_at) + '</span>' +
          '<button class="del-btn" data-id="' + item.id + '">✕</button>' +
        '</div>' +
        contentHtml +
        (item.memo ? '<div style="font-size:12px;color:#94a3b8;font-style:italic;margin-top:4px;">' + esc(item.memo) + '</div>' : '') +
        (item.title ? '<div style="font-size:11px;color:#64748b;margin-top:2px;">' + esc(item.title) + '</div>' : '') +
      '</div>';
    }).join('');

    listEl.querySelectorAll('.del-btn').forEach(function(btn) {
      btn.addEventListener('click', function() { deleteItemById(btn.dataset.id); });
    });

    listEl.querySelectorAll('.json-toggle').forEach(function(btn) {
      btn.addEventListener('click', function() { toggleJson(btn.dataset.target); });
    });
  }

  var total = (data && data.total) ? data.total : 0;
  var totalPages = Math.max(1, Math.ceil(total / 30));
  var pageBar = document.getElementById('page-bar');
  if (total > 0) {
    pageBar.style.display = 'flex';
    document.getElementById('page-info').textContent = currentPage + ' / ' + totalPages;
    document.getElementById('btn-prev').disabled = currentPage <= 1;
    document.getElementById('btn-next').disabled = currentPage >= totalPages;
  } else {
    pageBar.style.display = 'none';
  }
}

function renderJsonView(jsonStr, id) {
  var parsed = null;
  try { parsed = JSON.parse(jsonStr); } catch (e) {}
  if (parsed === null) {
    return '<pre style="background:#0f172a;color:#94a3b8;padding:8px;border-radius:4px;font-size:12px;max-height:120px;overflow:auto;white-space:pre-wrap;word-break:break-all;">' + esc((jsonStr || '').slice(0, 200)) + '</pre>';
  }
  var safeId = 'json-' + id;
  return '<button class="json-toggle" data-target="' + safeId + '">▶ JSON 펼치기</button>' +
    '<pre class="json-pre" id="' + safeId + '" style="display:none;">' + esc(JSON.stringify(parsed, null, 2)) + '</pre>';
}

function toggleJson(id) {
  var el = document.getElementById(id);
  if (!el) return;
  var btn = el.previousElementSibling;
  if (el.style.display === 'none') {
    el.style.display = 'block';
    if (btn) btn.textContent = '▼ JSON 접기';
  } else {
    el.style.display = 'none';
    if (btn) btn.textContent = '▶ JSON 펼치기';
  }
}

function setCategory(cat) {
  activeCategory = cat;
  currentPage = 1;
  loadItems();
}

function changePage(delta) {
  currentPage = Math.max(1, currentPage + delta);
  loadItems();
}

/* ── Render: Stats ── */
function renderStats() {
  var site = allSites.find(function(s) { return s.domain === selectedDomain; });
  if (!site) return;
  var cats = site.categories || {};
  var total = site.count || Object.values(cats).reduce(function(a, b) { return a + b; }, 0) || 0;
  var titles = site.page_titles || [];

  document.getElementById('stat-total').textContent = total;

  var catHtml = '';
  Object.entries(cats).forEach(function(entry) {
    var cat = entry[0], cnt = entry[1];
    var pct = total > 0 ? (cnt / total * 100) : 0;
    var color = CAT_COLORS[cat] || '#8b5cf6';
    catHtml +=
      '<div style="margin-bottom:6px;">' +
        '<div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:2px;">' +
          '<span style="color:' + color + ';">' + esc(cat) + '</span><span style="color:#64748b;">' + cnt + '</span>' +
        '</div>' +
        '<div style="height:6px;background:#334155;border-radius:3px;overflow:hidden;">' +
          '<div style="height:100%;border-radius:3px;width:' + pct + '%;background:' + color + ';transition:width 0.3s;"></div>' +
        '</div>' +
      '</div>';
  });
  document.getElementById('stat-cats').innerHTML = catHtml;

  var titlesHtml = '';
  if (titles.length > 0) {
    titlesHtml = '<div style="font-size:12px;font-weight:600;color:#94a3b8;margin-bottom:6px;">페이지 제목</div>';
    titles.slice(0, 10).forEach(function(t) {
      titlesHtml += '<div style="font-size:11px;color:#64748b;margin-bottom:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(t) + '</div>';
    });
  }
  document.getElementById('stat-titles').innerHTML = titlesHtml;
  document.getElementById('stat-last').textContent = site.last_saved ? '마지막 저장: ' + timeAgo(site.last_saved) : '';
}

/* ── Events ── */
document.getElementById('error-bar').querySelector('button').addEventListener('click', hideError);
document.getElementById('site-search').addEventListener('input', renderSiteList);
document.getElementById('item-search').addEventListener('input', function() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(function() { currentPage = 1; loadItems(); }, 300);
});
document.querySelectorAll('.sort-btn').forEach(function(btn) {
  btn.addEventListener('click', function() { setSortByValue(btn.dataset.sort); });
});
document.getElementById('btn-prev').addEventListener('click', function() { changePage(-1); });
document.getElementById('btn-next').addEventListener('click', function() { changePage(1); });
document.getElementById('btn-csv').addEventListener('click', exportCSV);

/* ── Init ── */
loadSites();
