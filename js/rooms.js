/* 房型 / 房间档案 / 房态流转 */
(function () {
  'use strict';
  var S = window.HMStore;

  var STATUSES = ['空净', '空脏', '在住', '已预订', '维修', '停用'];
  var STATUS_CLASS = { '空净': 'st-vc', '空脏': 'st-vd', '在住': 'st-occ', '已预订': 'st-rsv', '维修': 'st-mt', '停用': 'st-ooo' };
  // 合法流转：空净→已预订→在住→空脏→空净；空净/空脏→维修→空净；任何态→停用→空净；
  // 已预订→空净（chunk 2：取消预订 / No-show 后释放房间）；
  // 空净→在住（chunk 3：散客直接入住）
  var TRANSITIONS = {
    '空净': ['已预订', '在住', '维修', '停用'],
    '已预订': ['在住', '空净', '停用'],
    '在住': ['空脏', '停用'],
    '空脏': ['空净', '维修', '停用'],
    '维修': ['空净', '停用'],
    '停用': ['空净']
  };

  function list() { return S.state.rooms; }
  function types() { return S.state.roomTypes; }
  function getByNo(no) {
    var n = Number(no), rooms = list();
    for (var i = 0; i < rooms.length; i++) if (rooms[i].no === n) return rooms[i];
    return null;
  }
  function typeById(id) {
    var ts = types();
    for (var i = 0; i < ts.length; i++) if (ts[i].id === id) return ts[i];
    return null;
  }
  function allowed(status) { return (TRANSITIONS[status] || []).slice(); }

  function setStatus(no, to, reason) {
    var room = getByNo(no);
    if (!room) return { ok: false, reason: '房间 ' + no + ' 不存在' };
    if (STATUSES.indexOf(to) < 0) return { ok: false, reason: '未知房态“' + to + '”' };
    var from = room.status;
    if (from === to) return { ok: false, reason: no + ' 房已是“' + to + '”，无需变更' };
    if (TRANSITIONS[from].indexOf(to) < 0) {
      return {
        ok: false,
        reason: '不允许从“' + from + '”直接改为“' + to + '”；“' + from + '”只能改为：' + TRANSITIONS[from].join('、')
      };
    }
    room.status = to;
    room.note = (to === '维修' || to === '停用') ? (reason || '') : '';
    if (from === '在住') room.guest = null;
    S.log('房态变更', room.no, from + ' → ' + to + (reason ? '（' + reason + '）' : ''));
    return { ok: true, room: room, from: from, to: to };
  }

  function stats() {
    var c = {};
    STATUSES.forEach(function (s) { c[s] = 0; });
    list().forEach(function (r) { c[r.status] = (c[r.status] || 0) + 1; });
    var total = list().length;
    var sellable = total - c['停用']; /* 可售房数 = 全部 − 停用（chunk 9 口径统一） */
    return {
      total: total,
      occupied: c['在住'], vacantClean: c['空净'], vacantDirty: c['空脏'],
      reserved: c['已预订'], maintenance: c['维修'], outOfOrder: c['停用'], sellable: sellable,
      occupancyRate: sellable ? c['在住'] / sellable : 0
    };
  }

  /* ---------- 房间档案页 ---------- */
  var filter = { typeId: '', status: '' };
  var flash = null;

  function opts(items, cur, allLabel) {
    return '<option value="">' + allLabel + '</option>' + items.map(function (it) {
      return '<option value="' + S.esc(it.v) + '"' + (it.v === cur ? ' selected' : '') + '>' + S.esc(it.t) + '</option>';
    }).join('');
  }

  function remark(r) {
    if (r.status === '在住' && r.guest) {
      return (r.guest.name ? r.guest.name + ' ' : '') + r.guest.checkIn.slice(5) + ' 入住 / ' + r.guest.checkOut.slice(5) + ' 离店';
    }
    return r.note || '';
  }

  function renderRooms(el, params) {
    var focusNo = params && params.no ? Number(params.no) : null;
    var rows = list().filter(function (r) {
      return (!filter.typeId || r.typeId === filter.typeId) && (!filter.status || r.status === filter.status);
    });
    var html = '';
    if (flash) { html += '<div class="msg' + (flash.ok ? ' ok' : '') + '">' + S.esc(flash.text) + '</div>'; flash = null; }
    html += '<div class="panel"><div class="panel-head"><div class="toolbar">' +
      '<label>房型 <select id="fType">' + opts(types().map(function (t) { return { v: t.id, t: t.name }; }), filter.typeId, '全部房型') + '</select></label>' +
      '<label>房态 <select id="fStatus">' + opts(STATUSES.map(function (s) { return { v: s, t: s }; }), filter.status, '全部房态') + '</select></label>' +
      '</div><span class="sub">共 ' + rows.length + ' 间</span></div>' +
      '<div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>房号</th><th>楼层</th><th>房型</th><th class="num">价格/晚</th><th>房态</th><th>备注</th><th>操作</th>' +
      '</tr></thead><tbody>';
    html += rows.map(function (r) {
      var t = typeById(r.typeId) || { name: r.typeId, price: 0 };
      var next = allowed(r.status);
      return '<tr id="room-' + r.no + '"' + (r.no === focusNo ? ' class="focus"' : '') + '>' +
        '<td><b>' + r.no + '</b></td><td>' + r.floor + ' 层</td><td>' + S.esc(t.name) + '</td>' +
        '<td class="num">' + S.fmt(t.price) + '</td>' +
        '<td><span class="badge ' + STATUS_CLASS[r.status] + '">' + S.esc(r.status) + '</span></td>' +
        '<td class="muted">' + S.esc(remark(r)) + '</td>' +
        '<td><select class="chg" data-no="' + r.no + '"><option value="">改房态…</option>' +
        next.map(function (s) { return '<option value="' + s + '">' + s + '</option>'; }).join('') +
        '</select></td></tr>';
    }).join('');
    if (!rows.length) html += '<tr><td colspan="7" class="placeholder">没有符合条件的房间</td></tr>';
    html += '</tbody></table></div></div>';
    el.innerHTML = html;

    el.querySelector('#fType').onchange = function () { filter.typeId = this.value; renderRooms(el); };
    el.querySelector('#fStatus').onchange = function () { filter.status = this.value; renderRooms(el); };
    Array.prototype.forEach.call(el.querySelectorAll('select.chg'), function (sel) {
      sel.onchange = function () {
        var to = this.value, no = Number(this.getAttribute('data-no'));
        if (!to) return;
        var reason = '';
        if (to === '维修' || to === '停用') {
          reason = window.prompt(no + ' 房改为“' + to + '”，请填写原因：', '');
          if (reason === null) { this.value = ''; return; }
        }
        var res = setStatus(no, to, reason);
        flash = res.ok ? { ok: true, text: no + ' 房：' + res.from + ' → ' + res.to } : { ok: false, text: res.reason };
        renderRooms(el, { no: no });
      };
    });
    if (focusNo) {
      var tr = el.querySelector('#room-' + focusNo);
      if (tr && tr.scrollIntoView) tr.scrollIntoView({ block: 'center' });
    }
  }

  function setFilter(f) { filter.typeId = (f && f.typeId) || ''; filter.status = (f && f.status) || ''; }

  window.HMRooms = {
    STATUSES: STATUSES, STATUS_CLASS: STATUS_CLASS, TRANSITIONS: TRANSITIONS,
    list: list, getByNo: getByNo, types: types, typeById: typeById, allowed: allowed,
    setStatus: setStatus, stats: stats, renderRooms: renderRooms, setFilter: setFilter
  };
})();
