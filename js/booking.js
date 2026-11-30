/* 预订管理 */
(function () {
  'use strict';
  var S = window.HMStore, R = window.HMRooms;

  var CHANNELS = ['电话', '线上', 'OTA', '前台', '协议'];
  var STATUSES = ['已预订', '已入住', '已取消', 'No-show', '已完成'];
  var STATUS_CLASS = { '已预订': 'st-rsv', '已入住': 'st-occ', '已取消': 'st-mt', 'No-show': 'st-vd', '已完成': 'st-vc' };
  var DAY = 86400000;

  function list() { return S.state.bookings || (S.state.bookings = []); }
  function today() { return (S.state.settings && S.state.settings.bizDate) || S.BIZ_DATE; }
  function getById(id) {
    var bs = list();
    for (var i = 0; i < bs.length; i++) if (bs[i].id === id) return bs[i];
    return null;
  }
  function isDate(s) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(new Date(s + 'T00:00:00').getTime());
  }
  function nightsOf(ci, co) { return Math.round((new Date(co + 'T00:00:00') - new Date(ci + 'T00:00:00')) / DAY); }
  function isActive(b) { return b.status === '已预订' || b.status === '已入住'; }

  /* 同一房间、日期重叠（checkIn < 对方 checkOut 且 checkOut > 对方 checkIn）且对方为 已预订/已入住 */
  function conflicts(roomNo, checkIn, checkOut, excludeId) {
    return list().filter(function (b) {
      return Number(b.roomNo) === Number(roomNo) && isActive(b) && b.id !== excludeId &&
        checkIn < b.checkOut && checkOut > b.checkIn;
    });
  }

  function nextId() {
    var date = today().replace(/-/g, ''), n = 0;
    list().forEach(function (b) {
      var m = /^BK-(\d{8})-(\d{4})$/.exec(b.id || '');
      if (m && m[1] === date) n = Math.max(n, Number(m[2]));
    });
    return 'BK-' + date + '-' + ('0000' + (n + 1)).slice(-4);
  }

  function validate(data, excludeId) {
    if (!data.guestName || !String(data.guestName).trim()) return '入住人姓名不能为空';
    if (!/^1\d{10}$/.test(String(data.phone || ''))) return '手机号必须是 11 位数字（1 开头）';
    if (!isDate(data.checkIn) || !isDate(data.checkOut)) return '入住/离店日期格式应为 YYYY-MM-DD';
    if (!(data.checkOut > data.checkIn)) return '离店日期必须晚于入住日期';
    if (!R.getByNo(data.roomNo)) return '房间 ' + data.roomNo + ' 不存在';
    var cs = conflicts(data.roomNo, data.checkIn, data.checkOut, excludeId);
    if (cs.length) {
      return '预订冲突：' + data.roomNo + ' 房在 ' + data.checkIn + ' ~ ' + data.checkOut + ' 已有有效预订 ' +
        cs.map(function (b) { return b.id + '（' + b.checkIn + '~' + b.checkOut + ' ' + b.guestName + '）'; }).join('、');
    }
    return null;
  }

  /* 今日入住的预订把空净房改为已预订；未来日期不改当前房态 */
  function tryReserveRoom(no) {
    var room = R.getByNo(no);
    if (room && room.status === '空净') R.setStatus(no, '已预订');
  }

  function create(data) {
    var g = window.HMRoles ? window.HMRoles.guard('booking.create') : null;
    if (g) return g;
    var d = {
      guestName: String(data.guestName || '').trim(),
      phone: String(data.phone || '').trim(),
      roomNo: Number(data.roomNo),
      checkIn: data.checkIn,
      checkOut: data.checkOut,
      channel: CHANNELS.indexOf(data.channel) >= 0 ? data.channel : '前台',
      deposit: data.deposit == null || data.deposit === '' ? 0 : Math.round(Number(data.deposit))
    };
    var err = validate(d, null);
    if (err) return { ok: false, reason: err };
    var room = R.getByNo(d.roomNo);
    var t = R.typeById(room.typeId) || { price: 0 };
    /* 会员折扣（chunk 5）：传 memberId 时 price 快照按折扣取整到分 */
    var memberId = data.memberId || null;
    var disc = (memberId && window.HMMember) ? window.HMMember.discountFor(memberId) : 1;
    var b = {
      id: nextId(), guestName: d.guestName, phone: d.phone, roomNo: d.roomNo,
      checkIn: d.checkIn, checkOut: d.checkOut, nights: nightsOf(d.checkIn, d.checkOut),
      channel: d.channel, status: '已预订', price: Math.round(t.price * disc),
      deposit: d.deposit, memberId: memberId, createdAt: today()
    };
    list().push(b);
    if (b.checkIn === today()) tryReserveRoom(d.roomNo);
    S.log('新建预订', b.id, b.guestName + ' ' + b.roomNo + ' 房 ' + b.checkIn + '~' + b.checkOut +
      ' ' + S.fmt(b.price) + '/晚 渠道 ' + b.channel);
    return { ok: true, booking: b };
  }

  function update(id, patch) {
    var b = getById(id);
    if (!b) return { ok: false, reason: '预订 ' + id + ' 不存在' };
    if (b.status !== '已预订') {
      return { ok: false, reason: '仅“已预订”状态的订单可修改，该单当前状态“' + b.status + '”' };
    }
    patch = patch || {};
    var d = {
      guestName: patch.guestName != null ? String(patch.guestName).trim() : b.guestName,
      phone: patch.phone != null ? String(patch.phone).trim() : b.phone,
      roomNo: patch.roomNo != null ? Number(patch.roomNo) : b.roomNo,
      checkIn: patch.checkIn || b.checkIn,
      checkOut: patch.checkOut || b.checkOut,
      channel: patch.channel != null && CHANNELS.indexOf(patch.channel) >= 0 ? patch.channel : b.channel,
      deposit: patch.deposit != null && patch.deposit !== '' ? Math.round(Number(patch.deposit)) : b.deposit
    };
    var err = validate(d, id);
    if (err) return { ok: false, reason: err };
    b.guestName = d.guestName; b.phone = d.phone; b.roomNo = d.roomNo;
    b.checkIn = d.checkIn; b.checkOut = d.checkOut;
    b.nights = nightsOf(d.checkIn, d.checkOut);
    b.channel = d.channel; b.deposit = d.deposit;
    var t = R.typeById(R.getByNo(b.roomNo).typeId) || { price: 0 };
    b.price = t.price;
    S.log('预订修改', b.id, b.guestName + ' ' + b.roomNo + ' 房 ' + b.checkIn + '~' + b.checkOut);
    return { ok: true, booking: b };
  }

  /* 取消 / No-show 后：该房当前是“已预订”且无其他有效预订时，恢复为空净 */
  function releaseRoom(no) {
    var room = R.getByNo(no);
    if (room && room.status === '已预订' && conflicts(no, '0000-00-00', '9999-99-99').length === 0) {
      R.setStatus(no, '空净');
    }
  }

  function cancel(id) {
    var g = window.HMRoles ? window.HMRoles.guard('booking.cancel') : null;
    if (g) return g;
    var b = getById(id);
    if (!b) return { ok: false, reason: '预订 ' + id + ' 不存在' };
    if (b.status !== '已预订') {
      return { ok: false, reason: '仅“已预订”状态的订单可取消，该单当前状态“' + b.status + '”' };
    }
    b.status = '已取消';
    releaseRoom(b.roomNo);
    S.log('预订取消', b.id, b.guestName + ' ' + b.roomNo + ' 房 ' + b.checkIn + '~' + b.checkOut);
    return { ok: true, booking: b };
  }

  function markNoShow(id) {
    var b = getById(id);
    if (!b) return { ok: false, reason: '预订 ' + id + ' 不存在' };
    if (b.status !== '已预订') {
      return { ok: false, reason: '仅“已预订”状态的订单可标记 No-show，该单当前状态“' + b.status + '”' };
    }
    b.status = 'No-show';
    releaseRoom(b.roomNo);
    S.log('预订 No-show', b.id, b.guestName + ' ' + b.roomNo + ' 房 ' + b.checkIn + '~' + b.checkOut + '（当日 18:00 后未到店）');
    return { ok: true, booking: b };
  }

  function toStay(id) {
    var g = window.HMRoles ? window.HMRoles.guard('stay.checkin') : null;
    if (g) return g;
    var b = getById(id);
    if (!b) return { ok: false, reason: '预订 ' + id + ' 不存在' };
    if (b.status !== '已预订') {
      return { ok: false, reason: '仅“已预订”状态的订单可办理入住，该单当前状态“' + b.status + '”' };
    }
    /* 防重复入住（chunk 9）：房已有人住或该预订已开在住 stay 都拒绝 */
    var room0 = R.getByNo(b.roomNo);
    if (room0 && room0.status === '在住') {
      return { ok: false, reason: '该房已有在住客人，不能重复办理入住' };
    }
    var dupStays = (window.HMStay && window.HMStay.list ? window.HMStay.list() : [])
      .filter(function (s) { return s.bookingId === id && s.status === '在住'; });
    if (dupStays.length) {
      return { ok: false, reason: '该预订已办理入住（' + dupStays[0].id + '），不能重复办理' };
    }
    if (b.checkIn !== today()) {
      return { ok: false, reason: '该预订入住日为 ' + b.checkIn + '，仅入住日（' + today() + '）当天可办理入住' };
    }
    b.status = '已入住';
    var room = R.getByNo(b.roomNo);
    if (room && room.status === '已预订') {
      var res = R.setStatus(b.roomNo, '在住');
      if (res.ok) room.guest = { roomNo: b.roomNo, name: b.guestName, checkIn: b.checkIn, checkOut: b.checkOut };
    }
    S.log('办理入住', b.id, b.guestName + ' ' + b.roomNo + ' 房 ' + b.checkIn + '~' + b.checkOut +
      '（证件、押金、账单明细由入住模块补全）');
    return { ok: true, booking: b };
  }

  function findRoom(typeCode, checkIn, checkOut) {
    var rooms = R.list().filter(function (r) {
      return r.typeId === typeCode && r.status !== '维修' && r.status !== '停用';
    });
    for (var i = 0; i < rooms.length; i++) {
      if (conflicts(rooms[i].no, checkIn, checkOut).length === 0) return rooms[i].no;
    }
    return null;
  }

  /* ---------- 预订管理页 ---------- */
  var filter = { status: '', date: '' };
  var showForm = false;
  var msg = null; /* 页内提示条，避免原生弹窗 */

  function selOptions(arr, cur, allLabel) {
    var all = '<option value="">' + allLabel + '</option>';
    return all + arr.map(function (s) {
      return '<option value="' + S.esc(s) + '"' + (s === cur ? ' selected' : '') + '>' + S.esc(s) + '</option>';
    }).join('');
  }

  function roomOpts(typeId) {
    /* 修复轮 2：新建预订房号下拉只列可订房——排除 在住/维修/停用；
       空净/空脏/已预订保留，日期冲突由保存时的冲突检查兑底 */
    return R.list().filter(function (r) {
      if (typeId && r.typeId !== typeId) return false;
      return r.status !== '在住' && r.status !== '维修' && r.status !== '停用';
    }).map(function (r) {
      var t = R.typeById(r.typeId) || { short: '' };
      return '<option value="' + r.no + '">' + r.no + ' · ' + S.esc(t.short) + ' · ' + S.esc(r.status) + '</option>';
    }).join('');
  }

  function typeOpts() {
    return '<option value="">全部房型</option>' + R.types().map(function (t) {
      return '<option value="' + t.id + '">' + S.esc(t.name) + '</option>';
    }).join('');
  }

  function renderBooking(el) {
    var rows = list().filter(function (b) {
      return (!filter.status || b.status === filter.status) && (!filter.date || b.checkIn === filter.date);
    });
    var html = msg ? '<div class="msg' + (msg.ok ? ' ok' : '') + '">' + S.esc(msg.text) + '</div>' : '';
    msg = null;
    html += '<div class="panel"><div class="panel-head"><span>预订管理</span>' +
      '<span class="sub">共 ' + list().length + ' 条 · 当前筛选 ' + rows.length + ' 条</span></div><div class="panel-body">';
    html += '<div class="toolbar" style="margin-bottom:12px">' +
      '<button type="button" class="btn primary" id="bNew">＋ 新建预订</button>' +
      '<label>状态 <select id="bFStatus">' + selOptions(STATUSES, filter.status, '全部') + '</select></label>' +
      '<label>入住日 <input type="date" id="bFDate" value="' + S.esc(filter.date) + '"></label>' +
      '</div>';
    html += '<div id="bFormWrap"' + (showForm ? '' : ' hidden') + '>' +
      '<form id="bForm" class="bform">' +
      '<label>住客姓名 <input id="bName" required placeholder="入住人姓名"></label>' +
      '<label>手机号 <input id="bPhone" maxlength="11" required placeholder="11 位手机号"></label>' +
      '<label>房型 <select id="bType">' + typeOpts() + '</select></label>' +
      '<label>房号 <select id="bRoom">' + roomOpts('') + '</select></label>' +
      '<label>入住日期 <input type="date" id="bIn" value="' + today() + '" required></label>' +
      '<label>离店日期 <input type="date" id="bOut" required></label>' +
      '<label>渠道 <select id="bChannel">' + CHANNELS.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select></label>' +
      '<label>押金（¥）<input type="number" id="bDeposit" min="0" step="0.01" value="0"></label>' +
      '<button type="button" class="btn" id="bAuto">按房型自动分配</button>' +
      '<button type="submit" class="btn primary">保存预订</button>' +
      '</form></div>';
    html += '</div><div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>订单号</th><th>住客</th><th>电话</th><th>房号</th><th>房型</th><th>入住</th><th>离店</th>' +
      '<th class="num">间夜</th><th class="num">房价/晚</th><th>渠道</th><th>状态</th><th>操作</th>' +
      '</tr></thead><tbody>';
    html += rows.map(function (b) {
      var room = R.getByNo(b.roomNo);
      var t = room ? (R.typeById(room.typeId) || { name: '' }) : { name: '' };
      var ops = '';
      if (b.status === '已预订') {
        ops = '<button type="button" class="btn sm" data-act="stay" data-action="stay.checkin" data-id="' + b.id + '">办理入住</button> ' +
          '<button type="button" class="btn sm" data-act="cancel" data-action="booking.cancel" data-id="' + b.id + '">取消</button> ' +
          '<button type="button" class="btn sm" data-act="noshow" data-action="booking.cancel" data-id="' + b.id + '">No-show</button>';
      }
      return '<tr><td><b>' + S.esc(b.id) + '</b></td><td>' + S.esc(b.guestName) + '</td>' +
        '<td>' + S.esc(b.phone) + '</td><td>' + b.roomNo + '</td><td>' + S.esc(t.name) + '</td>' +
        '<td>' + b.checkIn + '</td><td>' + b.checkOut + '</td>' +
        '<td class="num">' + b.nights + '</td><td class="num">' + S.fmt(b.price) + '</td>' +
        '<td>' + S.esc(b.channel) + '</td>' +
        '<td><span class="badge ' + STATUS_CLASS[b.status] + '">' + S.esc(b.status) + '</span></td>' +
        '<td>' + ops + '</td></tr>';
    }).join('');
    if (!rows.length) html += '<tr><td colspan="12" class="placeholder">没有符合条件的预订</td></tr>';
    html += '</tbody></table></div></div>';
    el.innerHTML = html;
    wire(el);
  }

  function wire(el) {
    if (!el.querySelector) return; /* 测试桩环境 */
    var btn = el.querySelector('#bNew');
    if (btn) btn.onclick = function () { showForm = !showForm; renderBooking(el); };
    var fs = el.querySelector('#bFStatus');
    if (fs) fs.onchange = function () { filter.status = this.value; renderBooking(el); };
    var fd = el.querySelector('#bFDate');
    if (fd) fd.onchange = function () { filter.date = this.value; renderBooking(el); };
    var f = el.querySelector('#bForm');
    if (f) {
      var typeSel = f.querySelector('#bType'), roomSel = f.querySelector('#bRoom');
      if (typeSel && roomSel) {
        typeSel.onchange = function () { roomSel.innerHTML = roomOpts(this.value); };
        var auto = f.querySelector('#bAuto');
        if (auto) auto.onclick = function (ev) {
          ev.preventDefault();
          var no = findRoom(typeSel.value, f.querySelector('#bIn').value, f.querySelector('#bOut').value);
          if (no) roomSel.value = String(no);
          else { msg = { ok: false, text: '该房型在所选日期段没有可订的房间' }; renderBooking(el); }
        };
      }
      f.onsubmit = function (ev) {
        ev.preventDefault();
        var res = create({
          guestName: f.querySelector('#bName').value,
          phone: f.querySelector('#bPhone').value,
          roomNo: roomSel ? roomSel.value : '',
          checkIn: f.querySelector('#bIn').value,
          checkOut: f.querySelector('#bOut').value,
          channel: f.querySelector('#bChannel').value,
          deposit: S.Y(f.querySelector('#bDeposit').value || 0)
        });
        if (!res.ok) { msg = { ok: false, text: res.reason }; renderBooking(el); return; }
        showForm = false;
        renderBooking(el);
      };
    }
    Array.prototype.forEach.call(el.querySelectorAll('button[data-act]'), function (b2) {
      b2.onclick = function () {
        var act = this.getAttribute('data-act'), id = this.getAttribute('data-id');
        /* chunk 9：不再用原生 confirm，直接执行；失败用页内提示条 */
        var res = act === 'cancel' ? cancel(id) : act === 'noshow' ? markNoShow(id) : toStay(id);
        if (!res.ok) { msg = { ok: false, text: res.reason }; renderBooking(el); return; }
        msg = { ok: true, text: (act === 'cancel' ? '已取消预订 ' : act === 'noshow' ? '已标记 No-show ' : '已办理入住 ') + id };
        renderBooking(el);
      };
    });
  }

  function setFilter(f) { filter.status = (f && f.status) || ''; filter.date = (f && f.date) || ''; }

  window.HMBooking = {
    CHANNELS: CHANNELS, STATUSES: STATUSES,
    list: list, getById: getById, create: create, update: update,
    cancel: cancel, markNoShow: markNoShow, toStay: toStay,
    findRoom: findRoom, conflicts: conflicts, renderBooking: renderBooking, setFilter: setFilter
  };
})();
