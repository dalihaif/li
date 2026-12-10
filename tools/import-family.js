#!/usr/bin/env node
/**
 * 李氏家谱 - 数据导入与自动纠错工具
 *
 * 用法：
 *   node tools/import-family.js <输入.json> [现有数据.json] [输出.json]
 *
 * 处理内容：
 *   1. 字段名 camelCase → snake_case
 *   2. ID：字符串 "M_xxx" → 数字；已存在的成员沿用原 ID，避免引用断裂
 *   3. 性别值归一（男/女/male/female → male/female）
 *   4. 日期格式修正（19975-01-01 → 1975-01-01 等）
 *   5. 关系引用重映射（父/母/配 → 新 ID）
 *   6. 配偶关系双向补齐（spouse_ids）
 *   7. 世代一致性校验与修正
 *   8. 排行术语纠正（无父无母的始祖不应标「长子/次子」）
 *   9. 家训 / 公告 / 日志 合并与格式转换
 *   10. 补齐缺失数据表
 */

const fs = require('fs');
const path = require('path');

/** 源文件字段名（camelCase）→ 目标字段名（snake_case） */
const RENAME_MAP = {
  birthOrder: 'birth_order',
  birthDate: 'birth_date',
  deathDate: 'death_date',
  fatherId: 'father_id',
  motherId: 'mother_id',
  spouseId: 'spouse_id',
};

/** 取源字段值（按源字段名读取） */
function s_(m, srcKey) { return m[srcKey]; }
/** 目标字段名 */
function t_(srcKey) { return RENAME_MAP[srcKey] || srcKey; }

const GENDER_MAP = {
  'male': 'male', 'm': 'male', 'M': 'male', '男': 'male', '1': 'male', 1: 'male', 'true': 'male',
  'female': 'female', 'f': 'female', 'F': 'female', '女': 'female', '0': 'female', 0: 'female', 'false': 'female',
};

/* 排行术语：仅在「既无父也无母」时才有误（始祖无兄弟排行） */
const RANK_TERMS = ['长子', '次子', '三子', '四子', '五子', '六子', '长女', '次女', '三女', '四女', '独子', '独女'];

const report = {
  members: { read: 0, matched: 0, added: 0 },
  fixes: [],
  warnings: [],
};

function log(kind, msg) {
  report[kind].push(msg);
  console.log(`  [${kind}] ${msg}`);
}

/* ============ 日期修正 ============ */
/* 返回 {date, badYear}：date 为合法日期或 null；badYear 为待推断的错误年份数字 */
function fixDate(raw, ctx) {
  if (!raw) return { date: null, badYear: null };
  const s = String(raw).trim();
  if (!s) return { date: null, badYear: null };

  // 标准格式
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { date: s, badYear: null };

  // 年份位数异常：19975-01-01 → 年份待推断
  let m = s.match(/^(\d{5})-(\d{2})-(\d{2})$/);
  if (m) {
    log('warnings', `年份位数异常：「${ctx}」${s}（稍后结合家族关系推断正确年份）`);
    return { date: null, badYear: m[1], md: `${m[2]}-${m[3]}` };
  }

  // 斜杠格式 2026/6/1 → 2026-06-01
  m = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (m) {
    const out = `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
    log('fixes', `日期分隔符：「${ctx}」${s} → ${out}`);
    return { date: out, badYear: null };
  }

  // 只有年份
  m = s.match(/^(\d{4})$/);
  if (m) {
    log('fixes', `日期精度不足：「${ctx}」${s} → ${m[1]}-01-01`);
    return { date: `${m[1]}-01-01`, badYear: null };
  }

  log('warnings', `无法解析的日期：「${ctx}」${s}（已置空）`);
  return { date: null, badYear: null };
}

/* 由错误年份推断正确年份：枚举「删掉一位」的所有候选，再用家族关系打分 */
function inferYear(badYear, md, ctxInfo) {
  const digits = String(badYear);
  const nowYear = new Date().getFullYear();
  const candidates = new Set();
  for (let i = 0; i < digits.length; i++) {
    const y = parseInt(digits.slice(0, i) + digits.slice(i + 1), 10);
    if (y >= 1850 && y <= nowYear) candidates.add(y);
  }
  if (!candidates.size) return null;

  const scored = [...candidates].map(y => {
    let score = 0;
    // 与父/母年龄差合理（15~45 岁）
    const parentYear = ctxInfo.parentYear;
    if (parentYear) {
      const gap = y - parentYear;
      if (gap < 12) score += 100;        // 明显过早
      else if (gap > 55) score += 60;    // 明显过晚
      else if (gap >= 18 && gap <= 40) score -= 20; // 最合理区间
    }
    // 与兄弟姐妹的排行一致性
    // 长子应早于所有弟妹：若候选年份晚于最小弟妹年份 → 矛盾，重罚
    if (ctxInfo.youngerSiblingYear && y > ctxInfo.youngerSiblingYear) score += 200;
    // 次子等应晚于长子：若候选年份早于长子年份 → 矛盾，重罚
    if (ctxInfo.olderSiblingYear && y < ctxInfo.olderSiblingYear) score += 200;
    return { y, score };
  });

  scored.sort((a, b) => a.score - b.score);
  const best = scored[0];
  const alt = scored[1];
  const out = `${best.y}-${md}`;
  const ambiguous = alt && best.score === alt.score;
  log('fixes', `年份推断：「${ctxInfo.name}」${badYear} → ${out}` +
    (ambiguous ? `（候选 ${candidates.size} 个，存在歧义，已选最优）` : ''));
  return { date: out, ambiguous };
}

/* ============ 性别归一 ============ */
function fixGender(raw, ctx) {
  if (raw === undefined || raw === null || raw === '') return 'male';
  const key = typeof raw === 'string' ? raw.trim() : raw;
  if (GENDER_MAP[key] !== undefined) {
    const out = GENDER_MAP[key];
    if (out !== raw) log('fixes', `性别值归一：「${ctx}」${JSON.stringify(raw)} → ${out}`);
    return out;
  }
  log('warnings', `未知性别值：「${ctx}」${JSON.stringify(raw)}（按男性处理）`);
  return 'male';
}

/* ============ 读取输入 ============ */
const inputFile = process.argv[2];
if (!inputFile) {
  console.error('用法：node tools/import-family.js <输入.json> [现有数据.json] [输出.json]');
  process.exit(1);
}
const currentFile = process.argv[3] || path.join(__dirname, '..', 'data', 'family.json');
const outputFile = process.argv[4] || path.join(__dirname, '..', 'data', 'family.json');

console.log('▶ 读取输入文件…');
const raw = JSON.parse(fs.readFileSync(inputFile, 'utf8'));
const current = fs.existsSync(currentFile)
  ? JSON.parse(fs.readFileSync(currentFile, 'utf8'))
  : { members: [] };

const srcMembers = Array.isArray(raw.members) ? raw.members : [];
report.members.read = srcMembers.length;
console.log(`  源成员 ${srcMembers.length} 人；现有数据 ${(current.members || []).length} 人`);

/* ============ 1. 匹配现有成员 ============ */
/* 两级匹配：
   ① 精确：姓名 + 世代 + 出生日期
   ② 兜底：姓名 + 世代（仅当该组合在源与现有数据中都唯一时使用，
      用于应对源文件出生日期本身有误、需推断后才能对齐的情况） */
const existingByKey = new Map();
const existingByNameGen = new Map();
(current.members || []).forEach(m => {
  existingByKey.set(`${m.name}|${m.generation}|${m.birth_date || ''}`, m);
  const ng = `${m.name}|${m.generation}`;
  if (!existingByNameGen.has(ng)) existingByNameGen.set(ng, []);
  existingByNameGen.get(ng).push(m);
});

// 源文件中「姓名+世代」是否唯一
const srcNameGenCount = new Map();
srcMembers.forEach(m => {
  const ng = `${m.name}|${m.generation}`;
  srcNameGenCount.set(ng, (srcNameGenCount.get(ng) || 0) + 1);
});

/* ============ 2. 建立 ID 映射 ============ */
const idMap = new Map();           // 旧字符串 ID → 新数字 ID
const maxExistingId = (current.members || []).reduce((mx, m) => Math.max(mx, parseInt(m.id, 10) || 0), 0);
let nextId = maxExistingId + 1;

const usedExistingIds = new Set();
const staged = [];
srcMembers.forEach(m => {
  const birthInfo = fixDate(s_(m, 'birthDate'), `${m.name}·出生`);
  const birth = birthInfo.date;

  let exist = existingByKey.get(`${m.name}|${m.generation}|${birth || ''}`);

  // 兜底匹配：出生日期缺失或异常时，用「姓名 + 世代」唯一匹配
  if (!exist) {
    const ng = `${m.name}|${m.generation}`;
    const pool = existingByNameGen.get(ng);
    if (pool && pool.length === 1 && srcNameGenCount.get(ng) === 1 && !usedExistingIds.has(pool[0].id)) {
      exist = pool[0];
      log('fixes', `按「姓名+世代」兜底匹配：${m.name}（第${m.generation}代）→ 沿用 id ${exist.id}`);
    }
  }
  if (exist) usedExistingIds.add(exist.id);

  let newId;
  if (exist) {
    newId = parseInt(exist.id, 10);
    report.members.matched++;
  } else {
    newId = nextId++;
    report.members.added++;
  }
  idMap.set(m.id, newId);
  staged.push({ src: m, newId, birth, birthInfo, exist });
});

/* ============ 3. 转换成员 ============ */
const members = staged.map(({ src: m, newId, birth, birthInfo, exist }) => {
  const deathInfo = fixDate(s_(m, 'deathDate'), `${m.name}·逝世`);
  const death = deathInfo.date;
  const gender = fixGender(m.gender, m.name);

  const remap = v => {
    if (!v) return null;
    return idMap.has(v) ? idMap.get(v) : null;
  };

  const out = {
    id: newId,
    name: String(m.name || '').trim(),
    gender,
    generation: parseInt(m.generation, 10) || 1,
    birth_order: String(s_(m, 'birthOrder') || '').trim(),
    ethnicity: String(m.ethnicity || '').trim(),
    birth_date: birth,
    death_date: death,
    education: String(m.education || '').trim(),
    career: String(m.career || '').trim(),
    phone: String(m.phone || '').trim(),
    address: String(m.address || '').trim(),
    bio: String(m.bio || '').trim(),
    father_id: remap(s_(m, 'fatherId')),
    mother_id: remap(s_(m, 'motherId')),
    spouse_id: remap(s_(m, 'spouseId')),
    spouse_ids: null,
    courtesy_name: '',
    art_name: '',
    ancestral_home: '',
    generation_poem: '',
    burial_site: '',
    avatar: null,
    _badYear: birthInfo.badYear ? { raw: birthInfo.badYear, md: birthInfo.md } : null,
  };

  // 沿用现有数据中的补充字段（若源文件缺失）
  if (exist) {
    ['courtesy_name', 'art_name', 'ancestral_home', 'generation_poem', 'burial_site', 'avatar']
      .forEach(f => { if (exist[f]) out[f] = exist[f]; });
  }

  // 修正：生日晚于卒日
  if (out.birth_date && out.death_date && out.death_date < out.birth_date) {
    log('fixes', `生卒倒置：「${out.name}」生 ${out.birth_date} 卒 ${out.death_date} → 清空卒日`);
    out.death_date = null;
  }

  return out;
});

const memberById = new Map(members.map(m => [m.id, m]));

/* ============ 4. 配偶双向补齐 ============ */
const spouseMap = new Map();
members.forEach(m => {
  if (m.spouse_id) {
    if (!spouseMap.has(m.id)) spouseMap.set(m.id, new Set());
    if (!spouseMap.has(m.spouse_id)) spouseMap.set(m.spouse_id, new Set());
    spouseMap.get(m.id).add(m.spouse_id);
    spouseMap.get(m.spouse_id).add(m.id);
  }
});
let spouseFixed = 0;
spouseMap.forEach((set, mid) => {
  const list = [...set];
  const m = memberById.get(mid);
  if (!m) return;
  m.spouse_ids = list;
  if (!m.spouse_id) m.spouse_id = list[0] || null;
  if (list.length > 1) spouseFixed++;
});
if (spouseFixed) log('fixes', `配偶多配偶/单向回指补齐：${spouseFixed} 人`);

/* ============ 4.5 年份推断（结合父母/兄弟姐妹） ============ */
{
  const needFix = members.filter(m => m._badYear);
  needFix.forEach(m => {
    const parent = m.father_id ? memberById.get(m.father_id) : (m.mother_id ? memberById.get(m.mother_id) : null);
    const parentYear = parent && parent.birth_date ? parseInt(parent.birth_date.slice(0, 4), 10) : null;

    // 找同父同母的兄弟姐妹，按出生年排序
    const sibs = members.filter(o =>
      o.id !== m.id &&
      ((m.father_id && o.father_id === m.father_id) || (m.mother_id && o.mother_id === m.mother_id)) &&
      o.birth_date
    ).sort((a, b) => a.birth_date.localeCompare(b.birth_date));

    // 长子/长女 → 应早于所有弟妹；次子等 → 应晚于长子
    let olderSiblingYear = null, youngerSiblingYear = null;
    const order = (m.birth_order || '').trim();
    if (order === '长子' || order === '长女') {
      youngerSiblingYear = sibs.length ? parseInt(sibs[sibs.length - 1].birth_date.slice(0, 4), 10) : null;
    } else if (order) {
      const first = sibs.find(s => s.birth_order === '长子' || s.birth_order === '长女');
      olderSiblingYear = first ? parseInt(first.birth_date.slice(0, 4), 10) : null;
    }

    const r = inferYear(m._badYear.raw, m._badYear.md, {
      name: m.name, parentYear, olderSiblingYear, youngerSiblingYear,
    });
    if (r) {
      m.birth_date = r.date;
      if (r.ambiguous) log('warnings', `「${m.name}」的出生年份为推断值，请人工复核`);
    } else {
      log('warnings', `「${m.name}」无法推断出生年份，已置空`);
    }
    delete m._badYear;
  });
}

/* ============ 5. 世代一致性校验 ============ */
let genFixed = 0;
members.forEach(m => {
  ['father_id', 'mother_id'].forEach(f => {
    const pid = m[f];
    if (!pid) return;
    const p = memberById.get(pid);
    if (!p) { m[f] = null; return; }
    if (m.generation - p.generation !== 1) {
      log('warnings', `世代不一致：「${m.name}」(第${m.generation}代) 的${f === 'father_id' ? '父' : '母'}「${p.name}」为第${p.generation}代`);
      genFixed++;
    }
  });
});
if (!genFixed) console.log('  ✅ 世代关系全部自洽（子代 = 父代 + 1）');

/* ============ 6. 排行术语纠正 ============ */
members.forEach(m => {
  const noParents = !m.father_id && !m.mother_id;
  if (noParents && RANK_TERMS.includes(m.birth_order)) {
    log('fixes', `排行术语纠正：始祖「${m.name}」不应标「${m.birth_order}」→ 已清空`);
    m.birth_order = '';
  }
});

/* ============ 7. 家训 / 公告 合并 ============ */
function mergeTextTable(table, titleKey) {
  const out = [];
  const seen = new Set();
  let id = 1;

  // 先放现有的（保留 author / pinned / timestamp 等富字段）
  (current[table] || []).forEach(item => {
    const t = (item[titleKey] || '').trim();
    if (!t || seen.has(t)) return;
    seen.add(t);
    out.push({ ...item, id: id++ });
  });

  // 再补入源文件中独有的
  (raw[table] || []).forEach(item => {
    const t = (item[titleKey] || '').trim();
    if (!t || seen.has(t)) return;
    seen.add(t);
    const rec = { id: id++, title: t, content: item.content || '' };
    if (item.author) rec.author = item.author;
    if (item.timestamp) rec.timestamp = item.timestamp;
    if (item.pinned !== undefined) rec.pinned = !!item.pinned;
    if (item.type) rec.type = item.type;
    out.push(rec);
  });

  return out;
}

const mottos = mergeTextTable('mottos', 'title');
const notices = mergeTextTable('notices', 'title');

/* ============ 8. 日志转换 ============ */
const LOG_PATTERNS = [
  [/成功录入并初创了家族新成员：【(.+?)】。/, '添加成员'],
  [/系统对家族成员【(.+?)】的履历档案完成了更新。/, '更新成员'],
  [/向宗族内外发布了全新通告公告：【(.+?)】。/, '发布公告'],
  [/成功收录了一条新的家族家训：【(.+?)】。/, '添加家训'],
  [/成功导入外部全量JSON谱牒备份数据。/, '导入数据'],
  [/执行了全量JSON备份文件的本地目录导出。/, '导出备份'],
  [/成功初始化本地谱牒系统架构。/, '初始化系统'],
];

const logs = [];
let logId = 1;
(raw.logs || []).forEach(l => {
  const text = String(l.text || '').trim();
  if (!text) return;
  let action = '操作';
  let detail = text;
  for (const [re, act] of LOG_PATTERNS) {
    const m = text.match(re);
    if (m) {
      action = act;
      detail = m[1] || '';
      break;
    }
  }
  logs.push({ id: logId++, action, detail, timestamp: l.timestamp || '' });
});
// 现有的日志优先保留（若有）
(current.logs || []).forEach(l => logs.push({ id: logId++, ...l }));

/* ============ 9. 补齐缺失表 ============ */
const settings = Array.isArray(current.settings) ? current.settings : [];
const out = {
  members,
  messages: current.messages || [],
  mottos,
  notices,
  logs,
  lifeEvents: current.lifeEvents || [],
  photos: current.photos || [],
  settings,
};

/* ============ 10. 输出 ============ */
// 清理内部临时字段
out.members.forEach(m => { delete m._badYear; });

fs.writeFileSync(outputFile, JSON.stringify(out, null, 2), 'utf8');

console.log('\n▶ 导入完成');
console.log(`  成员：读取 ${report.members.read} → 沿用 ${report.members.matched} + 新增 ${report.members.added} = ${members.length}`);
console.log(`  家训 ${mottos.length} 条 · 公告 ${notices.length} 条 · 日志 ${logs.length} 条`);
console.log(`  自动纠正 ${report.fixes.length} 项 · 警告 ${report.warnings.length} 项`);
console.log(`  输出：${outputFile}`);

if (report.warnings.length) {
  console.log('\n  需人工确认的警告：');
  report.warnings.forEach(w => console.log('   ⚠️ ' + w));
}
