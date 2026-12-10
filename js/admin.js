/* ==========================================
   李氏家谱 - 管理员模块
   与 NAS 上的写入代理（li-family-api）通信：
     - 管理员账号 + 密码登录，签发会话 token
     - token 存在 localStorage，会话过期自动失效
     - 登录后走「代理保存」通道（GitHub Token 留在 NAS，不外泄）
   ========================================== */

const Admin = (() => {

  const LS_TOKEN = 'li_admin_token';
  const LS_USER = 'li_admin_user';
  const LS_EXPIRES = 'li_admin_expires';
  const LS_API = 'li_admin_api';

  /* 默认代理地址：同主机的 5115 端口 */
  function defaultApiBase() {
    const host = location.hostname || '192.168.1.160';
    return 'http://' + host + ':5115';
  }

  function getApiBase() {
    return localStorage.getItem(LS_API) || defaultApiBase();
  }
  function setApiBase(url) {
    localStorage.setItem(LS_API, (url || '').trim());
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
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 15000);
    try {
      const resp = await fetch(getApiBase() + path, {
        method: payload ? 'POST' : 'GET',
        headers: payload ? { 'Content-Type': 'application/json' } : {},
        body: payload ? JSON.stringify(payload) : undefined,
        signal: ctrl.signal,
      });
      let data = {};
      try { data = await resp.json(); } catch (e) { /* 非 JSON 响应 */ }
      return { ok: resp.ok && data.ok !== false, status: resp.status, data };
    } catch (e) {
      const msg = e.name === 'AbortError' ? '请求超时' : (e.message || '网络错误');
      return { ok: false, status: 0, data: { error: msg } };
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------- 对外接口 ---------- */

  /** 探测代理是否可用 */
  async function status() {
    return request('/api/status', null, 8000);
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
    getApiBase, setApiBase, defaultApiBase,
  };
})();

window.Admin = Admin;
