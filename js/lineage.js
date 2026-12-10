/* ==========================================
   李氏家谱 - 世系表
   按世代分行的宗谱表格，支持打印 / 导出
   ========================================== */

const Lineage = (() => {

  let members = [];

  async function init() {
    try {
      members = await DB.getAll('members');
    } catch (e) {
      console.error('Lineage: 加载成员失败', e);
      members = [];
    }
    render();
    bindEvents();
  }

  function bindEvents() {
    const btnPrint = document.getElementById('btnPrintLineage');
    if (btnPrint) btnPrint.addEventListener('click', () => window.print());

    const btnExport = document.getElementById('btnExportLineage');
    if (btnExport) btnExport.addEventListener('click', exportCSV);

    const btnExpand = document.getElementById('btnExpandLineage');
    if (btnExpand) btnExpand.addEventListener('click', () => {
      document.querySelectorAll('.lineage-collapse-btn').forEach(b => b.classList.add('collapsed'));
      render();
    });

    const search = document.getElementById('lineageSearch');
    if (search) search.addEventListener('input', () => render());
  }

  /* ========== 数据准备 ========== */

  function genOf(m) {
    const g = DB.idNum(m.generation);
    return g > 0 ? g : 0;
  }

  function buildRows() {
    const byGen = new Map();
    members.forEach(m => {
      const g = genOf(m);
      if (!byGen.has(g)) byGen.set(g, []);
      byGen.get(g).push(m);
    });

    // 每一代内按父亲 → 出生年排序；同父兄弟按出生年升序
    const rows = [];
    [...byGen.keys()].sort((a, b) => a - b).forEach(g => {
      const list = byGen.get(g).slice().sort((a, b) => {
        const fa = DB.idNum(a.father_id) || 0;
        const fb = DB.idNum(b.father_id) || 0;
        if (fa !== fb) return fa - fb;
        const ba = a.birth_date || '9999';
        const bb = b.birth_date || '9999';
        if (ba !== bb) return ba.localeCompare(bb);
        return DB.idNum(a.id) - DB.idNum(b.id);
      });
      rows.push({ generation: g, members: list });
    });
    return rows;
  }

  /* 某人的父亲（用于在表格里标注"某之子"） */
  function fatherNameOf(m) {
    if (!m.father_id) return null;
    const f = members.find(x => DB.sameId(x.id, m.father_id));
    return f ? f.name : null;
  }

  function spouseNamesOf(m) {
    const ids = [];
    if (Array.isArray(m.spouse_ids)) ids.push(...m.spouse_ids);
    if (m.spouse_id) ids.push(m.spouse_id);
    const uniq = [];
    ids.forEach(sid => { if (!uniq.some(x => DB.sameId(x, sid))) uniq.push(sid); });
    return uniq.map(sid => {
      const s = members.find(x => DB.sameId(x.id, sid));
      return s ? s.name : null;
    }).filter(Boolean);
  }

  function lifespanOf(m) {
    const birth = m.birth_date || '?';
    const death = m.death_date ? m.death_date : '';
    if (!death) return birth + ' —';
    return birth + ' — ' + death;
  }

  /* ========== 渲染 ========== */

  function render() {
    const tbody = document.getElementById('lineageBody');
    const summary = document.getElementById('lineageSummary');
    if (!tbody) return;

    const keyword = (document.getElementById('lineageSearch')?.value || '').trim().toLowerCase();
    const rows = buildRows();

    // 摘要
    if (summary) {
      const gens = rows.filter(r => r.generation > 0);
      summary.innerHTML =
        '<span class="lineage-stat"><b>' + members.length + '</b> 人</span>' +
        '<span class="lineage-stat"><b>' + gens.length + '</b> 个世代</span>' +
        '<span class="lineage-stat">始祖：<b>' +
        this_esc((members.find(m => genOf(m) === 1) || {}).name || '—') + '</b></span>';
    }

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="lineage-empty">暂无成员数据</td></tr>';
      return;
    }

    let html = '';
    rows.forEach(row => {
      const genLabel = row.generation > 0 ? '第 ' + row.generation + ' 世' : '世代未知';
      html += '<tr class="lineage-gen-row"><th colspan="6">' +
        '<span class="lineage-gen-label">' + genLabel + '</span>' +
        '<span class="lineage-gen-count">' + row.members.length + ' 人</span>' +
        '</th></tr>';

      row.members.forEach(m => {
        const keywordHit = !keyword ||
          [m.name, m.courtesy_name, m.art_name, m.birth_order, m.birth_date, m.death_date]
            .filter(Boolean).join(' ').toLowerCase().includes(keyword);

        const male = m.gender !== 'female';
        const father = fatherNameOf(m);
        const spouses = spouseNamesOf(m);

        html += '<tr class="lineage-member-row' + (keywordHit ? '' : ' lineage-dim') + '">' +
          '<td class="lc-name ' + (male ? 'lc-male' : 'lc-female') + '" onclick="App.showMemberDetail(' + JSON.stringify(String(m.id)) + ')">' +
          this_esc(m.name) + '</td>' +
          '<td class="lc-gen">' + (m.generation || '?') + '</td>' +
          '<td class="lc-relation">' + (father ? this_esc(father) + ' 之子' : (row.generation === 1 ? '始祖' : '—')) + '</td>' +
          '<td class="lc-spouse">' + (spouses.length ? this_esc(spouses.join('、')) : '—') + '</td>' +
          '<td class="lc-life">' + this_esc(lifespanOf(m)) + '</td>' +
          '<td class="lc-note">' + this_esc(m.birth_order || m.ancestral_home || '') + '</td>' +
          '</tr>';
      });
    });

    tbody.innerHTML = html;
  }

  function this_esc(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  /* ========== 导出 CSV（Excel 可直接打开） ========== */
  function exportCSV() {
    const rows = buildRows();
    const lines = [];
    lines.push('世代,姓名,性别,排行,父亲,配偶,生卒,字,号,祖籍,安葬地');

    rows.forEach(row => {
      row.members.forEach(m => {
        const father = fatherNameOf(m) || '';
        const spouses = spouseNamesOf(m).join('、');
        lines.push([
          row.generation || '',
          m.name || '',
          m.gender === 'female' ? '女' : '男',
          m.birth_order || '',
          father,
          spouses,
          lifespanOf(m),
          m.courtesy_name || '',
          m.art_name || '',
          m.ancestral_home || '',
          m.burial_site || '',
        ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));
      });
    });

    // BOM 保证 Excel 正确识别 UTF-8
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '李氏世系表_' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    URL.revokeObjectURL(url);
    if (typeof App !== 'undefined') App.showToast('世系表已导出（CSV）', 'success');
  }

  return { init, render, exportCSV };
})();

window.Lineage = Lineage;
