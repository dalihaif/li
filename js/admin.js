/* ==========================================
   李氏家谱 - 管理员模块
   与 NAS 上的写入代理（li-family-api）通信：
     - 管理员账号 + 密码登录，签发会话 token
     - token 存在 localStorage，会话过期自动失效
     - 登录后走「代理保存」通道（GitHub Token 留在 NAS，不外泄）

   写入服务地址解析顺序：
     ① 用户在设置页手动填写的地址（最高优先级）
     ② 当前站点是内网地址 → 同主机 :5115
     ③ 已知的 NAS 内网地址 http://192.168.1.160:5115
     ④ NAS 的 HTTPS 入口（若已配置）
   逐个探测，使用第一个可用的。
   ========================================== */

const Admin = (() => {

  const LS_TOKEN = 'li_admin_token';
  const LS_USER = 'li_admin_user';
  const LS_EXPIRES = 'li_admin_expires';
  const LS_API = 'li_admin_api';

  /* 已知 NAS 内网地址 */
  const NAS_HOST = '192.168.1.160';
  const NAS_HTTP = 'http://' + NAS_HOST + ':5115';
  const NAS_HTTPS = 'https://' + NAS_HOST + ':5443/li-api';

  let _resolvedBase = null;

  /* ---------- 地址候选 ---------- */

  function isLanHost(h) {
    if (!h) return false;
    if (h === 'localhost' || h === '127.0.0.1') return true;
    if (/^192\.168\./.test(h)) return true;
    if (/^10\./.test(h)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
    if (/^169\.254\./.test(h)) return true;
    if (/\.local$/.test(h)) return true;
    if (!h.includes('.')) return true;   // 纯主机名（内网）
    return false;
  }

  function candidates() {
    const list = [];
    const saved = (localStorage.getItem(LS_API) || '').trim();
    if (saved) list.push(saved.replace(/\/+$/, ''));

    const h = location.hostname;
    if (isLanHost(h)) {
      const scheme = location.protocol === 'https:' ? 'https' : 'http';
      list.push(scheme + '://' + h + ':5115');
    }
    list.push(NAS_HTTP);
    list.push(NAS_HTTPS);

    // 去重
    return list.filter((v, i) => v && list.indexOf(v) === i);
  }

  function getApiBase() {
    return localStorage.getItem(LS_API) || candidates()[0] || NAS_HTTP;
  }

  function setApiBase(url) {
    const v = (url || '').trim().replace(/\/+$/, '');
    localStorage.setItem(LS_API, v);
    _resolvedBase = null;
  }

  /* ---------- 探测可用地址 ---------- */

  async function resolveBase() {
    if (_resolvedBase) return _resolvedBase;
    const errs = [];
    for (const base of candidates()) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4000);
        const resp = await fetch(base + '/api/status', { signal: ctrl.signal });
        clearTimeout(timer);
        if (resp.ok) {
          _resolvedBase = base;
          localStorage.setItem(LS_API, base);
          return base;
        }
        errs.push(base + ' → HTTP ' + resp.status);
      } catch (e) {
        errs.push(base + ' → ' + (e.name === 'AbortError' ? '连接超时' : (e.message || '连接失败')));
      }
    }
    const err = new Error(buildErrorMsg(errs));
    err.probeErrors = errs;
    throw err;
  }

  function buildErrorMsg(errs) {
    const isHttps = location.protocol === 'https:';
    let msg = '无法连接写入服务';
    if (isHttps) {
      msg += '（当前页面是 HTTPS，而 NAS 上的写入服务是 HTTP，' +
        '浏览器会以「混合内容」为由拦截请求）';
    }
    msg += '。请改用局域网地址 http://' + NAS_HOST + ':5105 打开本站并登录管理；' +
      '若确实要用当前地址，可在「⚙️ 设置 → 写入服务地址」中填写可直连的地址。';
    if (errs && errs.length) {
      msg += '（已尝试：' + errs.join('；') + '）';
    }
    return msg;
  }

  /* ---------- 会话状态 ---------- */
  function getToken() { return localStorage.getItem(LS_TOKEN); }
  function getUser() { return localStorage.getItem(LS_USER); }
  function getExpires() { return parseInt(localStorage.getItem(LS_EXPIRES) || '0', 10); }

  function isLoggedIn() {
    const t = getToken();
    if (!t) return false;
    if (getExpires() && getExpires() < Date.now()) { logout(); return false; }
    return true;
  }

  function saveSession(token, username, expiresIn) {
    localStorage.setItem(LS_TOKEN, token);
    localStorage.setItem(LS_USER, username);
    localStorage.setItem(LS_EXPIRES, String(Date.now() + (expiresIn || 43200) * 1000));
  }

  function logout() {
    localStorage.removeItem(LS_TOKEN);
    localStorage.removeItem(LS_USER);
    localStorage.removeItem(LS_EXPIRES);
    document.body.classList.remove('admin-logged-in');
    document.dispatchEvent(new CustomEvent('admin:change', { detail: { loggedIn: false } }));
  }

  /* ---------- HTTP ---------- */
  async function request(path, payload, timeoutMs) {
    const base = await resolveBase();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 15000);
    try {
      const resp = await fetch(base + path, {
        method: payload ? 'POST' : 'GET',
        headers: payload ? { 'Content-Type': 'application/json' } : {},
        body: payload ? JSON.stringify(payload) : undefined,
        signal: ctrl.signal,
      });
      let data = {};
      try { data = await resp.json(); } catch (e) { /* 非 JSON 响应 */ }
      return { ok: resp.ok && data.ok !== false, status: resp.status, data: data, base: base };
    } catch (e) {
      const msg = e.name === 'AbortError' ? '请求超时' : (e.message || '网络错误');
      return { ok: false, status: 0, data: { error: msg } };
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------- 对外接口 ---------- */

  /** 探测代理是否可用（返回实际使用的地址） */
  async function status() {
    try {
      const base = await resolveBase();
      const r = await request('/api/status', null, 8000);
      r.data = r.data || {};
      r.data.using = base;
      return r;
    } catch (e) {
      return { ok: false, status: 0, data: { error: e.message, probeErrors: e.probeErrors || [] } };
    }
  }

  /** 管理员登录 */
  async function login(username, password) {
    const r = await request('/api/login', { username, password }, 12000);
    if (r.ok && r.data.token) {
      saveSession(r.data.token, r.data.username || username, r.data.expires_in);
      document.body.classList.add('admin-logged-in');
      document.dispatchEvent(new CustomEvent('admin:change', { detail: { loggedIn: true } }));
    }
    return r;
  }

  /** 修改管理员账号 / 密码 */
  async function changeCredentials(oldPassword, newUsername, newPassword) {
    return request('/api/admin', {
      token: getToken(), old_password: oldPassword,
      new_username: newUsername, new_password: newPassword,
    }, 15000);
  }

  /** 通过代理保存数据到 GitHub */
  async function save(data, message) {
    if (!isLoggedIn()) return { ok: false, data: { error: '未登录' } };
    const r = await request('/api/save', {
      token: getToken(), data, message: message || '更新族谱数据',
    }, 30000);
    if (r.status === 401) logout();
    return r;
  }

  /** 取回 GitHub 上的最新数据 */
  async function fetchRemote() {
    if (!isLoggedIn()) return { ok: false, data: { error: '未登录' } };
    return request('/api/data', { token: getToken() }, 20000);
  }

  return {
    status, login, logout, save, fetchRemote, changeCredentials,
    isLoggedIn, getToken, getUser, getExpires,
    getApiBase, setApiBase, candidates, NAS_HOST,
  };
})();

window.Admin = Admin;
