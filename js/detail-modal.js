/* ==========================================
   李氏家谱 - 成员详情弹窗（共享组件）
   各页面按需注入，保证「点击树节点 / 牌位 → 查看详情」处处可用
   ========================================== */

const DetailModal = (() => {

  const TEMPLATE = `
<div class="modal-overlay" id="detailModalOverlay" style="display:none;">
  <div class="modal wide">
    <div class="modal-header">
      <div class="modal-title">成员详情</div>
      <button class="modal-close" id="btnCloseDetail">&times;</button>
    </div>
    <div class="modal-body">
      <div class="detail-header">
        <div class="detail-avatar male" id="detailAvatar">?</div>
        <div class="detail-info">
          <h2 id="detailName">—</h2>
          <div class="detail-meta">
            <span class="tag tag-male" id="detailGenderTag">男</span>
            <span class="tag tag-primary" id="detailGenerationTag">第1代</span>
            <span class="tag tag-gold" id="detailAgeTag">?岁</span>
          </div>
        </div>
      </div>
      <div class="detail-section">
        <h4>基本信息</h4>
        <div class="detail-grid">
          <div class="detail-item"><span class="dl">出生日期</span><span class="dv" id="detailBirthDate">—</span></div>
          <div class="detail-item"><span class="dl">逝世日期</span><span class="dv" id="detailDeathDate">—</span></div>
          <div class="detail-item"><span class="dl">排行</span><span class="dv" id="detailBirthOrder">—</span></div>
          <div class="detail-item"><span class="dl">民族</span><span class="dv" id="detailEthnicity">—</span></div>
        </div>
      </div>
      <div class="detail-section">
        <h4>传统文化信息</h4>
        <div class="detail-grid">
          <div class="detail-item"><span class="dl">字</span><span class="dv" id="detailCourtesyName">—</span></div>
          <div class="detail-item"><span class="dl">号</span><span class="dv" id="detailArtName">—</span></div>
          <div class="detail-item"><span class="dl">祖籍/郡望</span><span class="dv" id="detailAncestralHome">—</span></div>
          <div class="detail-item"><span class="dl">辈分字</span><span class="dv" id="detailGenerationPoem">—</span></div>
          <div class="detail-item"><span class="dl">安葬地</span><span class="dv" id="detailBurialSite">—</span></div>
        </div>
      </div>
      <div class="detail-section">
        <h4>联系与工作</h4>
        <div class="detail-grid">
          <div class="detail-item"><span class="dl">学历</span><span class="dv" id="detailEducation">—</span></div>
          <div class="detail-item"><span class="dl">职业</span><span class="dv" id="detailCareer">—</span></div>
          <div class="detail-item"><span class="dl">电话</span><span class="dv" id="detailPhone">—</span></div>
          <div class="detail-item"><span class="dl">地址</span><span class="dv" id="detailAddress">—</span></div>
        </div>
      </div>
      <div class="detail-section">
        <h4>个人简介</h4>
        <p style="font-size:0.85rem;color:var(--text-secondary);white-space:pre-wrap;" id="detailBio">—</p>
      </div>
      <div class="detail-section">
        <h4>家族关系</h4>
        <div class="relation-list" id="detailRelations"></div>
      </div>
      <div class="detail-section">
        <h4>生平大事</h4>
        <div id="detailLifeEvents" style="font-size:0.85rem;color:var(--text-secondary);">暂无记录</div>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-danger btn-sm" id="btnDeleteDetail" style="margin-right:auto;">删除</button>
      <button class="btn btn-outline" id="btnEditDetail">编辑</button>
      <button class="btn btn-primary" id="btnCloseDetail2">关闭</button>
    </div>
  </div>
</div>`;

  function ensure() {
    if (document.getElementById('detailModalOverlay')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = TEMPLATE;
    const el = wrap.firstElementChild;
    document.body.appendChild(el);

    // 绑定事件
    const close = () => { el.style.display = 'none'; };
    const btnClose = document.getElementById('btnCloseDetail');
    if (btnClose) btnClose.addEventListener('click', close);
    const btnClose2 = document.getElementById('btnCloseDetail2');
    if (btnClose2) btnClose2.addEventListener('click', close);

    // 点击遮罩关闭
    el.addEventListener('click', e => { if (e.target === el) close(); });

    const btnEdit = document.getElementById('btnEditDetail');
    if (btnEdit) btnEdit.addEventListener('click', () => {
      if (window.currentDetailId && typeof App !== 'undefined') App.showMemberForm(window.currentDetailId);
    });
    const btnDel = document.getElementById('btnDeleteDetail');
    if (btnDel) btnDel.addEventListener('click', () => {
      if (typeof App !== 'undefined') App.deleteCurrentMember();
    });
  }

  return { ensure };
})();

window.DetailModal = DetailModal;
