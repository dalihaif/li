/**
 * 李氏家谱 — 共享JS
 * 所有页面共用的工具和逻辑（不含DB操作，DB操作在 js/db.js 中）
 */

// ============ 工具函数 ============

// HTML 转义（防止用户输入被当作标签解析）
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>"']/g, function (c) {
    switch (c) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return c;
    }
  });
}

// 显示提示消息
function showToast(message, type = 'info') {
  // 尝试查找 toast 元素
  let toast = document.getElementById('toast');
  
  // 如果不存在，创建一个
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  
  toast.textContent = message;
  toast.className = 'toast ' + type;
  toast.style.display = 'block';
  
  // 3秒后自动隐藏
  setTimeout(() => {
    toast.style.display = 'none';
  }, 3000);
}

// 格式化日期
function formatDate(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
}

// 计算年龄
function calculateAge(birthDate, deathDate = null) {
  if (!birthDate) return '';
  
  const birth = new Date(birthDate);
  const end = deathDate ? new Date(deathDate) : new Date();
  const age = end.getFullYear() - birth.getFullYear();
  
  return age >= 0 ? age + '岁' : '';
}

// 生成唯一的ID
function generateId() {
  return Date.now() + Math.random().toString(36).substr(2, 9);
}

// ============ 导航栏逻辑 ============

// 初始化导航栏
function initNavigation() {
  // 获取当前页面名称
  const currentPage = getCurrentPageName();
  
  // 高亮当前页面的导航项
  const navLinks = document.querySelectorAll('.navbar-nav a');
  navLinks.forEach(link => {
    const page = link.getAttribute('data-page');
    if (page === currentPage) {
      link.classList.add('active');
    } else {
      link.classList.remove('active');
    }
  });
  
  // 汉堡菜单
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const navLinksContainer = document.getElementById('navLinks');
  
  if (hamburgerBtn && navLinksContainer) {
    hamburgerBtn.addEventListener('click', () => {
      hamburgerBtn.classList.toggle('active');
      navLinksContainer.classList.toggle('open');
    });
    
    // 点击导航链接后关闭菜单
    navLinksContainer.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        hamburgerBtn.classList.remove('active');
        navLinksContainer.classList.remove('open');
      });
    });
  }
}

// 页面名 → 文件名 的已知映射（用于文件名反查）
const KNOWN_PAGES = {
  'index.html': 'dashboard',
  'members.html': 'members',
  'tree.html': 'tree',
  'lineage.html': 'lineage',
  'memorial.html': 'memorial',
  'messages.html': 'messages',
  'mottos.html': 'mottos',
  'notices.html': 'notices',
  'stats.html': 'stats',
  'settings.html': 'settings',
};

// 获取当前页面名称
function getCurrentPageName() {
  // 1. 先按文件名反查（最可靠，不依赖 DOM 状态）
  const path = window.location.pathname;
  const fileName = path.split('/').pop();
  if (fileName && KNOWN_PAGES[fileName]) return KNOWN_PAGES[fileName];
  if (!fileName || fileName === '' || fileName === 'index.html') return 'dashboard';

  // 2. 回退：取导航栏中标记为 active 的链接
  const activeLink = document.querySelector('.navbar-nav a.active[data-page]');
  if (activeLink) return activeLink.getAttribute('data-page');

  // 3. 兜底
  return fileName.replace('.html', '');
}

// ============ 弹窗逻辑 ============

// 关闭弹窗
function closeModal() {
  const modalOverlay = document.getElementById('modalOverlay');
  if (modalOverlay) {
    modalOverlay.style.display = 'none';
  }
}

// 显示弹窗
function showModal(title, content) {
  const modalOverlay = document.getElementById('modalOverlay');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');
  
  if (modalOverlay && modalTitle && modalBody) {
    modalTitle.textContent = title;
    modalBody.innerHTML = content;
    modalOverlay.style.display = 'flex';
  }
}

// ============ 管理员登录弹窗（各页面通用） ============

const ADMIN_LOGIN_HTML = `
<div class="modal-overlay" id="adminLoginOverlay" style="display:none;">
  <div class="modal" style="max-width:420px;">
    <div class="modal-header">
      <div class="modal-title">🔑 管理员登录</div>
      <button class="modal-close" id="btnCloseAdminLogin">&times;</button>
    </div>
    <div class="modal-body">
      <p style="font-size:0.82rem;color:var(--text-muted);margin:0 0 14px;line-height:1.7;">
        登录后可在成员管理中直接编辑并保存，修改会通过 NAS 写入服务提交到 GitHub
        （GitHub Token 保存在服务端，不会下发到浏览器）。
      </p>
      <div class="form-group">
        <label class="form-label">管理员账号</label>
        <input type="text" id="adminLoginUser" class="form-control" autocomplete="username" placeholder="请输入管理员账号">
      </div>
      <div class="form-group">
        <label class="form-label">密码</label>
        <input type="password" id="adminLoginPass" class="form-control" autocomplete="current-password" placeholder="请输入密码">
      </div>
      <div id="adminLoginMsg" style="font-size:0.82rem;margin-top:6px;min-height:1.2em;"></div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-outline" id="btnAdminApiSettings" style="margin-right:auto;">⚙️ 服务地址</button>
      <button class="btn btn-primary" id="btnAdminLogin">登录</button>
    </div>
  </div>
</div>`;

function ensureAdminLoginModal() {
  if (document.getElementById('adminLoginOverlay')) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = ADMIN_LOGIN_HTML;
  document.body.appendChild(wrap.firstElementChild);

  const overlay = document.getElementById('adminLoginOverlay');
  const close = () => { overlay.style.display = 'none'; };
  document.getElementById('btnCloseAdminLogin').addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

  document.getElementById('btnAdminApiSettings').addEventListener('click', () => {
    close();
    promptApiSettings();
  });

  document.getElementById('btnAdminLogin').addEventListener('click', async () => {
    const user = document.getElementById('adminLoginUser').value.trim();
    const pass = document.getElementById('adminLoginPass').value;
    const msg = document.getElementById('adminLoginMsg');
    if (!user || !pass) { msg.innerHTML = '<span style="color:var(--danger);">请输入账号和密码</span>'; return; }
    msg.innerHTML = '<span style="color:var(--text-muted);">登录中…</span>';
    const r = await Admin.login(user, pass);
    if (r.ok) {
      msg.innerHTML = '<span style="color:var(--success);">✅ 登录成功</span>';
      setTimeout(() => { close(); location.reload(); }, 500);
    } else {
      const err = (r.data && r.data.error) || '登录失败';
      msg.innerHTML = '<span style="color:var(--danger);">' + escapeHtml(err) + '</span>';
    }
  });

  // 回车提交
  document.getElementById('adminLoginPass').addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('btnAdminLogin').click();
  });
}

function promptApiSettings() {
  const cur = (typeof Admin !== 'undefined') ? Admin.getApiBase() : '';
  const input = prompt('写入服务地址（NAS 上的 li-family-api）', cur);
  if (input === null) return;
  if (typeof Admin !== 'undefined') Admin.setApiBase(input.trim());
  Admin.status().then(r => {
    showToast(r.ok ? '✅ 服务地址已保存并连接成功' : '⚠️ 已保存，但连接失败：' + ((r.data && r.data.error) || ''), r.ok ? 'success' : 'error');
  });
}

function openAdminLogin() {
  ensureAdminLoginModal();
  const overlay = document.getElementById('adminLoginOverlay');
  overlay.style.display = 'flex';
  const u = document.getElementById('adminLoginUser');
  u.value = (typeof Admin !== 'undefined' && Admin.getUser()) || '';
  document.getElementById('adminLoginPass').value = '';
  document.getElementById('adminLoginMsg').innerHTML = '';
  setTimeout(() => u.focus(), 60);
}

/* 导航栏右上角的登录状态按钮 */
function ensureAdminNavButton() {
  if (typeof Admin === 'undefined') return;
  const nav = document.getElementById('navLinks');
  if (!nav) return;
  if (document.getElementById('adminNavItem')) { updateAdminNavButton(); return; }

  const li = document.createElement('li');
  li.id = 'adminNavItem';
  li.innerHTML = '<a href="javascript:void(0)" id="adminNavBtn" title="管理员登录">🔑 管理</a>';
  nav.appendChild(li);

  document.getElementById('adminNavBtn').addEventListener('click', () => {
    if (Admin.isLoggedIn()) {
      Admin.logout();
      showToast('已退出管理员登录');
      setTimeout(() => location.reload(), 400);
    } else {
      openAdminLogin();
    }
  });
  updateAdminNavButton();
}

function updateAdminNavButton() {
  const btn = document.getElementById('adminNavBtn');
  if (!btn || typeof Admin === 'undefined') return;
  if (Admin.isLoggedIn()) {
    const u = Admin.getUser() || '';
    btn.innerHTML = '👤 ' + escapeHtml(u);
    btn.title = '管理员已登录（点击退出）';
    btn.style.color = 'var(--gold-dark)';
  } else {
    btn.innerHTML = '🔑 管理';
    btn.title = '管理员登录';
    btn.style.color = '';
  }
}

// ============ 页面初始化 ============

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
  initNavigation();

  // 点击弹窗背景关闭弹窗
  const modalOverlay = document.getElementById('modalOverlay');
  if (modalOverlay) {
    modalOverlay.addEventListener('click', (e) => {
      if (e.target === modalOverlay) {
        closeModal();
      }
    });
  }

  // 管理员相关
  if (typeof Admin !== 'undefined') {
    ensureAdminLoginModal();
    ensureAdminNavButton();
    document.addEventListener('admin:change', updateAdminNavButton);
  }
});
