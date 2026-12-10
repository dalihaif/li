/* ==========================================
   李氏家谱 - 主应用逻辑
   页面路由 · CRUD · 数据加载 · UI 渲染
   ========================================== */

const App = {
  currentPage: 'dashboard',
  currentMember: null,
  selectedFatherId: null,
  selectedMotherId: null,
  selectedSpouseIds: [],
  _deleteId: null,
  _avatarData: null,
  _avatarBound: false,

  /* ========== 基础工具 ========== */

  showToast(msg, type) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast ' + (type || 'success');
    el.style.display = 'block';
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2500);
  },

  esc(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/[&<>"']/g, function (c) {
      switch (c) {
        case '&': return '&amp;';
        case '<': return '&lt;';
        case '>': return '&gt;';
        case '"': return '&quot;';
        case "'": return '&#39;';
      }
      return c;
    });
  },

  /* 兼容旧调用 */
  _esc(s) { return this.esc(s); },

  calcAge(birthDate, deathDate) {
    if (!birthDate) return '?';
    const start = new Date(birthDate);
    if (isNaN(start.getTime())) return '?';
    const end = deathDate ? new Date(deathDate) : new Date();
    let y = end.getFullYear() - start.getFullYear();
    const m = end.getMonth() - start.getMonth();
    if (m < 0 || (m === 0 && end.getDate() < start.getDate())) y--;
    return y >= 0 ? y : '?';
  },

  getAvatar(name) { return name ? String(name).charAt(0) : '?'; },
  genderLabel(g) { return g === 'female' ? '女' : '男'; },

  _fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  },

  compressImage(dataUrl, maxW, quality) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > maxW) { h = h * maxW / w; w = maxW; }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  },

  /* ========== 本地访问统计 ========== */
  /* 站点 PV/UV 已由 js/busuanzi.js 统一处理，这里只做兼容回填 */

  _initLocalStats() {
    try {
      const elPv = document.getElementById('localPv');
      const elUv = document.getElementById('localUv');
      if (elPv) elPv.textContent = document.getElementById('busuanzi_value_site_pv')?.textContent || '0';
      if (elUv) elUv.textContent = document.getElementById('busuanzi_value_site_uv')?.textContent || '0';
    } catch (e) { /* 静默失败 */ }
  },

  /* ========== 导航 ========== */

  navigateTo(pageId) {
    const pageMap = {
      'dashboard': 'index.html',
      'members': 'members.html',
      'tree': 'tree.html',
      'lineage': 'lineage.html',
      'memorial': 'memorial.html',
      'messages': 'messages.html',
      'mottos': 'mottos.html',
      'notices': 'notices.html',
      'stats': 'stats.html',
      'settings': 'settings.html',
    };
    window.location.href = pageMap[pageId] || 'index.html';
  },

  refreshAll() {
    this.loadDashboard();
    this.showToast('已刷新', 'info');
  },

  /* ========== Dashboard ========== */

  async loadDashboard() {
    try {
      const stats = await DB.getStats();
      const ids = ['statTotal', 'statMale', 'statFemale', 'statAlive', 'statDeceased'];
      const vals = [stats.total, stats.male, stats.female, stats.alive, stats.deceased];
      ids.forEach((id, i) => {
        const el = document.getElementById(id);
        if (el) el.textContent = vals[i];
      });

      // 扩展统计卡（世代数 / 平均年龄）
      const genEl = document.getElementById('statGenerations');
      if (genEl) genEl.textContent = stats.maxGen ? `${stats.minGen}–${stats.maxGen}代` : '—';
      const ageEl = document.getElementById('statAvgAge');
      if (ageEl) ageEl.textContent = stats.avgAge ? stats.avgAge + '岁' : '—';

      await this.loadRecentMembers();
      this._applyDataMode();
    } catch (e) {
      console.error('loadDashboard error:', e);
      this._showDataError(e);
    }

    try { await this.loadGenerationPoem(); } catch (e) { console.error('loadGenerationPoem error:', e); }
    try { await this.loadNoticesPreview(); } catch (e) { /* 公告预览可选 */ }
  },

  /* 数据加载失败提示（引导用户去设置仓库 / 检查 Token） */
  _showDataError(err) {
    let box = document.getElementById('dataErrorBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'dataErrorBox';
      box.className = 'data-error-box';
      const main = document.querySelector('.main-content') || document.body;
      if (main.firstChild) main.insertBefore(box, main.firstChild);
      else main.appendChild(box);
    }
    if (!box) return;
    const msg = (err && err.message) || '未知错误';

    // 只读模式：静态数据副本已成功读取，只是没有写回权限
    if (typeof DB !== 'undefined' && DB.isReadOnly && DB.isReadOnly()) {
      box.className = 'data-error-box data-info-box';
      box.innerHTML =
        '<div class="data-error-icon">👁️</div>' +
        '<div class="data-error-text">' +
        '<strong>只读浏览模式</strong>' +
        '<span>当前展示的是随站点分发的数据副本。配置 GitHub 仓库后即可在线编辑并保存。</span>' +
        '</div>' +
        '<button class="btn btn-primary btn-sm" onclick="App.navigateTo(\'settings\')">配置并编辑</button>';
      box.style.display = 'flex';
      return;
    }

    const notConfigured = /配置/.test(msg);
    box.className = 'data-error-box';
    box.innerHTML =
      '<div class="data-error-icon">⚠️</div>' +
      '<div class="data-error-text">' +
      '<strong>' + (notConfigured ? '尚未配置 GitHub 仓库' : '族谱数据加载失败') + '</strong>' +
      '<span>' + this.esc(msg) + '</span>' +
      '</div>' +
      '<button class="btn btn-primary btn-sm" onclick="App.navigateTo(\'settings\')">前往设置</button>';
    box.style.display = 'flex';
  },

  _hideDataError() {
    const box = document.getElementById('dataErrorBox');
    if (box) box.style.display = 'none';
  },

  /* 根据当前数据模式更新顶部提示条 */
  _applyDataMode() {
    const admin = typeof Admin !== 'undefined' && Admin.isLoggedIn && Admin.isLoggedIn();
    const readOnly = !admin && typeof DB !== 'undefined' && DB.isReadOnly && DB.isReadOnly();
    document.body.classList.toggle('readonly-mode', readOnly);
    document.body.classList.toggle('admin-logged-in', admin);
    if (!readOnly) { this._hideDataError(); return; }
    this._showDataError(new Error('只读模式'));
  },

  /* 首页公告速览 */
  async loadNoticesPreview() {
    const box = document.getElementById('noticePreview');
    if (!box) return;
    const notices = await DB.getAll('notices');
    if (!notices.length) {
      box.innerHTML = '<div style="font-size:0.82rem;color:var(--text-muted);">暂无公告</div>';
      return;
    }
    const pinned = notices.filter(n => n.pinned);
    const list = (pinned.length ? pinned : notices).slice(0, 3);
    box.innerHTML = list.map(n =>
      '<div class="notice-preview-item">' +
      '<span class="notice-preview-title">' + this.esc(n.title || '无标题') + '</span>' +
      '<span class="notice-preview-time">' + this._fmtDate(n.created_at || n.timestamp) + '</span>' +
      '</div>'
    ).join('');
  },

  /* 字辈诗 / 郡望 */
  async loadGenerationPoem() {
    try {
      const poem = await DB.getSetting('generation_poem');
      const home = await DB.getSetting('ancestral_home');
      this._generationPoem = poem || '';
      this._ancestralHome = home || '';

      const display = document.getElementById('generationPoemDisplay');
      if (display) {
        let html = '';
        if (home) html += '<div class="poem-home">郡望：' + this.esc(home) + '</div>';
        if (poem) {
          const chars = Array.from(String(poem));
          html += '<div class="poem-chars">';
          chars.forEach(ch => { html += '<span class="poem-char">' + this.esc(ch) + '</span>'; });
          html += '</div>';
          html += '<div class="poem-hint">共 ' + chars.length + ' 代字辈</div>';
        } else {
          html = '<div class="poem-empty">尚未设置字辈诗</div>';
        }
        display.innerHTML = html;
      }
    } catch (e) { /* 静默失败 */ }
  },

  async loadRecentMembers() {
    const container = document.getElementById('recentMembers');
    if (!container) return;
    try {
      const members = await DB.getAll('members');
      if (members.length === 0) {
        container.innerHTML = '<div class="empty-state"><div class="empty-icon">族</div>' +
          '<h4>家谱尚未记录</h4><p>点击上方按钮开始记录第一位先祖</p></div>';
        return;
      }
      // 按创建时间倒序（无 createdAt 时回退到 id）
      const sorted = members.slice().sort((a, b) => {
        const ta = a.createdAt || '';
        const tb = b.createdAt || '';
        if (ta && tb && ta !== tb) return tb.localeCompare(ta);
        return DB.idNum(b.id) - DB.idNum(a.id);
      }).slice(0, 6);

      container.innerHTML = sorted.map(m => this._memberCardHTML(m)).join('');
    } catch (e) { console.error('loadRecentMembers error:', e); }
  },

  /* 当前是否允许编辑：
     - 管理员已登录 → 允许（走 NAS 写入代理）
     - 已配置 GitHub Token → 允许（走 API）
     - 只读模式 → 不允许 */
  canEdit() {
    if (typeof Admin !== 'undefined' && Admin.isLoggedIn && Admin.isLoggedIn()) return true;
    if (typeof DB !== 'undefined' && DB.isReadOnly && DB.isReadOnly()) return false;
    return true;
  },

  /* 生成可安全嵌入双引号 HTML 属性的 JS 字符串字面量。
     注意：JSON.stringify 会产出 "xx"，直接拼进 onclick="..." 会让 HTML 解析器
     在内层引号处截断属性，导致点击失效（历史遗留 bug）。 */
  jsLit(v) {
    return '\'' + String(v).replace(/\\/g, '\\\\').replace(/'/g, '\\\'') + '\'';
  },

  /* 成员卡片（成员页 / 首页共用） */
  _memberCardHTML(m) {
    const gender = m.gender === 'female' ? 'female' : 'male';
    const genLabel = (m.generation || '?') + '代';
    const age = this.calcAge(m.birth_date, m.death_date);
    const ageStr = age !== '?' ? age + '岁' : '?';
    const id = this.jsLit(m.id);
    const editBtn = this.canEdit()
      ? '<button class="member-edit-btn" title="编辑此成员" onclick="event.stopPropagation();App.showMemberForm(' + id + ')">✏️</button>'
      : '';
    return '<div class="member-card" onclick="App.showMemberDetail(' + id + ')">' +
      '<div class="member-avatar ' + gender + '">' + this.esc(this.getAvatar(m.name)) + '</div>' +
      '<div class="member-info">' +
      '<div class="member-name">' + this.esc(m.name) + '</div>' +
      '<div class="member-meta">' + genLabel + ' · ' + ageStr + '</div>' +
      '<div class="member-tags">' +
      '<span class="tag ' + (gender === 'male' ? 'tag-male' : 'tag-female') + '">' + this.genderLabel(m.gender) + '</span>' +
      (m.death_date ? '<span class="tag tag-deceased">故</span>' : '') +
      (m.birth_order ? '<span class="tag tag-gold">' + this.esc(m.birth_order) + '</span>' : '') +
      '</div></div>' + editBtn + '</div>';
  },

  /* 成员页顶部：编辑模式提示 */
  updateEditModeHint() {
    const hint = document.getElementById('editModeHint');
    const tip = document.getElementById('editTip');
    const admin = typeof Admin !== 'undefined' && Admin.isLoggedIn && Admin.isLoggedIn();
    const editable = this.canEdit();

    if (hint) {
      if (admin) {
        hint.textContent = '👤 ' + (Admin.getUser() || '管理员') + ' · 可编辑';
        hint.className = 'edit-mode-hint on';
      } else if (editable) {
        hint.textContent = '✏️ 可编辑';
        hint.className = 'edit-mode-hint on';
      } else {
        hint.textContent = '👁️ 只读';
        hint.className = 'edit-mode-hint';
      }
    }
    if (tip) {
      tip.innerHTML = admin
        ? '已以管理员身份登录，修改会通过 NAS 写入服务保存到 GitHub'
        : (editable ? '点击卡片上的 ✏️ 可直接编辑成员' : '当前为只读模式，登录管理员后可编辑');
    }
  },

  /* ========== 成员列表 ========== */

  async loadMembers() {
    const container = document.getElementById('memberList');
    if (!container) return;
    try {
      const members = await DB.getAll('members');
      const searchVal = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
      const genderFilter = document.querySelector('#memberFilters [data-group="gender"].active')?.dataset?.value || 'all';
      const aliveFilter = document.querySelector('#memberFilters [data-group="alive"].active')?.dataset?.value || 'all';
      const genFilter = document.querySelector('#memberFilters [data-group="generation"].active')?.dataset?.value || 'all';

      let filtered = members.filter(m => {
        if (genderFilter !== 'all' && m.gender !== genderFilter) return false;
        if (aliveFilter === 'alive' && m.death_date) return false;
        if (aliveFilter === 'deceased' && !m.death_date) return false;
        if (genFilter !== 'all' && String(m.generation) !== genFilter) return false;
        if (searchVal) {
          const haystack = [
            m.name, m.address, m.bio, m.courtesy_name, m.art_name,
            m.ancestral_home, m.career, m.education, m.ethnicity, m.birth_order,
          ].filter(Boolean).join(' ').toLowerCase();
          if (!haystack.includes(searchVal)) return false;
        }
        return true;
      });

      filtered.sort((a, b) => {
        const ga = DB.idNum(a.generation) || 999;
        const gb = DB.idNum(b.generation) || 999;
        if (ga !== gb) return ga - gb;
        const ba = a.birth_date || '9999';
        const bb = b.birth_date || '9999';
        if (ba !== bb) return ba.localeCompare(bb);
        return DB.idNum(a.id) - DB.idNum(b.id);
      });

      const counter = document.getElementById('memberCount');
      if (counter) counter.textContent = filtered.length + ' 人';

      if (filtered.length === 0) {
        container.innerHTML = '<div class="empty-state"><div class="empty-icon">族</div>' +
          '<h4>没有匹配的成员</h4><p>请调整筛选条件或添加新成员</p></div>';
        return;
      }
      container.innerHTML = filtered.map(m => this._memberCardHTML(m)).join('');
    } catch (e) { console.error('loadMembers error:', e); }
  },

  /* 根据数据动态生成「世代」筛选按钮 */
  async buildGenerationFilter() {
    const box = document.getElementById('generationFilters');
    if (!box) return;
    try {
      const members = await DB.getAll('members');
      const gens = [...new Set(members.map(m => DB.idNum(m.generation)).filter(g => g > 0))]
        .sort((a, b) => a - b);
      box.innerHTML = '<button class="filter-btn active" data-group="generation" data-value="all">全部世代</button>' +
        gens.map(g => '<button class="filter-btn" data-group="generation" data-value="' + g + '">' + g + '代</button>').join('');
      // 新生成的按钮需要重新绑定
      box.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('#memberFilters .filter-btn[data-group="generation"]')
            .forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          App.loadMembers();
        });
      });
    } catch (e) { /* 静默失败 */ }
  },

  /* ========== 成员表单 ========== */

  async showMemberForm(id) {
    this.selectedFatherId = null;
    this.selectedMotherId = null;
    this.selectedSpouseIds = [];
    this._avatarData = null;

    const overlay = document.getElementById('modalOverlay');
    const title = document.getElementById('modalTitle');
    if (!overlay) return;

    // 隐藏详情弹窗，避免遮挡
    const detailOverlay = document.getElementById('detailModalOverlay');
    if (detailOverlay) detailOverlay.style.display = 'none';

    const setVal = (elId, val) => {
      const el = document.getElementById(elId);
      if (el) el.value = val === null || val === undefined ? '' : val;
    };

    const resetForm = () => {
      setVal('formId', '');
      setVal('formName', ''); setVal('formGender', 'male');
      setVal('formGeneration', ''); setVal('formBirthOrder', '');
      setVal('formEthnicity', '汉族'); setVal('formBirthDate', '');
      setVal('formDeathDate', ''); setVal('formEducation', '');
      setVal('formCareer', ''); setVal('formPhone', '');
      setVal('formAddress', ''); setVal('formBio', '');
      setVal('formCourtesyName', ''); setVal('formArtName', '');
      setVal('formAncestralHome', ''); setVal('formGenerationPoem', '');
      setVal('formBurialSite', '');
      const av = document.getElementById('avatarPreview');
      if (av) {
        av.className = 'member-avatar male';
        av.textContent = '?';
        av.style.backgroundImage = '';
      }
      this._avatarData = null;
    };

    if (id) {
      title.textContent = '编辑成员';
      try {
        const member = await DB.get('members', id);
        if (!member) { this.showToast('成员不存在', 'error'); return; }
        this.currentMember = member;
        setVal('formId', member.id);
        setVal('formName', member.name || '');
        setVal('formGender', member.gender || 'male');
        setVal('formGeneration', member.generation || '');
        setVal('formBirthOrder', member.birth_order || '');
        setVal('formEthnicity', member.ethnicity || '汉族');
        setVal('formBirthDate', member.birth_date || '');
        setVal('formDeathDate', member.death_date || '');
        setVal('formEducation', member.education || '');
        setVal('formCareer', member.career || '');
        setVal('formPhone', member.phone || '');
        setVal('formAddress', member.address || '');
        setVal('formBio', member.bio || '');
        setVal('formCourtesyName', member.courtesy_name || '');
        setVal('formArtName', member.art_name || '');
        setVal('formAncestralHome', member.ancestral_home || '');
        setVal('formGenerationPoem', member.generation_poem || '');
        setVal('formBurialSite', member.burial_site || '');

        this.selectedFatherId = member.father_id || null;
        this.selectedMotherId = member.mother_id || null;
        const spouses = [];
        if (Array.isArray(member.spouse_ids)) spouses.push(...member.spouse_ids);
        if (member.spouse_id && !spouses.some(s => DB.sameId(s, member.spouse_id))) spouses.push(member.spouse_id);
        this.selectedSpouseIds = spouses;

        const gender = member.gender === 'female' ? 'female' : 'male';
        const av = document.getElementById('avatarPreview');
        if (av) {
          av.className = 'member-avatar ' + gender;
          av.textContent = this.getAvatar(member.name);
          if (member.avatar) {
            av.style.backgroundImage = 'url(' + member.avatar + ')';
            av.style.backgroundSize = 'cover';
            av.style.backgroundPosition = 'center';
            av.textContent = '';
          } else {
            av.style.backgroundImage = '';
          }
        }
        this._avatarData = member.avatar || null;

        this.updateRelationLabel('father');
        this.updateRelationLabel('mother');
        this.updateRelationLabel('spouse');
      } catch (e) {
        this.showToast('加载成员失败', 'error');
        return;
      }
    } else {
      title.textContent = '添加成员';
      this.currentMember = null;
      resetForm();
      this.updateRelationLabel('father');
      this.updateRelationLabel('mother');
      this.updateRelationLabel('spouse');
    }
    overlay.style.display = 'flex';
  },

  async saveMember(e) {
    e.preventDefault();
    const name = (document.getElementById('formName')?.value || '').trim();
    if (!name) { this.showToast('姓名不能为空', 'error'); return; }

    const idRaw = document.getElementById('formId')?.value || '';
    const data = {
      name,
      gender: document.getElementById('formGender')?.value || 'male',
      generation: DB.idNum(document.getElementById('formGeneration')?.value) || 1,
      birth_order: document.getElementById('formBirthOrder')?.value || '',
      ethnicity: document.getElementById('formEthnicity')?.value || '',
      birth_date: document.getElementById('formBirthDate')?.value || null,
      death_date: document.getElementById('formDeathDate')?.value || null,
      education: document.getElementById('formEducation')?.value || '',
      career: document.getElementById('formCareer')?.value || '',
      phone: document.getElementById('formPhone')?.value || '',
      address: document.getElementById('formAddress')?.value || '',
      bio: document.getElementById('formBio')?.value || '',
      courtesy_name: document.getElementById('formCourtesyName')?.value || '',
      art_name: document.getElementById('formArtName')?.value || '',
      ancestral_home: document.getElementById('formAncestralHome')?.value || '',
      generation_poem: document.getElementById('formGenerationPoem')?.value || '',
      burial_site: document.getElementById('formBurialSite')?.value || '',
      father_id: this.selectedFatherId || null,
      mother_id: this.selectedMotherId || null,
      spouse_id: this.selectedSpouseIds[0] || null,
      spouse_ids: this.selectedSpouseIds.length ? this.selectedSpouseIds.slice() : null,
      avatar: this._avatarData || null,
    };

    /* ========== 数据校验 ========== */
    if (data.birth_date && data.death_date && data.birth_date > data.death_date) {
      this.showToast('出生日期不能晚于逝世日期', 'error');
      return;
    }
    if (idRaw) {
      const msg = await this._checkCircularRelation(idRaw, data.father_id, data.mother_id, this.selectedSpouseIds);
      if (msg) { this.showToast(msg, 'error'); return; }
    }
    // 配偶不能是父母
    for (const sid of this.selectedSpouseIds) {
      if (data.father_id && DB.sameId(sid, data.father_id)) { this.showToast('配偶不能同时是父亲', 'error'); return; }
      if (data.mother_id && DB.sameId(sid, data.mother_id)) { this.showToast('配偶不能同时是母亲', 'error'); return; }
    }
    /* ========== 验证结束 ========== */

    try {
      if (idRaw) {
        await DB.update('members', idRaw, data);
      } else {
        await DB.add('members', data);
      }
      // 配偶关系回写对方（保持双向一致）
      for (const sid of this.selectedSpouseIds) {
        const sp = await DB.get('members', sid);
        if (!sp) continue;
        const ids = Array.isArray(sp.spouse_ids) ? sp.spouse_ids.slice() : [];
        const targetId = idRaw || (await DB.get('members', name))?.id;
        if (targetId && !ids.some(x => DB.sameId(x, targetId))) ids.push(targetId);
        await DB.update('members', sid, {
          spouse_id: sp.spouse_id || (targetId ?? null),
          spouse_ids: ids.length ? ids : null,
        });
      }

      this.closeModal();
      this.showToast(idRaw ? '成员已更新' : '成员已添加', 'success');
      await DB.log(idRaw ? '更新成员' : '添加成员', name);
      await this.loadDashboard();
      await this.loadMembers();
      if (typeof FamilyTree !== 'undefined') FamilyTree.refresh();
      if (idRaw) { try { await this.showMemberDetail(idRaw); } catch (e) { } }
    } catch (e) {
      this.showToast('保存失败：' + (e.message || e), 'error');
      console.error('saveMember error:', e);
    }
  },

  /* 循环关系检查 */
  async _checkCircularRelation(memberId, fatherId, motherId, spouseIdList) {
    const spouseIds = spouseIdList || [];
    if (fatherId && DB.sameId(fatherId, memberId)) return '不能选择自己作为父亲';
    if (motherId && DB.sameId(motherId, memberId)) return '不能选择自己作为母亲';
    if (spouseIds.some(sid => DB.sameId(sid, memberId))) return '不能选择自己作为配偶';

    if (fatherId && await this._isDescendant(memberId, fatherId)) return '不能选择自己的后代作为父亲';
    if (motherId && await this._isDescendant(memberId, motherId)) return '不能选择自己的后代作为母亲';
    return null;
  },

  /* targetId 是否是 memberId 的后代 */
  async _isDescendant(memberId, targetId) {
    const allMembers = await DB.getAll('members');
    const visited = new Set();
    const queue = [memberId];
    while (queue.length > 0) {
      const currentId = queue.shift();
      if (DB.sameId(currentId, targetId)) return true;
      if (visited.has(String(currentId))) continue;
      visited.add(String(currentId));
      const children = allMembers.filter(m => DB.sameId(m.father_id, currentId) || DB.sameId(m.mother_id, currentId));
      children.forEach(c => queue.push(c.id));
    }
    return false;
  },

  closeModal() {
    const overlay = document.getElementById('modalOverlay');
    if (overlay) overlay.style.display = 'none';
    this.currentMember = null;
  },

  /* ========== 成员详情 ========== */

  async showMemberDetail(id) {
    window.currentDetailId = id;
    try {
      const member = await DB.get('members', id);
      if (!member) { this.showToast('成员不存在', 'error'); return; }
      this.currentMember = member;
      this._deleteId = member.id;

      const overlay = document.getElementById('detailModalOverlay');
      if (!overlay) return;
      overlay.style.display = 'flex';

      const gender = member.gender === 'female' ? 'female' : 'male';
      const av = document.getElementById('detailAvatar');
      if (av) {
        av.className = 'detail-avatar ' + gender;
        av.textContent = this.getAvatar(member.name);
        if (member.avatar) {
          av.style.backgroundImage = 'url(' + member.avatar + ')';
          av.style.backgroundSize = 'cover';
          av.style.backgroundPosition = 'center';
          av.textContent = '';
        } else {
          av.style.backgroundImage = '';
        }
      }

      const setTxt = (elId, val) => {
        const el = document.getElementById(elId);
        if (el) el.textContent = (val === null || val === undefined || val === '') ? '—' : val;
      };

      setTxt('detailName', member.name);
      const gTag = document.getElementById('detailGenderTag');
      if (gTag) {
        gTag.textContent = this.genderLabel(member.gender);
        gTag.className = 'tag ' + (gender === 'male' ? 'tag-male' : 'tag-female');
      }
      setTxt('detailGenerationTag', (member.generation || '?') + '代');
      const age = this.calcAge(member.birth_date, member.death_date);
      setTxt('detailAgeTag', age !== '?' ? age + '岁' : '?岁');
      setTxt('detailBirthDate', member.birth_date);
      setTxt('detailDeathDate', member.death_date);
      setTxt('detailBirthOrder', member.birth_order);
      setTxt('detailEthnicity', member.ethnicity);
      setTxt('detailEducation', member.education);
      setTxt('detailCareer', member.career);
      setTxt('detailPhone', member.phone);
      setTxt('detailAddress', member.address);
      setTxt('detailCourtesyName', member.courtesy_name);
      setTxt('detailArtName', member.art_name);
      setTxt('detailAncestralHome', member.ancestral_home);
      setTxt('detailGenerationPoem', member.generation_poem);
      setTxt('detailBurialSite', member.burial_site);
      const bio = document.getElementById('detailBio');
      if (bio) bio.textContent = member.bio || '—';

      /* 家族关系 */
      const relContainer = document.getElementById('detailRelations');
      let relHtml = '';
      const all = await DB.getAll('members');
      const nameOf = mid => {
        const m = all.find(x => DB.sameId(x.id, mid));
        return m ? m.name : null;
      };

      if (member.father_id) {
        const f = nameOf(member.father_id);
        if (f) relHtml += '<div class="relation-item"><span class="rel-label rel-male">父</span> ' + this.esc(f) + '</div>';
      }
      if (member.mother_id) {
        const m = nameOf(member.mother_id);
        if (m) relHtml += '<div class="relation-item"><span class="rel-label rel-female">母</span> ' + this.esc(m) + '</div>';
      }
      const spouseList = [];
      if (Array.isArray(member.spouse_ids)) spouseList.push(...member.spouse_ids);
      if (member.spouse_id) spouseList.push(member.spouse_id);
      const uniqSpouses = [];
      spouseList.forEach(sid => { if (!uniqSpouses.some(x => DB.sameId(x, sid))) uniqSpouses.push(sid); });
      uniqSpouses.forEach((sid, idx) => {
        const s = nameOf(sid);
        if (!s) return;
        const label = member.gender === 'male' ? '妻' : '夫';
        const suffix = idx > 0 ? '（继配）' : '';
        relHtml += '<div class="relation-item"><span class="rel-label rel-gold">' + label + '</span> ' + this.esc(s) + suffix + '</div>';
      });
      const children = all.filter(m => DB.sameId(m.father_id, member.id) || DB.sameId(m.mother_id, member.id));
      children.forEach(c => {
        relHtml += '<div class="relation-item"><span class="rel-label rel-cinnabar">子女</span> ' + this.esc(c.name) + '</div>';
      });
      if (relContainer) relContainer.innerHTML = relHtml || '<div style="font-size:0.85rem;color:var(--text-muted);">暂无记录</div>';

      /* 生平大事 */
      const evtContainer = document.getElementById('detailLifeEvents');
      if (evtContainer) {
        const events = await DB.getLifeEvents(member.id);
        evtContainer.innerHTML = events.length
          ? events.map(e =>
            '<div class="life-event-item">' +
            '<span class="life-event-date">' + this.esc(e.event_date || '') + '</span>' +
            '<span class="life-event-title">' + this.esc(e.title || '') + '</span>' +
            (e.description ? '<div class="life-event-desc">' + this.esc(e.description) + '</div>' : '') +
            '</div>').join('')
          : '<div style="font-size:0.85rem;color:var(--text-muted);">暂无记录</div>';
      }
    } catch (e) {
      console.error('showMemberDetail error:', e);
      this.showToast('加载失败', 'error');
    }
  },

  closeDetailModal() {
    const overlay = document.getElementById('detailModalOverlay');
    if (overlay) overlay.style.display = 'none';
    this.currentMember = null;
    this._deleteId = null;
  },

  async deleteCurrentMember() {
    const id = this._deleteId;
    if (!id) return;
    if (!confirm('确定要删除该成员吗？该操作不可撤销。')) return;
    try {
      const member = this.currentMember;

      // 级联删除关联数据
      for (const evt of await DB.getLifeEvents(id)) await DB.delete('lifeEvents', evt.id);
      for (const ph of await DB.getPhotos(id)) await DB.delete('photos', ph.id);
      for (const msg of await DB.getMessages(id)) await DB.delete('messages', msg.id);

      // 清理他人对此人的引用（父母 / 配偶）
      const all = await DB.getAll('members');
      for (const m of all) {
        if (DB.sameId(m.id, id)) continue;
        const patch = {};
        if (DB.sameId(m.father_id, id)) patch.father_id = null;
        if (DB.sameId(m.mother_id, id)) patch.mother_id = null;
        if (DB.sameId(m.spouse_id, id)) patch.spouse_id = null;
        if (Array.isArray(m.spouse_ids) && m.spouse_ids.some(s => DB.sameId(s, id))) {
          const rest = m.spouse_ids.filter(s => !DB.sameId(s, id));
          patch.spouse_ids = rest.length ? rest : null;
          if (patch.spouse_id && rest.some(s => DB.sameId(s, patch.spouse_id))) patch.spouse_id = rest[0];
        }
        if (Object.keys(patch).length) await DB.update('members', m.id, patch);
      }

      await DB.delete('members', id);
      this.closeDetailModal();
      this.showToast('已删除（含关联数据）', 'success');
      await DB.log('删除成员', member ? member.name : id);
      await this.loadDashboard();
      await this.loadMembers();
      if (typeof FamilyTree !== 'undefined') FamilyTree.refresh();
    } catch (e) {
      this.showToast('删除失败：' + (e.message || e), 'error');
      console.error('deleteCurrentMember error:', e);
    }
  },

  /* ========== 重置数据库 ========== */
  async resetDB() {
    if (!confirm('确定要重置数据库吗？这将清空所有数据，且不可恢复！')) return;
    if (!confirm('再次确认：清空所有族谱数据？')) return;
    try {
      this.showToast('正在重置数据库...', 'info');
      await DB.resetAll();
      this.showToast('数据库已重置，页面将刷新...', 'success');
      setTimeout(() => window.location.reload(), 1000);
    } catch (e) {
      this.showToast('重置失败: ' + e.message, 'error');
    }
  },

  /* ========== 关系选择器 ========== */

  async openRelationPicker(role) {
    const container = document.getElementById('relationPicker_' + role);
    if (!container) return;
    if (container.style.display !== 'none') { container.style.display = 'none'; return; }
    try {
      const members = await DB.getAll('members');
      const selfId = this.currentMember ? this.currentMember.id : null;

      const picked = role === 'spouse' ? this.selectedSpouseIds : [];
      let html = '<div class="relation-picker">';

      if (role === 'spouse') {
        html += '<div class="relation-picker-toolbar">' +
          '<button type="button" class="btn btn-ghost btn-sm" onclick="App.clearRelation(\'spouse\')">清空全部</button>' +
          '<span class="relation-picker-tip">可多选（支持二婚/继配）</span>' +
          '</div>';
      }

      const list = members.filter(m => !selfId || !DB.sameId(m.id, selfId));
      list.sort((a, b) => (DB.idNum(a.generation) || 999) - (DB.idNum(b.generation) || 999) || DB.idNum(a.id) - DB.idNum(b.id));

      html += list.map(m => {
        const checked = role === 'spouse' && picked.some(s => DB.sameId(s, m.id)) ? ' checked' : '';
        return '<div class="relation-picker-item" data-role="' + role + '" data-id="' + this.esc(String(m.id)) + '">' +
          '<label class="relation-picker-label">' +
          (role === 'spouse' ? '<input type="checkbox" class="relation-picker-check"' + checked + '> ' : '') +
          this.esc(m.name) +
          ' <span class="relation-picker-meta">(' + (m.generation || '?') + '代, ' + this.genderLabel(m.gender) + ')</span>' +
          '</label></div>';
      }).join('');

      html += '</div>';
      container.style.display = 'block';
      container.innerHTML = html;

      container.querySelectorAll('.relation-picker-item').forEach(el => {
        const commit = () => {
          const rid = el.dataset.id;
          if (role === 'father') this.selectedFatherId = rid;
          else if (role === 'mother') this.selectedMotherId = rid;
          else if (role === 'spouse') {
            const on = el.querySelector('.relation-picker-check')?.checked;
            if (on) {
              if (!this.selectedSpouseIds.some(s => DB.sameId(s, rid))) this.selectedSpouseIds.push(rid);
            } else {
              this.selectedSpouseIds = this.selectedSpouseIds.filter(s => !DB.sameId(s, rid));
            }
          }
          this.updateRelationLabel(role);
          if (role !== 'spouse') container.style.display = 'none';
        };
        el.addEventListener('click', ev => {
          if (ev.target.tagName === 'INPUT') { commit(); return; }
          commit();
        });
      });
    } catch (e) { console.error('openRelationPicker error:', e); }
  },

  async updateRelationLabel(role) {
    const label = document.getElementById(role + 'Label');
    if (!label) return;
    const none = '<span style="color:var(--text-muted);">未选择</span>';

    if (role === 'spouse') {
      if (!this.selectedSpouseIds.length) { label.innerHTML = none; return; }
      try {
        const all = await DB.getAll('members');
        const names = this.selectedSpouseIds.map(sid => {
          const m = all.find(x => DB.sameId(x.id, sid));
          return m ? m.name : null;
        }).filter(Boolean);
        label.innerHTML = names.length
          ? '<span style="color:var(--text-primary);font-weight:500;">' + this.esc(names.join('、')) + '</span>'
          : none;
      } catch (e) { label.innerHTML = none; }
      return;
    }

    const id = role === 'father' ? this.selectedFatherId : this.selectedMotherId;
    if (!id) { label.innerHTML = none; return; }
    try {
      const m = await DB.get('members', id);
      label.innerHTML = m
        ? '<span style="color:var(--text-primary);font-weight:500;">' + this.esc(m.name) + '</span>'
        : none;
    } catch (e) { label.innerHTML = none; }
  },

  clearRelation(role) {
    if (role === 'father') this.selectedFatherId = null;
    else if (role === 'mother') this.selectedMotherId = null;
    else if (role === 'spouse') this.selectedSpouseIds = [];
    this.updateRelationLabel(role);
  },

  /* 头像上传（只绑定一次，避免重复监听） */
  bindAvatarUpload() {
    if (this._avatarBound) return;
    const input = document.getElementById('avatarUpload');
    const preview = document.getElementById('avatarPreview');
    if (!input || !preview) return;
    this._avatarBound = true;
    input.addEventListener('change', () => {
      const file = input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async e => {
        const compressed = await this.compressImage(e.target.result, 200, 0.8);
        preview.style.backgroundImage = 'url(' + compressed + ')';
        preview.style.backgroundSize = 'cover';
        preview.style.backgroundPosition = 'center';
        preview.textContent = '';
        this._avatarData = compressed;
      };
      reader.readAsDataURL(file);
    });
  },

  /* ========== 祭奠堂（通用牌位列表） ========== */

  async loadMemorial() {
    const container = document.getElementById('ancestorTablets');
    if (!container) return;
    try {
      const members = await DB.getAll('members');
      const deceased = members.filter(m => m.death_date)
        .sort((a, b) => (DB.idNum(a.generation) || 1) - (DB.idNum(b.generation) || 1));
      if (deceased.length === 0) {
        container.innerHTML = '<div class="no-ancestors">暂无已故先祖记录，请先添加成员信息</div>';
        return;
      }
      container.innerHTML = deceased.map(m =>
        '<div class="tablet ' + (m.gender === 'female' ? 'tablet-female' : 'tablet-male') +
        '" onclick="App.showMemberDetail(' + this.jsLit(m.id) + ')">' +
        '<div class="tablet-name">' + this.esc(m.name) + '</div>' +
        '<div class="tablet-generation">' + (m.generation || '?') + '代嗣</div>' +
        '<div class="tablet-dates">' + (m.birth_date || '?') + ' — ' + (m.death_date || '?') + '</div>' +
        '<div class="tablet-actions">' +
        '<button class="tablet-btn" onclick="event.stopPropagation();App.showMemberDetail(' + this.jsLit(m.id) + ')">祭</button>' +
        '</div></div>').join('');
      if (typeof Effects !== 'undefined') {
        Effects.startCandleGlow();
        Effects.startEmberGlow();
      }
    } catch (e) { console.error('loadMemorial error:', e); }
  },

  /* ========== 留言 ========== */

  loadMessages() {
    const board = document.getElementById('messageBoard');
    if (!board) return;
    DB.getAll('messages').then(messages => {
      if (!messages || messages.length === 0) {
        board.innerHTML = '<div class="empty-state"><div class="empty-icon">言</div><h4>暂无留言</h4><p>写下对先祖的追思寄语</p></div>';
        return;
      }
      const sorted = messages.slice().sort((a, b) =>
        String(b.created_at || b.timestamp || '').localeCompare(String(a.created_at || a.timestamp || '')) ||
        DB.idNum(b.id) - DB.idNum(a.id));
      board.innerHTML = sorted.map(m =>
        '<div class="msg-item">' +
        '<div class="msg-item-head">' +
        '<strong class="msg-author">' + this.esc(m.author || '匿名') + '</strong>' +
        '<small class="msg-time">' + this._fmtDate(m.created_at || m.timestamp) + '</small>' +
        '</div>' +
        '<p class="msg-content">' + this.esc(m.content || '') + '</p>' +
        '<button class="btn btn-sm btn-danger msg-delete" onclick="App.deleteMsg(' + this.jsLit(m.id) + ')">删除</button>' +
        '</div>').join('');
    }).catch(e => console.error('loadMessages error:', e));
  },

  saveMessage(e) {
    e.preventDefault();
    const author = (document.getElementById('msgAuthor')?.value || '').trim();
    const content = (document.getElementById('msgContent')?.value || '').trim();
    if (!content) { this.showToast('请输入留言内容', 'warn'); return; }
    DB.add('messages', { author: author || '匿名', content, created_at: new Date().toISOString() })
      .then(async () => {
        this.showToast('留言已提交', 'success');
        const overlay = document.getElementById('messageModalOverlay');
        if (overlay) overlay.style.display = 'none';
        const form = document.getElementById('formMessage');
        if (form) form.reset();
        await DB.log('发布留言', author || '匿名');
        this.loadMessages();
      }).catch(e => this.showToast('提交失败: ' + e.message, 'error'));
  },

  deleteMsg(id) {
    if (!confirm('确定删除该留言？')) return;
    DB.delete('messages', id).then(async () => {
      this.showToast('留言已删除', 'success');
      await DB.log('删除留言', id);
      this.loadMessages();
    }).catch(e => this.showToast('删除失败: ' + e.message, 'error'));
  },

  /* ========== 家训 ========== */

  loadMottos() {
    const list = document.getElementById('mottoList');
    if (!list) return;
    DB.getAll('mottos').then(mottos => {
      if (!mottos || mottos.length === 0) {
        list.innerHTML = '<div class="empty-state"><div class="empty-icon">训</div><h4>暂无家训</h4><p>添加家族家训，传承优良家风</p></div>';
        return;
      }
      const sorted = mottos.slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || DB.idNum(a.id) - DB.idNum(b.id));
      list.innerHTML = sorted.map(m =>
        '<div class="text-list-item motto-item">' +
        '<div class="text-list-item-head">' +
        '<h3>' + this.esc(m.title || '无标题') + '</h3>' +
        '<div class="text-list-item-actions">' +
        '<button class="btn btn-sm btn-outline" onclick="App.editMotto(' + this.jsLit(m.id) + ')">编辑</button>' +
        '<button class="btn btn-sm btn-danger" onclick="App.deleteMotto(' + this.jsLit(m.id) + ')">删除</button>' +
        '</div></div>' +
        (m.author ? '<div class="meta">' + this.esc(m.author) + '</div>' : '') +
        '<div class="content">' + this.esc(m.content || '') + '</div>' +
        '</div>').join('');
    }).catch(e => console.error('loadMottos error:', e));
  },

  showMottoForm(id) {
    const overlay = document.getElementById('mottoModalOverlay');
    if (!overlay) return;
    const titleEl = document.getElementById('mottoModalTitle');
    const editId = document.getElementById('mottoEditId');
    const deleteBtn = document.getElementById('btnDeleteMotto');
    const form = document.getElementById('formMotto');
    if (form) form.reset();

    if (id) {
      titleEl.textContent = '编辑家训';
      if (deleteBtn) deleteBtn.style.display = 'inline-block';
      DB.get('mottos', id).then(m => {
        if (!m) return;
        editId.value = m.id;
        document.getElementById('mottoTitle').value = m.title || '';
        document.getElementById('mottoContent').value = m.content || '';
        const author = document.getElementById('mottoAuthor');
        if (author) author.value = m.author || '';
      });
    } else {
      titleEl.textContent = '添加家训';
      if (deleteBtn) deleteBtn.style.display = 'none';
      editId.value = '';
    }
    overlay.style.display = 'flex';
  },

  saveMotto(e) {
    e.preventDefault();
    const id = document.getElementById('mottoEditId')?.value || '';
    const title = (document.getElementById('mottoTitle')?.value || '').trim();
    const content = (document.getElementById('mottoContent')?.value || '').trim();
    const author = (document.getElementById('mottoAuthor')?.value || '').trim();
    if (!title && !content) { this.showToast('请输入内容', 'warn'); return; }
    const data = { title, content, author, updated_at: new Date().toISOString() };
    const p = id
      ? DB.update('mottos', id, data)
      : DB.add('mottos', { ...data, sort_order: Date.now(), created_at: new Date().toISOString() });
    p.then(async () => {
      this.showToast(id ? '家训已更新' : '家训已添加', 'success');
      const overlay = document.getElementById('mottoModalOverlay');
      if (overlay) overlay.style.display = 'none';
      await DB.log(id ? '更新家训' : '添加家训', title);
      this.loadMottos();
    }).catch(e => this.showToast('保存失败: ' + e.message, 'error'));
  },

  editMotto(id) { this.showMottoForm(id); },

  deleteMotto(id) {
    if (!confirm('确定删除该家训？')) return;
    DB.delete('mottos', id).then(async () => {
      this.showToast('家训已删除', 'success');
      const overlay = document.getElementById('mottoModalOverlay');
      if (overlay) overlay.style.display = 'none';
      await DB.log('删除家训', id);
      this.loadMottos();
    }).catch(e => this.showToast('删除失败: ' + e.message, 'error'));
  },

  /* ========== 公告 ========== */

  loadNotices() {
    const list = document.getElementById('noticeList');
    if (!list) return;
    DB.getAll('notices').then(notices => {
      if (!notices || notices.length === 0) {
        list.innerHTML = '<div class="empty-state"><div class="empty-icon">告</div><h4>暂无公告</h4><p>发布家族公告，通知家族成员</p></div>';
        return;
      }
      const sorted = notices.slice().sort((a, b) =>
        (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) ||
        String(b.created_at || b.timestamp || '').localeCompare(String(a.created_at || a.timestamp || '')) ||
        DB.idNum(b.id) - DB.idNum(a.id));
      list.innerHTML = sorted.map(n =>
        '<div class="text-list-item notice-item">' +
        '<div class="text-list-item-head">' +
        '<h3>' + (n.pinned ? '<span class="notice-pin">📌</span> ' : '') + this.esc(n.title || '无标题') + '</h3>' +
        '<small class="meta">' + this._fmtDate(n.created_at || n.timestamp) + '</small>' +
        '</div>' +
        '<div class="content">' + this.esc(n.content || '') + '</div>' +
        '<div class="text-list-item-actions">' +
        '<button class="btn btn-sm btn-outline" onclick="App.editNotice(' + this.jsLit(n.id) + ')">编辑</button>' +
        '<button class="btn btn-sm btn-danger" onclick="App.deleteNotice(' + this.jsLit(n.id) + ')">删除</button>' +
        '</div></div>').join('');
    }).catch(e => console.error('loadNotices error:', e));
  },

  showNoticeForm(id) {
    const overlay = document.getElementById('noticeModalOverlay');
    if (!overlay) return;
    const titleEl = document.getElementById('noticeModalTitle');
    const editId = document.getElementById('noticeEditId');
    const deleteBtn = document.getElementById('btnDeleteNotice');
    const form = document.getElementById('formNotice');
    if (form) form.reset();

    if (id) {
      titleEl.textContent = '编辑公告';
      if (deleteBtn) deleteBtn.style.display = 'inline-block';
      DB.get('notices', id).then(n => {
        if (!n) return;
        editId.value = n.id;
        document.getElementById('noticeTitle').value = n.title || '';
        document.getElementById('noticeContent').value = n.content || '';
        const pin = document.getElementById('noticePinned');
        if (pin) pin.checked = !!n.pinned;
      });
    } else {
      titleEl.textContent = '发布公告';
      if (deleteBtn) deleteBtn.style.display = 'none';
      editId.value = '';
    }
    overlay.style.display = 'flex';
  },

  saveNotice(e) {
    e.preventDefault();
    const id = document.getElementById('noticeEditId')?.value || '';
    const title = (document.getElementById('noticeTitle')?.value || '').trim();
    const content = (document.getElementById('noticeContent')?.value || '').trim();
    const pinned = document.getElementById('noticePinned')?.checked || false;
    if (!title && !content) { this.showToast('请输入内容', 'warn'); return; }
    const data = { title, content, pinned, updated_at: new Date().toISOString() };
    const p = id
      ? DB.update('notices', id, data)
      : DB.add('notices', { ...data, created_at: new Date().toISOString() });
    p.then(async () => {
      this.showToast(id ? '公告已更新' : '公告已发布', 'success');
      const overlay = document.getElementById('noticeModalOverlay');
      if (overlay) overlay.style.display = 'none';
      await DB.log(id ? '更新公告' : '发布公告', title);
      this.loadNotices();
    }).catch(e => this.showToast('发布失败: ' + e.message, 'error'));
  },

  editNotice(id) { this.showNoticeForm(id); },

  deleteNotice(id) {
    if (!confirm('确定删除该公告？')) return;
    DB.delete('notices', id).then(async () => {
      this.showToast('公告已删除', 'success');
      const overlay = document.getElementById('noticeModalOverlay');
      if (overlay) overlay.style.display = 'none';
      await DB.log('删除公告', id);
      this.loadNotices();
    }).catch(e => this.showToast('删除失败: ' + e.message, 'error'));
  },

  /* ========== 字辈诗编辑 ========== */

  async editGenerationPoem() {
    try {
      const poem = await DB.getSetting('generation_poem');
      const home = await DB.getSetting('ancestral_home');
      const poemInput = document.getElementById('generationPoemInput');
      const homeInput = document.getElementById('ancestralHomeInput');
      if (poemInput) poemInput.value = poem || '';
      if (homeInput) homeInput.value = home || '';
      const modal = document.getElementById('generationPoemModal');
      if (modal) modal.style.display = 'flex';
    } catch (e) { console.error('加载字辈诗失败', e); }
  },

  closeGenerationPoemModal() {
    const modal = document.getElementById('generationPoemModal');
    if (modal) modal.style.display = 'none';
  },

  async saveGenerationPoem() {
    const poem = (document.getElementById('generationPoemInput')?.value || '').trim();
    const home = (document.getElementById('ancestralHomeInput')?.value || '').trim();
    try {
      await DB.setSetting('generation_poem', poem);
      await DB.setSetting('ancestral_home', home);
      await DB.flush();
      this.closeGenerationPoemModal();
      this.showToast('字辈诗已保存', 'success');
      await DB.log('更新字辈诗', poem);
      await this.loadGenerationPoem();
    } catch (e) {
      this.showToast('保存失败: ' + e.message, 'error');
      console.error(e);
    }
  },

  /* ========== 数据导入导出 ========== */

  async exportData() {
    try {
      const data = await DB.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = '李氏家谱备份_' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      URL.revokeObjectURL(url);
      this.showToast('备份已导出', 'success');
    } catch (e) {
      this.showToast('导出失败: ' + e.message, 'error');
    }
  },

  async importData(file) {
    if (!file) return;
    if (!confirm('导入会覆盖服务器上的全部数据，确认继续？')) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      await DB.importAll(data);
      this.showToast('导入成功，正在刷新...', 'success');
      setTimeout(() => window.location.reload(), 800);
    } catch (e) {
      this.showToast('导入失败: ' + e.message, 'error');
    }
  },

  /* ========== 页面初始化 ========== */

  async _initPage() {
    const currentPage = getCurrentPageName();

    // 注入共享的成员详情弹窗（各页面统一）
    try { if (typeof DetailModal !== 'undefined') DetailModal.ensure(); } catch (e) { console.error('DetailModal ensure error:', e); }

    try { if (typeof Effects !== 'undefined') { await Effects.init(); Effects.startScrollUnfold(); } } catch (e) { }
    this._initLocalStats();
    this.bindAvatarUpload();

    const btnAdd = document.getElementById('btnAddMember');
    if (btnAdd) btnAdd.addEventListener('click', () => App.showMemberForm());

    const formMember = document.getElementById('formMember');
    if (formMember) formMember.addEventListener('submit', (e) => App.saveMember(e));

    const btnCancel = document.getElementById('btnCancelForm');
    if (btnCancel) btnCancel.addEventListener('click', () => App.closeModal());
    const btnClose = document.getElementById('btnCloseModal');
    if (btnClose) btnClose.addEventListener('click', () => App.closeModal());
    const btnCloseDetail = document.getElementById('btnCloseDetail');
    if (btnCloseDetail) btnCloseDetail.addEventListener('click', () => { const o = document.getElementById('detailModalOverlay'); if (o) o.style.display = 'none'; });

    const btnEditDetail = document.getElementById('btnEditDetail');
    if (btnEditDetail) btnEditDetail.addEventListener('click', () => { if (window.currentDetailId) App.showMemberForm(window.currentDetailId); });
    const btnEditFromDetail = document.getElementById('btnEditFromDetail');
    if (btnEditFromDetail) btnEditFromDetail.addEventListener('click', () => { if (window.currentDetailId) App.showMemberForm(window.currentDetailId); });

    const btnDeleteDetail = document.getElementById('btnDeleteDetail');
    if (btnDeleteDetail) btnDeleteDetail.addEventListener('click', () => App.deleteCurrentMember());

    const bindRelation = (pickId, clearId, role) => {
      const p = document.getElementById(pickId);
      if (p) p.addEventListener('click', () => App.openRelationPicker(role));
      const c = document.getElementById(clearId);
      if (c) c.addEventListener('click', () => App.clearRelation(role));
    };
    bindRelation('btnSelectFather', 'btnClearFather', 'father');
    bindRelation('btnSelectMother', 'btnClearMother', 'mother');
    bindRelation('btnSelectSpouse', 'btnClearSpouse', 'spouse');

    /* 留言 */
    const btnAddMsg = document.getElementById('btnAddMessage');
    if (btnAddMsg) btnAddMsg.addEventListener('click', () => { const o = document.getElementById('messageModalOverlay'); if (o) o.style.display = 'flex'; });
    const formMsg = document.getElementById('formMessage');
    if (formMsg) formMsg.addEventListener('submit', (e) => App.saveMessage(e));

    /* 家训 */
    const btnAddMotto = document.getElementById('btnAddMotto');
    if (btnAddMotto) btnAddMotto.addEventListener('click', () => App.showMottoForm());
    const formMotto = document.getElementById('formMotto');
    if (formMotto) formMotto.addEventListener('submit', (e) => App.saveMotto(e));
    const btnDelMotto = document.getElementById('btnDeleteMotto');
    if (btnDelMotto) btnDelMotto.addEventListener('click', () => { const id = document.getElementById('mottoEditId')?.value; if (id) App.deleteMotto(id); });

    /* 公告 */
    const btnAddNotice = document.getElementById('btnAddNotice');
    if (btnAddNotice) btnAddNotice.addEventListener('click', () => App.showNoticeForm());
    const formNotice = document.getElementById('formNotice');
    if (formNotice) formNotice.addEventListener('submit', (e) => App.saveNotice(e));
    const btnDelNotice = document.getElementById('btnDeleteNotice');
    if (btnDelNotice) btnDelNotice.addEventListener('click', () => { const id = document.getElementById('noticeEditId')?.value; if (id) App.deleteNotice(id); });

    /* 字辈诗 */
    const btnEditPoem = document.getElementById('btnEditGenerationPoem');
    if (btnEditPoem) btnEditPoem.addEventListener('click', () => App.editGenerationPoem());
    const btnClosePoem = document.getElementById('btnCloseGenerationPoem');
    if (btnClosePoem) btnClosePoem.addEventListener('click', () => App.closeGenerationPoemModal());
    const btnSavePoem = document.getElementById('btnSaveGenerationPoem');
    if (btnSavePoem) btnSavePoem.addEventListener('click', () => App.saveGenerationPoem());

    /* 首页导入 */
    const importFile = document.getElementById('importFile');
    if (importFile) importFile.addEventListener('change', (e) => { App.importData(e.target.files[0]); e.target.value = ''; });
    /* 成员页 */
    if (currentPage === 'members') {
      document.querySelectorAll('#memberFilters .filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const group = btn.dataset.group;
          document.querySelectorAll('#memberFilters .filter-btn[data-group="' + group + '"]')
            .forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          App.loadMembers();
        });
      });
      const searchInput = document.getElementById('searchInput');
      if (searchInput) searchInput.addEventListener('input', () => App.loadMembers());
      await App.buildGenerationFilter();
      await App.loadMembers();
    }

    if (currentPage === 'dashboard') await App.loadDashboard();
    if (currentPage === 'messages') App.loadMessages();
    if (currentPage === 'mottos') App.loadMottos();
    if (currentPage === 'notices') App.loadNotices();

    /* 统计页 */
    if (currentPage === 'stats') {
      const btnReset = document.getElementById('btnResetData');
      if (btnReset) btnReset.addEventListener('click', () => App.resetDB());
      const btnExport = document.getElementById('btnExportJSON');
      if (btnExport) btnExport.addEventListener('click', () => App.exportData());
      const btnClearLogs = document.getElementById('btnClearLogs');
      if (btnClearLogs) btnClearLogs.addEventListener('click', async () => {
        if (!confirm('确定清空操作日志？')) return;
        await DB.clearLogs();
        App.loadLogs();
        App.showToast('日志已清空', 'success');
      });
      await App.loadDashboard();
      await App.loadStatsCharts();
      await App.loadLogs();
    }

    /* 家族树 */
    if (currentPage === 'tree' && typeof FamilyTree !== 'undefined') {
      try {
        FamilyTree.init('treeContainer', (id) => { App.showMemberDetail(id); });
        FamilyTree.refresh();
        const bind = (id, fn) => { const b = document.getElementById(id); if (b) b.addEventListener('click', fn); };
        bind('treeExpandAll', () => FamilyTree.expandAll());
        bind('treeCollapseAll', () => FamilyTree.collapseAll());
        bind('treeZoomIn', () => FamilyTree.zoomIn());
        bind('treeZoomOut', () => FamilyTree.zoomOut());
        bind('treeFit', () => FamilyTree.fitToScreen());
      } catch (e) { console.error('FamilyTree init error:', e); }
    }

    /* 世系表 */
    if (currentPage === 'lineage' && typeof Lineage !== 'undefined') {
      try { await Lineage.init(); } catch (e) { console.error('Lineage init error:', e); }
    }

    /* 祭奠堂 */
    if (currentPage === 'memorial') {
      if (typeof Memorial !== 'undefined') {
        try { await Memorial.init(); } catch (e) { console.error('Memorial init error:', e); }
      }
      if (typeof Effects !== 'undefined') {
        try { Effects.startAll(); } catch (e) { }
      }
    }

    /* 顶部提示条：只读模式 / 数据加载失败（所有页面统一） */
    try { App._applyDataMode(); } catch (e) { /* 忽略 */ }

    /* 成员页：编辑模式提示 */
    try { App.updateEditModeHint(); } catch (e) { /* 忽略 */ }

    /* 管理员登录状态变化 → 刷新编辑入口 */
    document.addEventListener('admin:change', () => {
      try { App._applyDataMode(); } catch (e) { }
      try { App.updateEditModeHint(); } catch (e) { }
      if (currentPage === 'members') App.loadMembers();
      if (currentPage === 'dashboard') App.loadRecentMembers();
    });
  },

  /* ========== 统计图表 ========== */
  async loadStatsCharts() {
    if (typeof ChartKit === 'undefined') return;
    try {
      const dist = await DB.getGenerationDistribution();
      ChartKit.renderGenerationBar(document.getElementById('genBar'), dist);

      const stats = await DB.getStats();
      ChartKit.renderGenderDonut(document.getElementById('genderDonut'), stats.male, stats.female);
      ChartKit.renderAliveBar(document.getElementById('aliveBar'), stats.alive, stats.deceased);

      const ageCanvas = document.getElementById('ageBar');
      if (ageCanvas) {
        const members = await DB.getAll('members');
        const buckets = ChartKit.ageBuckets(members);
        ChartKit.renderAgeBar(ageCanvas, buckets);
      }
    } catch (e) { console.error('loadStatsCharts error:', e); }
  },

  /* ========== 操作日志 ========== */
  async loadLogs() {
    const box = document.getElementById('logList');
    if (!box) return;
    try {
      const logs = await DB.getAll('logs');
      if (!logs.length) {
        box.innerHTML = '<div style="font-size:0.82rem;color:var(--text-muted);padding:8px 0;">暂无操作日志</div>';
        return;
      }
      box.innerHTML = logs.map(l =>
        '<div class="log-item">' +
        '<span class="time">' + this._fmtDate(l.timestamp) + '</span>' +
        '<span class="action">' + this.esc(l.action || '') + '</span>' +
        '<span class="desc">' + this.esc(l.detail || '') + '</span>' +
        '</div>').join('');
    } catch (e) { console.error('loadLogs error:', e); }
  },
};

/* 页面加载完成后初始化 */
document.addEventListener('DOMContentLoaded', () => App._initPage());
