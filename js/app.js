/* hash 路由 + 角色入口 */
(function () {
  'use strict';
  var S = window.HMStore;

  var ROUTES = {
    dashboard: { title: '房态看板', render: function (el) { window.HMDashboard.render(el); } },
    rooms: {
      title: '房间档案',
      render: function (el, params) { window.HMRooms.setFilter(null); window.HMRooms.renderRooms(el, params); }
    },
    bookings: { title: '预订管理', render: function (el) { window.HMBooking.renderBooking(el); } },
    frontdesk: { title: '入住退房', render: function (el) { window.HMStay.renderStay(el); } },
    housekeeping: { title: '客房清洁', render: function (el) { window.HMHousekeeping.renderHousekeeping(el); } },
    members: { title: '会员房价', render: function (el) { window.HMMember.renderMember(el); } },
    rates: { title: '房价日历', render: function (el) { window.HMRates.renderRates(el); } },
    cashier: { title: '收银结算', render: function (el) { window.HMBilling.renderBilling(el); } },
    reports: { title: '经营报表', render: function (el) { window.HMReports.renderReports(el); } },
    audit: { title: '审计日志', render: function (el) { window.HMAudit.renderAudit(el); } },
    settings: { title: '系统设置', render: renderSettings }
  };

  function parseHash() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    var parts = h.split('?');
    var params = {};
    (parts[1] || '').split('&').forEach(function (kv) {
      if (!kv) return;
      var p = kv.split('=');
      params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
    });
    return { name: parts[0] || 'dashboard', params: params };
  }

  /* 审计角色只读：隐藏所有带 data-action 的操作按钮 */
  function applyRole() {
    var readOnly = window.HMRoles.current() === '审计';
    Array.prototype.forEach.call(document.querySelectorAll('[data-action]'), function (b) {
      b.style.display = readOnly ? 'none' : '';
    });
    var sel = document.getElementById('roleSel');
    if (sel && sel.value !== window.HMRoles.current()) sel.value = window.HMRoles.current();
  }

  function route() {
    var r = parseHash();
    var def = Object.prototype.hasOwnProperty.call(ROUTES, r.name) ? ROUTES[r.name] : null;
    if (!def) { location.hash = '#/dashboard'; return; }
    var el = document.getElementById('content');
    document.getElementById('pageTitle').textContent = def.title;
    Array.prototype.forEach.call(document.querySelectorAll('#nav a'), function (a) {
      a.classList.toggle('active', a.getAttribute('data-route') === r.name);
    });
    if (!r.params.no) window.scrollTo(0, 0);
    if (def.render) def.render(el, r.params);
    else el.innerHTML = '<div class="panel"><div class="placeholder">待建模块：' + S.esc(def.title) + '</div></div>';
    applyRole();
  }

  /* ---------- 系统设置页：角色 / 备份 / 恢复 ---------- */
  function renderSettings(el) {
    var RO = window.HMRoles;
    var st = S.state.settings || {};
    var d = new Date();
    var ymd = d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
    el.innerHTML =
      '<div class="panel"><div class="panel-head"><span>账号与角色</span></div><div class="panel-body">' +
      '<div class="toolbar"><span>当前角色 <b>' + S.esc(RO.current()) + '</b></span>' +
      '<label>切换 <select id="setRole">' + RO.list().map(function (r) {
        return '<option' + (r === RO.current() ? ' selected' : '') + '>' + r + '</option>';
      }).join('') + '</select></label>' +
      '<span class="muted">店长全部权限；前台=预订/入住/收银/会员；客房=清洁维修；财务=收银/报表/发票；审计=只读</span></div></div></div>' +
      '<div class="panel"><div class="panel-head"><span>数据版本</span></div><div class="panel-body table-wrap"><table class="grid"><tbody>' +
      '<tr><td>种子版本</td><td>' + S.esc(S.SEED_VERSION) + '</td></tr>' +
      '<tr><td>营业日</td><td>' + S.esc(st.bizDate || S.BIZ_DATE) + '</td></tr>' +
      '<tr><td>操作员</td><td>' + S.esc(st.operator || S.OPERATOR) + '</td></tr>' +
      '<tr><td>客房数</td><td>' + window.HMRooms.list().length + ' 间</td></tr>' +
      '</tbody></table></div></div>' +
      '<div class="panel"><div class="panel-head"><span>备份 / 恢复</span></div><div class="panel-body">' +
      '<div class="toolbar">' +
      '<button type="button" class="btn primary" id="btnExport" data-action="backup.export">导出备份</button>' +
      '<label class="btn" style="padding:5px 12px">导入备份 <input type="file" id="fileImport" accept=".json" style="display:none"></label>' +
      '<button type="button" class="btn" id="btnReset" data-action="data.reset">恢复演示数据</button>' +
      '</div>' +
      '<p class="muted" style="margin:10px 0 0">导出为 hotel-backup-' + ymd + '.json；导入前自动把当前数据备份到 localStorage 的 hm_backup_' + S.esc(S.SEED_VERSION) + '；恢复演示数据会清空本机数据并按种子重建。</p>' +
      '</div></div>';
    if (!el.querySelector) return;
    el.querySelector('#setRole').onchange = function () {
      var res = RO.setCurrent(this.value);
      if (!res.ok) { alert(res.reason); }
      route();
    };
    el.querySelector('#btnExport').onclick = function () {
      var json = S.exportBackup();
      var blob = new Blob([json], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'hotel-backup-' + ymd + '.json';
      a.click();
      URL.revokeObjectURL(a.href);
      S.log('导出备份', '', 'hotel-backup-' + ymd + '.json');
    };
    el.querySelector('#fileImport').onchange = function () {
      var file = this.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var res = S.importBackup(String(reader.result));
        alert(res.ok ? '导入成功，当前版本 ' + res.version : '导入失败：' + res.reason);
        route();
      };
      reader.readAsText(file);
      this.value = '';
    };
    el.querySelector('#btnReset').onclick = function () {
      /* 修复轮 3：原生 confirm 在自动化里会被自动取消，改两步 inline 确认 */
      var btn = this;
      if (!btn._armed) {
        btn._armed = true;
        btn._origText = btn.textContent;
        btn.textContent = '确认恢复？再点一次执行';
        btn._timer = setTimeout(function () {
          btn._armed = false;
          btn.textContent = btn._origText || '恢复演示数据';
        }, 5000);
        return;
      }
      clearTimeout(btn._timer);
      try { localStorage.removeItem(S.STORAGE_KEY); } catch (e) { /* 忽略 */ }
      window.location.reload();
    };
  }

  S.load();
  var st = S.state.settings || {};
  document.getElementById('hotelName').textContent = st.hotelName || '云栖大酒店';
  document.getElementById('bizDate').textContent = st.bizDate || S.BIZ_DATE;
  document.getElementById('operator').textContent = st.operator || S.OPERATOR;
  /* 顶部角色下拉 */
  var roleSel = document.getElementById('roleSel');
  if (roleSel) {
    roleSel.innerHTML = window.HMRoles.list().map(function (r) {
      return '<option' + (r === window.HMRoles.current() ? ' selected' : '') + '>' + r + '</option>';
    }).join('');
    roleSel.onchange = function () {
      var res = window.HMRoles.setCurrent(this.value);
      if (!res.ok) { alert(res.reason); }
      route();
    };
  }
  window.addEventListener('hashchange', route);
  route();
})();
