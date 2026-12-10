/* ==========================================
   李氏家谱 - 数据层（GitHub API 模式）
   通过 GitHub API 读写仓库中的 JSON 数据

   设计要点：
   1. 主键 id 统一为「数字」，字符串 id 会在排序 / 宽松比较中出乱子
   2. settings 是键值表 [{key, value}]，按 key 读写，UPSERT 语义
   3. 保存走「去抖 + 串行队列」，避免连续操作触发多次 commit
   4. getTreeData 支持多根（多个始祖分支不再丢失）
   ========================================== */

const DB = (() => {

  /* 所有数据表（顺序即导出顺序） */
  const TABLES = ['members', 'messages', 'mottos', 'notices', 'lifeEvents', 'photos', 'logs', 'settings'];

  let _cache = null;
  let _loaded = false;
  let _saving = false;
  let _readOnly = false;
  let _saveTimer = null;
  let _savePromise = null;

  /* ========== 工具 ========== */

  /* 宽松 id 比较：兼容 数字 / 字符串 两种形态 */
  function sameId(a, b) {
    if (a === null || a === undefined || b === null || b === undefined) return false;
    return String(a) === String(b);
  }

  /* 取 id 数值（用于排序 / 生成新 id） */
  function idNum(v) {
    const n = parseInt(v, 10);
    return isNaN(n) ? 0 : n;
  }

  /* ========== 初始化 ========== */
  /* 数据来源优先级：
     ① 已配置 GitHub Token → 走 API，可读可写（当前登录者拥有仓库权限）
     ② 未配置 → 回退读取同目录的静态 data/family.json（只读模式）
        该文件随仓库一起分发到 GitHub Pages / NAS，访客无需任何配置即可浏览
     */
  async function open() {
    if (_loaded) return _cache;

    if (!GitHubAPI.isConfigured()) {
      // 只读模式：读取静态数据副本
      try {
        const data = await loadStaticData();
        _cache = normalize(data);
        _loaded = true;
        _readOnly = true;
        console.log('ℹ️ 未配置 GitHub 仓库，已进入只读模式（读取静态数据副本）');
        return _cache;
      } catch (e) {
        _cache = _emptyData();
        throw new Error('请先配置 GitHub 仓库信息（点击右上角 ⚙️ 设置）；' +
          '若为只读浏览，请确认 data/family.json 可访问');
      }
    }

    try {
      const data = await GitHubAPI.loadData();
      _cache = normalize(data);
      _readOnly = false;
    } catch (e) {
      console.error('❌ 无法从 GitHub 加载数据:', e);
      // API 失败时同样回退到静态副本，保证「至少能看」
      try {
        const data = await loadStaticData();
        _cache = normalize(data);
        _readOnly = true;
        console.warn('⚠️ GitHub API 不可用，已回退到静态数据副本（只读）');
        _loaded = true;
        return _cache;
      } catch (e2) {
        _cache = _emptyData();
        throw e;
      }
    }
    _loaded = true;
    return _cache;
  }

  /* 读取随站点分发的静态数据副本（相对路径，兼容 GitHub Pages 子路径部署） */
  async function loadStaticData() {
    const url = 'data/family.json';
    const resp = await fetch(url, { cache: 'no-cache' });
    if (!resp.ok) throw new Error('静态数据副本不可用（HTTP ' + resp.status + '）');
    const text = await resp.text();
    if (!text || !text.trim()) throw new Error('静态数据副本为空');
    return JSON.parse(text);
  }

  /* 是否处于只读模式（未配置仓库，无法写回） */
  function isReadOnly() {
    return _readOnly;
  }

  function _emptyData() {
    const d = {};
    TABLES.forEach(t => { d[t] = []; });
    return d;
  }

  /* 规范化：补齐缺失表、清洗脏数据 */
  function normalize(data) {
    const d = _emptyData();
    if (!data || typeof data !== 'object') return d;

    // 普通表
    ['members', 'messages', 'mottos', 'notices', 'lifeEvents', 'photos', 'logs'].forEach(t => {
      if (Array.isArray(data[t])) d[t] = data[t];
    });

    // settings：兼容「数组 [{key,value}]」与「对象 {k:v}」两种历史格式，统一为数组
    if (Array.isArray(data.settings)) {
      const seen = new Set();
      const list = [];
      data.settings.forEach(s => {
        if (!s || !s.key) return;
        // 同 key 去重，保留最后一条（后写入的即最新）
        const idx = list.findIndex(x => x.key === s.key);
        if (idx >= 0) list[idx] = s;
        else list.push({ key: s.key, value: s.value });
      });
      d.settings = list;
    } else if (data.settings && typeof data.settings === 'object') {
      d.settings = Object.keys(data.settings).map(k => ({ key: k, value: data.settings[k] }));
    }

    // 成员 id 规范化：全部转为数字，保持相对顺序
    if (d.members.length) {
      const maxId = d.members.reduce((m, x) => Math.max(m, idNum(x.id)), 0);
      d.members.forEach((x, i) => {
        const n = idNum(x.id);
        x.id = n > 0 ? n : maxId + i + 1;
        // 性别归一：兼容 '男'/'女'/'m'/'f' 等历史写法
        if (x.gender === '男' || x.gender === 'm' || x.gender === 'M' || x.gender === 1) x.gender = 'male';
        else if (x.gender === '女' || x.gender === 'f' || x.gender === 'F' || x.gender === 0) x.gender = 'female';
        else if (x.gender !== 'male' && x.gender !== 'female') x.gender = 'male';
      });
    }

    return d;
  }

  /* ========== 保存（去抖 + 串行） ========== */
  function _scheduleSave() {
    if (_saveTimer) clearTimeout(_saveTimer);
    _saveTimer = setTimeout(() => {
      _saveTimer = null;
      _save().catch(e => console.error('❌ 保存失败:', e));
    }, 600);
  }

  async function _save() {
    // 管理员已登录 → 走 NAS 写入代理（GitHub Token 留在服务端）
    if (typeof Admin !== 'undefined' && Admin.isLoggedIn && Admin.isLoggedIn()) {
      if (_savePromise) {
        await _savePromise;
        return _save();
      }
      _saving = true;
      _savePromise = Admin.save(_cache)
        .then(r => {
          if (!r.ok) throw new Error(r.data && r.data.error ? r.data.error : '保存失败');
          console.log('✅ 数据已通过管理员通道保存到 GitHub');
          return r;
        })
        .catch(e => { console.error('❌ 保存失败:', e); throw e; })
        .finally(() => { _saving = false; _savePromise = null; });
      return _savePromise;
    }

    if (_readOnly) {
      console.warn('ℹ️ 只读模式：未配置 GitHub 仓库，改动仅保存在当前浏览器内存中，不会写回服务器');
      return;
    }
    if (_savePromise) {
      // 已有保存在进行，等待其完成后再执行一次（合并期间的多次变更）
      await _savePromise;
      return _save();
    }
    _saving = true;
    _savePromise = GitHubAPI.saveData(_cache)
      .then(() => { console.log('✅ 数据已保存到 GitHub'); })
      .catch(e => { console.error('❌ 保存失败:', e); throw e; })
      .finally(() => {
        _saving = false;
        _savePromise = null;
      });
    return _savePromise;
  }

  /* 立即落盘（导出 / 重置等需要确认落地的场景） */
  async function flush() {
    if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
    await _save();
  }

  /* ========== 成员操作 ========== */
  async function getAll(table) {
    const data = await open();
    return data[table] || [];
  }

  async function getById(table, id) {
    const items = await getAll(table);
    return items.find(item => sameId(item.id, id)) || null;
  }

  async function add(table, item) {
    const data = await open();
    if (!data[table]) data[table] = [];
    if (!item.id) {
      const maxId = data[table].reduce((m, x) => Math.max(m, idNum(x.id)), 0);
      item.id = maxId + 1;
    }
    item.createdAt = item.createdAt || new Date().toISOString();
    item.updatedAt = item.createdAt;
    data[table].push(item);
    _cache = data;
    _scheduleSave();
    return item;
  }

  async function update(table, id, updates) {
    const data = await open();
    const idx = (data[table] || []).findIndex(item => sameId(item.id, id));
    if (idx === -1) throw new Error('记录不存在');
    updates.updatedAt = new Date().toISOString();
    Object.assign(data[table][idx], updates);
    _cache = data;
    _scheduleSave();
    return data[table][idx];
  }

  async function remove(table, id) {
    const data = await open();
    data[table] = (data[table] || []).filter(item => !sameId(item.id, id));
    _cache = data;
    _scheduleSave();
  }

  /* 条件查询（值宽松比较） */
  async function find(table, where) {
    const items = await getAll(table);
    return items.filter(item => {
      return Object.entries(where).every(([k, v]) => {
        if (k === 'id') return sameId(item[k], v);
        return item[k] === v;
      });
    });
  }

  /* ========== 键值设置 ========== */
  async function getSetting(key) {
    const items = await getAll('settings');
    const row = items.find(s => s.key === key);
    return row ? row.value : null;
  }

  async function setSetting(key, value) {
    const data = await open();
    if (!Array.isArray(data.settings)) data.settings = [];
    const idx = data.settings.findIndex(s => s.key === key);
    if (idx >= 0) {
      data.settings[idx].value = value;
      data.settings[idx].updatedAt = new Date().toISOString();
    } else {
      data.settings.push({ key, value, createdAt: new Date().toISOString() });
    }
    _cache = data;
    _scheduleSave();
    return value;
  }

  /* ========== 家族树数据 ========== */
  async function getTreeData() {
    const members = await getAll('members');
    if (!members.length) return { roots: [] };

    // 1. 建立成员映射
    const map = {};
    members.forEach(m => { map[m.id] = { ...m, children: [], spouses: [] }; });

    // 2. 父子关系：优先挂父亲，其次母亲；同一个人只挂一次
    const hasParent = new Set();
    members.forEach(m => {
      const self = map[m.id];
      if (m.father_id && map[m.father_id] && !hasParent.has(m.id)) {
        map[m.father_id].children.push(self);
        hasParent.add(m.id);
      } else if (m.mother_id && map[m.mother_id] && !hasParent.has(m.id)) {
        map[m.mother_id].children.push(self);
        hasParent.add(m.id);
      }
    });

    // 3. 配偶关系（双向补齐，保证配偶框两侧都有）
    const spouseLink = new Map(); // id -> Set(配偶id)
    const addSpouse = (a, b) => {
      if (!map[a] || !map[b] || sameId(a, b)) return;
      if (!spouseLink.has(a)) spouseLink.set(a, new Set());
      if (!spouseLink.has(b)) spouseLink.set(b, new Set());
      spouseLink.get(a).add(b);
      spouseLink.get(b).add(a);
    };
    members.forEach(m => {
      const ids = [];
      if (Array.isArray(m.spouse_ids)) ids.push(...m.spouse_ids);
      if (m.spouse_id) ids.push(m.spouse_id);
      ids.forEach(sid => addSpouse(m.id, sid));
    });
    spouseLink.forEach((set, mid) => {
      set.forEach(sid => {
        if (!map[mid].spouses.some(s => sameId(s.id, sid))) {
          map[mid].spouses.push(map[sid]);
        }
      });
    });

    // 4. 计算「家族连通分量」
    //    父子边 + 配偶边构成无向图，用并查集求分量。
    //    每个分量选一个代表作为树根，保证任何成员都不会因为
    //    「既是配偶又无父母」而被判定为非根而丢失整支后代。
    const uf = new Map();
    const ufFind = x => {
      if (!uf.has(x)) { uf.set(x, x); return x; }
      let r = x;
      while (uf.get(r) !== r) r = uf.get(r);
      let cur = x;
      while (uf.get(cur) !== cur) { const next = uf.get(cur); uf.set(cur, r); cur = next; }
      return r;
    };
    const ufUnion = (a, b) => {
      const ra = ufFind(a), rb = ufFind(b);
      if (ra !== rb) uf.set(ra, rb);
    };

    members.forEach(m => {
      if (m.father_id && map[m.father_id]) ufUnion(m.id, m.father_id);
      if (m.mother_id && map[m.mother_id]) ufUnion(m.id, m.mother_id);
    });
    spouseLink.forEach((set, mid) => set.forEach(sid => ufUnion(mid, sid)));

    // 按分量归组
    const components = new Map();
    members.forEach(m => {
      const r = ufFind(m.id);
      if (!components.has(r)) components.set(r, []);
      components.get(r).push(m);
    });

    // 每个分量选一个根：优先「无父母」者，其次世代最小、生年最早
    const roots = [];
    components.forEach(list => {
      const candidates = list.filter(m => !hasParent.has(m.id));
      const pool = candidates.length ? candidates : list;
      pool.sort((a, b) => {
        const ga = idNum(a.generation) || 999;
        const gb = idNum(b.generation) || 999;
        if (ga !== gb) return ga - gb;
        const ba = a.birth_date || '9999';
        const bb = b.birth_date || '9999';
        if (ba !== bb) return ba.localeCompare(bb);
        return idNum(a.id) - idNum(b.id);
      });
      roots.push(map[pool[0].id]);
    });

    // 5. 节点传播：从根向下确定「谁渲染为独立节点」及其子女归属
    //    关键规则：
    //    · 嫁入/入赘一方没有自己的节点，只出现在配偶栏
    //    · 夫妻的子女挂在「夫妻共同所在的节点」下，否则该支后代会整体丢失
    const childIndex = new Map(); // parentId -> [childId]
    const addChild = (pid, cid) => {
      if (!pid || !map[pid]) return;
      if (!childIndex.has(pid)) childIndex.set(pid, []);
      const arr = childIndex.get(pid);
      if (!arr.some(c => sameId(c, cid))) arr.push(cid);
    };
    members.forEach(m => {
      addChild(m.father_id, m.id);
      addChild(m.mother_id, m.id);
    });

    const isNode = new Set();
    const anchorOf = new Map();
    const queue = [];
    roots.forEach(r => { isNode.add(r.id); queue.push(r.id); });

    while (queue.length) {
      const nid = queue.shift();
      const anchor = map[nid];

      // 候选子女：自身子女 + 配偶的子女（夫妻共有子女）
      const candidates = new Map(); // childId -> 归属节点
      (childIndex.get(nid) || []).forEach(cid => { if (!candidates.has(cid)) candidates.set(cid, nid); });
      (anchor.spouses || []).forEach(sp => {
        (childIndex.get(sp.id) || []).forEach(cid => { if (!candidates.has(cid)) candidates.set(cid, nid); });
      });

      candidates.forEach((anchorId, cid) => {
        if (isNode.has(cid)) return;
        const child = map[cid];
        // 父系优先：若父亲本身也是节点，则该子女归父亲那一支处理
        if (child.father_id && isNode.has(child.father_id) && !sameId(child.father_id, anchorId)) return;
        isNode.add(cid);
        anchorOf.set(cid, anchorId);
        queue.push(cid);
      });
    }

    // 6. 重建 children：按最终归属挂载
    Object.keys(map).forEach(k => { map[k].children = []; });
    anchorOf.forEach((anchorId, cid) => {
      map[anchorId].children.push(map[cid]);
    });

    // 6.1 收集「作为配偶栏展示」的成员（其子女已挂到夫妻节点下）
    const shownAsSpouse = new Set();
    Object.keys(map).forEach(k => {
      map[k].spouses.forEach(s => shownAsSpouse.add(s.id));
    });

    // 6.2 兜底：既非节点、也不在配偶栏的成员（父母均不在树上）→ 各自成为独立根
    const orphanRoots = members.filter(m => !isNode.has(m.id) && !shownAsSpouse.has(m.id));
    orphanRoots.forEach(m => {
      isNode.add(m.id);
      roots.push(map[m.id]);
      (childIndex.get(m.id) || []).forEach(cid => {
        if (!isNode.has(cid)) { isNode.add(cid); anchorOf.set(cid, m.id); map[m.id].children.push(map[cid]); }
      });
    });

    // 7. 配偶栏：排除本身已有独立节点的成员，避免重复展示
    Object.keys(map).forEach(k => {
      map[k].spouses = map[k].spouses.filter(s => !isNode.has(s.id));
    });

    // 8. 多个根 → 按世代/出生年排序，作为并列的始祖分支保留
    roots.sort((a, b) => {
      const ga = idNum(a.generation) || 999;
      const gb = idNum(b.generation) || 999;
      if (ga !== gb) return ga - gb;
      const ya = a.birth_date ? parseInt(String(a.birth_date).slice(0, 4), 10) : 9999;
      const yb = b.birth_date ? parseInt(String(b.birth_date).slice(0, 4), 10) : 9999;
      return (ya || 9999) - (yb || 9999) || idNum(a.id) - idNum(b.id);
    });

    return { roots, members: map };
  }

  /* ========== 统计 ========== */
  async function getStats() {
    const members = await getAll('members');
    const total = members.length;
    const male = members.filter(m => m.gender === 'male').length;
    const female = members.filter(m => m.gender === 'female').length;
    const alive = members.filter(m => !m.death_date).length;
    const deceased = total - alive;

    // 世代跨度
    const gens = members.map(m => idNum(m.generation)).filter(g => g > 0);
    const maxGen = gens.length ? Math.max(...gens) : 0;
    const minGen = gens.length ? Math.min(...gens) : 0;

    // 平均年龄（已故者用享年，在世者用当前年龄）
    let ageSum = 0, ageCount = 0;
    members.forEach(m => {
      if (!m.birth_date) return;
      const start = new Date(m.birth_date);
      const end = m.death_date ? new Date(m.death_date) : new Date();
      let y = end.getFullYear() - start.getFullYear();
      const m2 = end.getMonth() - start.getMonth();
      if (m2 < 0 || (m2 === 0 && end.getDate() < start.getDate())) y--;
      if (y >= 0) { ageSum += y; ageCount++; }
    });

    // 最长在世 / 已故
    let longest = null;
    members.forEach(m => {
      if (!m.birth_date) return;
      const end = m.death_date ? new Date(m.death_date) : new Date();
      const y = end.getFullYear() - new Date(m.birth_date).getFullYear();
      if (y >= 0 && (!longest || y > longest.age)) longest = { member: m, age: y };
    });

    return {
      total, male, female, alive, deceased,
      maxGen, minGen,
      genCount: maxGen - minGen + 1,
      avgAge: ageCount ? Math.round(ageSum / ageCount) : 0,
      avgAgeCount: ageCount,
      longest,
    };
  }

  /* 按世代分组的分布 */
  async function getGenerationDistribution() {
    const members = await getAll('members');
    const map = {};
    members.forEach(m => {
      const g = idNum(m.generation) || 0;
      if (!g) return;
      if (!map[g]) map[g] = { generation: g, total: 0, male: 0, female: 0, alive: 0, deceased: 0 };
      map[g].total++;
      if (m.gender === 'male') map[g].male++;
      else if (m.gender === 'female') map[g].female++;
      if (m.death_date) map[g].deceased++; else map[g].alive++;
    });
    return Object.values(map).sort((a, b) => a.generation - b.generation);
  }

  /* ========== 成员关联数据 ========== */
  async function getLifeEvents(memberId) {
    const events = await getAll('lifeEvents');
    return events.filter(e => sameId(e.member_id, memberId))
      .sort((a, b) => String(a.event_date || '').localeCompare(String(b.event_date || '')));
  }

  async function getPhotos(memberId) {
    const photos = await getAll('photos');
    return photos.filter(p => sameId(p.member_id, memberId));
  }

  async function getMessages(memberId) {
    const messages = await getAll('messages');
    if (memberId) return messages.filter(m => sameId(m.member_id, memberId));
    return messages;
  }

  /* ========== 操作日志（落库） ========== */
  async function log(action, detail) {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] ${action}: ${detail}`);
    try {
      const data = await open();
      if (!Array.isArray(data.logs)) data.logs = [];
      const maxId = data.logs.reduce((m, x) => Math.max(m, idNum(x.id)), 0);
      data.logs.unshift({
        id: maxId + 1,
        action,
        detail: String(detail == null ? '' : detail),
        timestamp,
      });
      // 只保留最近 200 条
      if (data.logs.length > 200) data.logs.length = 200;
      _cache = data;
      _scheduleSave();
    } catch (e) { /* 日志失败不阻塞主流程 */ }
  }

  async function clearLogs() {
    const data = await open();
    data.logs = [];
    _cache = data;
    await flush();
  }

  /* ========== 备份 / 恢复 ========== */
  async function exportAll() {
    return await open();
  }

  async function importAll(data) {
    _cache = normalize(data);
    _loaded = true;
    await flush();
    return _cache;
  }

  /* 清空指定表（批量，一次落盘） */
  async function deleteAll(table) {
    const data = await open();
    data[table] = [];
    _cache = data;
  }

  async function resetAll() {
    const data = await open();
    TABLES.forEach(t => { data[t] = []; });
    _cache = data;
    await flush();
  }

  /* ========== 兼容方法（app.js 依赖这些命名） ========== */

  /* 有 id 则更新，无 id 则新增 */
  async function put(table, item) {
    if (item.id !== undefined && item.id !== null && item.id !== '') {
      return await update(table, item.id, item);
    }
    return await add(table, item);
  }

  async function get(table, id) {
    return await getById(table, id);
  }

  async function del(table, id) {
    return await remove(table, id);
  }

  /* 兼容旧调用：settings 表按 key 查 */
  async function getSettingRow(key) {
    const items = await getAll('settings');
    return items.find(s => s.key === key) || null;
  }

  /* 祭奠堂状态（存于 settings 表） */
  async function getMemorialState() {
    const v = await getSetting('memorial_state');
    if (v && typeof v === 'object') return v;
    return { candleLit: 0, incenseLit: 0, wineLit: 0, offeringLit: 0, totalCandles: 0, totalIncense: 0, totalWine: 0, totalOfferings: 0 };
  }

  async function saveMemorialState(state) {
    return await setSetting('memorial_state', state);
  }

  return {
    TABLES,
    sameId, idNum,
    open, getAll, getById, add, update, remove: del, delete: del, find, put, get,
    getSetting, setSetting, getSettingRow,
    getTreeData, getStats, getGenerationDistribution,
    getLifeEvents, getPhotos, getMessages,
    log, clearLogs,
    exportAll, importAll, deleteAll, resetAll,
    getMemorialState, saveMemorialState,
    flush,
    isReadOnly,
  };
})();
