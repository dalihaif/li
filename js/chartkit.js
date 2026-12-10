/* ==========================================
   李氏家谱 - 轻量图表库（纯 Canvas，零依赖）
   不依赖 Chart.js CDN，国内访问稳定
   ========================================== */

const ChartKit = (() => {

  const C = {
    male: '#8B4513',
    female: '#8B0000',
    gold: '#D4AF37',
    goldDark: '#B8860B',
    ink: '#3E2723',
    muted: '#A1887F',
    grid: 'rgba(212,175,55,0.18)',
    paper: '#FAF0DC',
  };

  /* 高 DPI 适配 */
  function setup(canvas) {
    if (!canvas) return null;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(rect.width || canvas.clientWidth || 300, 120);
    const h = Math.max(rect.height || canvas.clientHeight || 200, 100);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawAxis(ctx, x, y, w, h) {
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x + w, y + h);
    ctx.stroke();
  }

  /* ========== 世代分布柱状图 ========== */
  function renderGenerationBar(canvas, dist) {
    const s = setup(canvas);
    if (!s) return;
    const { ctx, w, h } = s;
    if (!dist || !dist.length) {
      ctx.fillStyle = C.muted;
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('暂无数据', w / 2, h / 2);
      return;
    }

    const padL = 38, padR = 12, padT = 14, padB = 26;
    const cw = w - padL - padR;
    const ch = h - padT - padB;

    const max = Math.max(...dist.map(d => d.total), 1);
    // 纵轴刻度
    const ticks = 4;
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= ticks; i++) {
      const val = Math.round(max * i / ticks);
      const yy = padT + ch - (ch * i / ticks);
      ctx.strokeStyle = C.grid;
      ctx.beginPath();
      ctx.moveTo(padL, yy);
      ctx.lineTo(padL + cw, yy);
      ctx.stroke();
      ctx.fillStyle = C.muted;
      ctx.fillText(String(val), padL - 6, yy);
    }

    const n = dist.length;
    const slot = cw / n;
    const barW = Math.min(slot * 0.6, 34);

    dist.forEach((d, i) => {
      const x = padL + slot * i + (slot - barW) / 2;
      const bh = ch * (d.total / max);
      const y = padT + ch - bh;

      // 主体：男（棕）+ 女（朱红）堆叠
      const maleH = ch * (d.male / max);
      const femaleH = ch * (d.female / max);
      ctx.fillStyle = C.male;
      roundRect(ctx, x, y + femaleH, barW, Math.max(maleH, 1), 3);
      ctx.fill();
      ctx.fillStyle = C.female;
      roundRect(ctx, x, y, barW, Math.max(femaleH, 1), 3);
      ctx.fill();

      // 边框
      ctx.strokeStyle = C.goldDark;
      ctx.lineWidth = 1;
      roundRect(ctx, x, y, barW, bh, 3);
      ctx.stroke();

      // 顶部总数
      ctx.fillStyle = C.ink;
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(d.total), x + barW / 2, y - 2);

      // X 轴标签
      ctx.fillStyle = C.muted;
      ctx.font = '10px sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(d.generation + '代', x + barW / 2, padT + ch + 5);
    });

    drawAxis(ctx, padL, padT, cw, ch);
  }

  /* ========== 性别比例环形图 ========== */
  function renderGenderDonut(canvas, male, female) {
    const s = setup(canvas);
    if (!s) return;
    const { ctx, w, h } = s;
    const total = male + female;
    if (!total) {
      ctx.fillStyle = C.muted;
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('暂无数据', w / 2, h / 2);
      return;
    }

    const cx = w / 2, cy = h / 2;
    const r = Math.min(w, h) / 2 - 16;
    const ir = r * 0.6;
    const start = -Math.PI / 2;

    const maleAngle = (male / total) * Math.PI * 2;
    const femaleAngle = (female / total) * Math.PI * 2;

    // 男
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, start + maleAngle);
    ctx.arc(cx, cy, ir, start + maleAngle, start, true);
    ctx.closePath();
    ctx.fillStyle = C.male;
    ctx.fill();

    // 女
    ctx.beginPath();
    ctx.arc(cx, cy, r, start + maleAngle, start + maleAngle + femaleAngle);
    ctx.arc(cx, cy, ir, start + maleAngle + femaleAngle, start + maleAngle, true);
    ctx.closePath();
    ctx.fillStyle = C.female;
    ctx.fill();

    // 中心文字
    ctx.fillStyle = C.ink;
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(String(total), cx, cy - 6);
    ctx.font = '10px sans-serif';
    ctx.fillText('总人数', cx, cy + 9);

    // 图例
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '11px sans-serif';
    ctx.fillStyle = C.male;
    ctx.fillText('■', 8, h - 14);
    ctx.fillStyle = C.ink;
    ctx.fillText('男 ' + male, 20, h - 14);
    ctx.fillStyle = C.female;
    ctx.fillText('■', w - 78, h - 14);
    ctx.fillStyle = C.ink;
    ctx.fillText('女 ' + female, w - 66, h - 14);
  }

  /* ========== 年龄分布柱状图 ========== */
  function ageBuckets(members) {
    const defs = [
      { label: '0-19', min: 0, max: 19 },
      { label: '20-39', min: 20, max: 39 },
      { label: '40-59', min: 40, max: 59 },
      { label: '60-79', min: 60, max: 79 },
      { label: '80+', min: 80, max: 999 },
    ];
    const res = defs.map(d => ({ ...d, count: 0 }));
    members.forEach(m => {
      if (!m.birth_date) return;
      const start = new Date(m.birth_date);
      if (isNaN(start.getTime())) return;
      const end = m.death_date ? new Date(m.death_date) : new Date();
      let age = end.getFullYear() - start.getFullYear();
      const mm = end.getMonth() - start.getMonth();
      if (mm < 0 || (mm === 0 && end.getDate() < start.getDate())) age--;
      if (age < 0) return;
      const bucket = res.find(b => age >= b.min && age <= b.max);
      if (bucket) bucket.count++;
    });
    return res;
  }

  function renderAgeBar(canvas, buckets) {
    const s = setup(canvas);
    if (!s) return;
    const { ctx, w, h } = s;
    if (!buckets || !buckets.length) return;

    const padL = 30, padR = 12, padT = 14, padB = 26;
    const cw = w - padL - padR;
    const ch = h - padT - padB;
    const max = Math.max(...buckets.map(b => b.count), 1);

    const n = buckets.length;
    const slot = cw / n;
    const barW = Math.min(slot * 0.55, 40);

    buckets.forEach((b, i) => {
      const x = padL + slot * i + (slot - barW) / 2;
      const bh = ch * (b.count / max);
      const y = padT + ch - bh;

      const g = ctx.createLinearGradient(0, y, 0, y + bh);
      g.addColorStop(0, C.gold);
      g.addColorStop(1, C.goldDark);
      ctx.fillStyle = g;
      roundRect(ctx, x, y, barW, Math.max(bh, 1), 3);
      ctx.fill();

      ctx.strokeStyle = C.goldDark;
      ctx.lineWidth = 1;
      roundRect(ctx, x, y, barW, bh, 3);
      ctx.stroke();

      ctx.fillStyle = C.ink;
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      if (b.count) ctx.fillText(String(b.count), x + barW / 2, y - 2);

      ctx.fillStyle = C.muted;
      ctx.font = '10px sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(b.label, x + barW / 2, padT + ch + 5);
    });

    drawAxis(ctx, padL, padT, cw, ch);
  }

  /* ========== 在世/已故对比条 ========== */
  function renderAliveBar(canvas, alive, deceased) {
    const s = setup(canvas);
    if (!s) return;
    const { ctx, w, h } = s;
    const total = alive + deceased;
    if (!total) return;

    const padX = 16;
    const barH = 30;
    const barY = Math.max((h - barH) / 2 - 12, 24);
    const bw = w - padX * 2;
    const aw = bw * (alive / total);
    const dw = bw * (deceased / total);

    ctx.fillStyle = '#4CAF50';
    roundRect(ctx, padX, barY, Math.max(aw, 2), barH, 6);
    ctx.fill();
    ctx.fillStyle = '#5D6D7E';
    roundRect(ctx, padX + aw, barY, Math.max(dw, 2), barH, 6);
    ctx.fill();

    ctx.font = 'bold 12px sans-serif';
    ctx.textBaseline = 'middle';
    if (aw > 40) {
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.fillText('在世 ' + alive + ' 人', padX + 10, barY + barH / 2);
    }
    if (dw > 52) {
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'right';
      ctx.fillText('已故 ' + deceased + ' 人', padX + aw + dw - 10, barY + barH / 2);
    }

    // 顶部标签 + 百分比
    ctx.font = '10px sans-serif';
    ctx.fillStyle = C.muted;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText('在世', padX, barY - 6);
    ctx.fillText(Math.round(alive / total * 100) + '%', padX + 26, barY - 6);
    ctx.textAlign = 'right';
    ctx.fillText('已故', w - padX, barY - 6);
    ctx.fillText(Math.round(deceased / total * 100) + '%', w - padX - 26, barY - 6);

    // 底部说明
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = C.muted;
    ctx.fillText('共 ' + total + ' 人', w / 2, barY + barH + 8);
  }

  return {
    renderGenerationBar,
    renderGenderDonut,
    renderAgeBar,
    renderAliveBar,
    ageBuckets,
  };
})();

window.ChartKit = ChartKit;
