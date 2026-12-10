/**
 * 不蒜子访客计数器 - 本地替代版
 * 原 CDN 地址: https://busuanzi.ibruce.info/busuanzi/2.3/busuanzi.pure.mini.js
 * 因 CDN 在国内经常超时（ERR_CONNECTION_TIMED_OUT），故用本地实现替代。
 * 使用 localStorage 统计站点 PV/UV 和页面 PV。
 */
(function () {
  var STORAGE_KEY = 'bsz_site_stats';
  var now = new Date();
  var today = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

  // 读取统计
  var stats = {};
  try {
    stats = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch (e) { stats = {}; }

  // 重置过期数据（非今日）
  if (stats._date !== today) {
    stats = { _date: today, _site_pv: 0, _site_uv: 0, _pages: {} };
  }

  // 检查是否为唯一访客（当日首次访问）
  var visitorKey = 'bsz_visitor_' + today;
  var isNewVisitor = !sessionStorage.getItem(visitorKey);
  if (isNewVisitor) {
    sessionStorage.setItem(visitorKey, '1');
    stats._site_uv = (stats._site_uv || 0) + 1;
  }

  // 站点 PV +1
  stats._site_pv = (stats._site_pv || 0) + 1;

  // 页面 PV +1
  var pagePath = window.location.pathname || '/';
  stats._pages = stats._pages || {};
  stats._pages[pagePath] = (stats._pages[pagePath] || 0) + 1;
  var pagePv = stats._pages[pagePath];

  // 保存
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(stats)); } catch (e) { }

  // DOM 更新函数
  function updateCounter() {
    var elSitePv = document.getElementById('busuanzi_value_site_pv');
    var elSiteUv = document.getElementById('busuanzi_value_site_uv');
    var elPagePv = document.getElementById('busuanzi_value_page_pv');

    if (elSitePv) elSitePv.textContent = stats._site_pv;
    if (elSiteUv) elSiteUv.textContent = stats._site_uv;
    if (elPagePv) elPagePv.textContent = pagePv;
  }

  // 轮询更新 DOM（兼容异步页面加载）
  var attempts = 0;
  var maxAttempts = 20;
  var timer = setInterval(function () {
    updateCounter();
    attempts++;
    if (attempts >= maxAttempts) {
      clearInterval(timer);
    }
  }, 200);

  // DOM 就绪时立即更新
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateCounter);
  } else {
    updateCounter();
  }
})();
