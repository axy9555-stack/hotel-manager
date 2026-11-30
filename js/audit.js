/* 审计日志（复用 store.js 的 log：{time, user, action, target, detail}） */
(function () {
  'use strict';
  var S = window.HMStore;

  function list() { return (S.state.auditLog || []).slice(); }

  /* 追加一条：action 为动作（权限点或中文动作），detail 为中文说明 */
  function log(action, detail) {
    return S.log(action, '', detail);
  }

  /* 按 actor（操作员，包含匹配）/ action（包含匹配）/ 日期范围（time 前 10 位）过滤 */
  function query(cond) {
    cond = cond || {};
    return list().filter(function (e) {
      if (cond.actor && String(e.user || '').indexOf(cond.actor) < 0) return false;
      if (cond.action && String(e.action || '').indexOf(cond.action) < 0) return false;
      var day = String(e.time || '').slice(0, 10);
      if (cond.startDate && day < cond.startDate) return false;
      if (cond.endDate && day > cond.endDate) return false;
      return true;
    });
  }

  /* ---------- 审计日志页 ---------- */
  var filter = { actor: '', action: '', start: '', end: '' };

  function renderAudit(el) {
    var rows = query(filter).slice().reverse(); /* 按时间倒序 */
    var html = '<div class="panel"><div class="panel-head"><span>审计日志</span>' +
      '<span class="sub">共 ' + list().length + ' 条 · 当前筛选 ' + rows.length + ' 条</span></div><div class="panel-body">' +
      '<div class="toolbar">' +
      '<label>操作员 <input id="auActor" value="' + S.esc(filter.actor) + '" placeholder="如 李前台"></label>' +
      '<label>动作 <input id="auAction" value="' + S.esc(filter.action) + '" placeholder="如 收款 / booking.pay"></label>' +
      '<label>开始日期 <input type="date" id="auStart" value="' + S.esc(filter.start) + '"></label>' +
      '<label>结束日期 <input type="date" id="auEnd" value="' + S.esc(filter.end) + '"></label>' +
      '<button type="button" class="btn" id="auReset">清除筛选</button>' +
      '</div></div><div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>时间</th><th>操作员</th><th>动作</th><th>对象</th><th>详情</th>' +
      '</tr></thead><tbody>';
    html += rows.map(function (e) {
      return '<tr><td class="muted">' + S.esc(e.time) + '</td><td>' + S.esc(e.user) + '</td>' +
        '<td><span class="badge st-mt">' + S.esc(e.action) + '</span></td>' +
        '<td class="muted">' + S.esc(e.target || '—') + '</td>' +
        '<td>' + S.esc(e.detail || '') + '</td></tr>';
    }).join('');
    if (!rows.length) html += '<tr><td colspan="5" class="placeholder">没有符合条件的日志</td></tr>';
    html += '</tbody></table></div></div>';
    el.innerHTML = html;
    wire(el);
  }

  function wire(el) {
    if (!el.querySelector) return; /* 测试桩环境 */
    function upd() {
      filter.actor = el.querySelector('#auActor').value.trim();
      filter.action = el.querySelector('#auAction').value.trim();
      filter.start = el.querySelector('#auStart').value;
      filter.end = el.querySelector('#auEnd').value;
      renderAudit(el);
    }
    ['auActor', 'auAction', 'auStart', 'auEnd'].forEach(function (id) {
      var n = el.querySelector('#' + id);
      if (n) n.onchange = upd;
    });
    var rst = el.querySelector('#auReset');
    if (rst) rst.onclick = function () {
      filter = { actor: '', action: '', start: '', end: '' };
      renderAudit(el);
    };
  }

  function setFilter(f) {
    filter = {
      actor: (f && f.actor) || '', action: (f && f.action) || '',
      start: (f && f.startDate) || '', end: (f && f.endDate) || ''
    };
  }

  window.HMAudit = { list: list, log: log, query: query, renderAudit: renderAudit, setFilter: setFilter };
})();
