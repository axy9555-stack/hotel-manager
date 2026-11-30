/* 入住 / 退房 / 换房 / 续住 */
(function () {
  'use strict';
  var S = window.HMStore, R = window.HMRooms, B = window.HMBooking, F = window.HMFolio;

  var DAY = 86400000;
  var msg = null; /* 页内提示条 {ok, text}；避免原生弹窗 */

  function list() { return S.state.stays || (S.state.stays = []); }
  function today() { return (S.state.settings && S.state.settings.bizDate) || S.BIZ_DATE; }
  function getById(id) {
    var ss = list();
    for (var i = 0; i < ss.length; i++) if (ss[i].id === id) return ss[i];
    return null;
  }
  function isDate(s) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(new Date(s + 'T00:00:00').getTime());
  }
  function nightsOf(ci, co) { return Math.round((new Date(co + 'T00:00:00') - new Date(ci + 'T00:00:00')) / DAY); }
  function nextId() {
    var date = today().replace(/-/g, ''), n = 0;
    list().forEach(function (s) {
      var m = /^ST-(\d{8})-(\d{4})$/.exec(s.id || '');
      if (m && m[1] === date) n = Math.max(n, Number(m[2]));
    });
    return 'ST-' + date + '-' + ('0000' + (n + 1)).slice(-4);
  }
  function setGuest(room, name, ci, co) {
    room.guest = { roomNo: room.no, name: name, checkIn: ci, checkOut: co };
  }

  /* ---------- 入住 ---------- */
  function checkIn(data) {
    var g = window.HMRoles ? window.HMRoles.guard('stay.checkin') : null;
    if (g) return g;
    data = data || {};
    if (data.bookingId) return checkInFromBooking(data.bookingId, data);
    return checkInWalkin(data);
  }

  /* (1) 预订转入住：校验已由 HMBooking.toStay 完成 */
  function checkInFromBooking(bookingId, data) {
    data = data || {};
    /* 防重复入住（chunk 9）：房已有人住或该预订已开在住 stay 都拒绝 */
    var room0 = R.getByNo((B.getById(bookingId) || {}).roomNo);
    if (room0 && room0.status === '在住') {
      return { ok: false, reason: '该房已有在住客人，不能重复办理入住' };
    }
    var dup = list().filter(function (s) { return s.bookingId === bookingId && s.status === '在住'; })[0];
    if (dup) return { ok: false, reason: '该预订已办理入住（' + dup.id + '），不能重复办理' };
    var res = B.toStay(bookingId);
    if (!res.ok) return res;
    var b = res.booking;
    /* 会员（chunk 5）：预订已含折扣时直接用快照；预订未用会员而入住时指定，则补折一次 */
    var mId = data.memberId || b.memberId || null;
    var rate = b.price;
    if (data.memberId && !b.memberId && window.HMMember) {
      rate = Math.round(b.price * window.HMMember.discountFor(data.memberId));
    }
    var stay = {
      id: nextId(), bookingId: b.id, guestName: b.guestName, idCard: '', phone: b.phone,
      roomNo: b.roomNo, checkIn: b.checkIn, checkOut: b.checkOut, actualCheckOut: null,
      status: '在住', rate: rate, deposit: b.deposit, memberId: mId
    };
    list().push(stay);
    var folio = F.create(stay.id);
    S.log('预订入住', stay.id, b.guestName + ' ' + stay.roomNo + ' 房 ' + stay.checkIn + '~' + stay.checkOut +
      '（预订 ' + b.id + '，押金 ' + S.fmt(stay.deposit) + '）');
    return { ok: true, stay: stay, folio: folio, booking: b };
  }

  /* (2) 散客入住：房态必须空净，证件/电话必填 */
  function checkInWalkin(data) {
    var name = String(data.guestName || '').trim();
    if (!name) return { ok: false, reason: '入住人姓名不能为空' };
    var idCard = String(data.idCard || '').trim();
    if (!(/^(\d{15}|\d{17}[\dXx])$/.test(idCard))) return { ok: false, reason: '身份证号必须是 15 位或 18 位' };
    var phone = String(data.phone || '').trim();
    if (!/^1\d{10}$/.test(phone)) return { ok: false, reason: '手机号必须是 11 位数字（1 开头）' };
    var checkIn = data.checkIn || today();
    if (!isDate(checkIn) || !isDate(data.checkOut)) return { ok: false, reason: '入住/离店日期格式应为 YYYY-MM-DD' };
    if (!(data.checkOut > checkIn)) return { ok: false, reason: '离店日期必须晚于入住日期' };
    var room = R.getByNo(data.roomNo);
    if (!room) return { ok: false, reason: '房间 ' + data.roomNo + ' 不存在' };
    if (room.status !== '空净') {
      return { ok: false, reason: room.no + ' 房当前房态“' + room.status + '”，只有“空净”房可直接办理散客入住' };
    }
    var t = R.typeById(room.typeId) || { price: 0 };
    /* 会员折扣（chunk 5）：散客可指定 memberId，rate 快照按折扣取整到分 */
    var mId = data.memberId || null;
    var rate = t.price;
    if (mId && window.HMMember) rate = Math.round(t.price * window.HMMember.discountFor(mId));
    var stay = {
      id: nextId(), bookingId: null, guestName: name, idCard: idCard, phone: phone,
      roomNo: room.no, checkIn: checkIn, checkOut: data.checkOut, actualCheckOut: null,
      status: '在住', rate: rate,
      deposit: data.deposit == null || data.deposit === '' ? 0 : Math.round(Number(data.deposit)),
      memberId: mId
    };
    list().push(stay);
    R.setStatus(room.no, '在住');
    setGuest(room, name, stay.checkIn, stay.checkOut);
    var folio = F.create(stay.id);
    S.log('散客入住', stay.id, name + ' ' + stay.roomNo + ' 房 ' + stay.checkIn + '~' + stay.checkOut +
      ' 押金 ' + S.fmt(stay.deposit));
    return { ok: true, stay: stay, folio: folio };
  }

  /* ---------- 结算试算（唯一口径：folio.sums，chunk 9） ---------- */
  function compute(stay, actualDate) {
    var folio = F.getByStayId(stay.id) || { charges: [], payments: [] };
    var m = F.sums(stay, folio, actualDate);
    m.actualDate = actualDate;
    return m;
  }

  /* ---------- 退房 ---------- */
  function checkOut(stayId, opts) {
    var g = window.HMRoles ? window.HMRoles.guard('stay.checkout') : null;
    if (g) return g;
    var stay = getById(stayId);
    if (!stay) return { ok: false, reason: '入住记录 ' + stayId + ' 不存在' };
    if (stay.status !== '在住') {
      return { ok: false, reason: '仅“在住”状态可办理退房，该记录当前状态“' + stay.status + '”' };
    }
    opts = opts || {};
    var actualDate = opts.actualDate || today();
    if (!isDate(actualDate)) return { ok: false, reason: '离店日期格式应为 YYYY-MM-DD' };
    if (actualDate < stay.checkIn) return { ok: false, reason: '离店日期不能早于入住日 ' + stay.checkIn };
    /* 本次新增杂费 */
    var err = null;
    (opts.extraCharges || []).forEach(function (c) {
      if (err) return;
      var res = F.addCharge(stayId, c);
      if (!res.ok) err = res.reason;
    });
    if (err) return { ok: false, reason: err };
    var settlement = compute(stay, actualDate);
    settlement = {
      nights: settlement.nights, roomFee: settlement.roomFee, extraFee: settlement.extraFee,
      total: settlement.total, paid: settlement.paid, deposit: settlement.deposit, due: settlement.due
    };
    stay.status = '已离店';
    stay.actualCheckOut = actualDate;
    var room = R.getByNo(stay.roomNo);
    if (room && room.status === '在住') R.setStatus(stay.roomNo, '空脏');
    if (stay.bookingId) {
      var b = B.getById(stay.bookingId);
      if (b && b.status === '已入住') b.status = '已完成';
    }
    F.settle(stayId, settlement);
    /* 会员积分（chunk 5）：按房费计积分，¥1 = 1 分 */
    if (stay.memberId && window.HMMember) {
      window.HMMember.addPoints(stay.memberId, settlement.roomFee, '退房积分 ' + stay.id);
    }
    S.log('办理退房', stay.id, stay.guestName + ' ' + stay.roomNo + ' 房实住 ' + settlement.nights +
      ' 晚，房费 ' + S.fmt(settlement.roomFee) + ' + 杂费 ' + S.fmt(settlement.extraFee) +
      ' − 已付 ' + S.fmt(settlement.paid) + ' − 押金 ' + S.fmt(settlement.deposit) +
      ' = ' + (settlement.due >= 0 ? '应收 ' : '应退 ') + S.fmt(Math.abs(settlement.due)));
    return { ok: true, settlement: settlement, stay: stay };
  }

  /* ---------- 换房 ---------- */
  function changeRoom(stayId, newRoomNo) {
    var g = window.HMRoles ? window.HMRoles.guard('stay.changeroom') : null;
    if (g) return g;
    var stay = getById(stayId);
    if (!stay) return { ok: false, reason: '入住记录 ' + stayId + ' 不存在' };
    if (stay.status !== '在住') {
      return { ok: false, reason: '仅“在住”状态可换房，该记录当前状态“' + stay.status + '”' };
    }
    var newRoom = R.getByNo(newRoomNo);
    if (!newRoom) return { ok: false, reason: '房间 ' + newRoomNo + ' 不存在' };
    if (newRoom.no === stay.roomNo) return { ok: false, reason: '新房号与当前房号相同' };
    if (newRoom.status !== '空净') {
      return { ok: false, reason: newRoom.no + ' 房当前房态“' + newRoom.status + '”，只能换到“空净”房' };
    }
    var newRate = (R.typeById(newRoom.typeId) || { price: 0 }).price;
    /* 升级补差 = 差价 × 剩余晚数（计划离店 − 今天）；降级不退差价 */
    if (newRate > stay.rate) {
      var remaining = Math.max(0, nightsOf(today(), stay.checkOut));
      var diff = newRate - stay.rate;
      if (remaining > 0 && diff > 0) {
        var folio = F.getByStayId(stay.id) || F.create(stay.id);
        F.addCharge(stay.id, {
          type: '换房补差', amount: diff * remaining,
          note: stay.roomNo + ' → ' + newRoom.no + '，差价 ' + S.fmt(diff) + ' × ' + remaining + ' 晚'
        });
      }
    }
    var oldRoom = R.getByNo(stay.roomNo);
    if (oldRoom && oldRoom.status === '在住') R.setStatus(stay.roomNo, '空脏');
    R.setStatus(newRoom.no, '在住');
    setGuest(newRoom, stay.guestName, stay.checkIn, stay.checkOut);
    var from = stay.roomNo;
    stay.roomNo = newRoom.no;
    S.log('换房', stay.id, stay.guestName + ' ' + from + ' → ' + newRoom.no +
      (newRate > stay.rate ? '（升级，补差见账单）' : newRate < stay.rate ? '（降级，不退差价）' : '（同房型）'));
    return { ok: true, stay: stay };
  }

  /* ---------- 续住 ---------- */
  function extendStay(stayId, newCheckOut) {
    var stay = getById(stayId);
    if (!stay) return { ok: false, reason: '入住记录 ' + stayId + ' 不存在' };
    if (stay.status !== '在住') {
      return { ok: false, reason: '仅“在住”状态可续住，该记录当前状态“' + stay.status + '”' };
    }
    if (!isDate(newCheckOut)) return { ok: false, reason: '离店日期格式应为 YYYY-MM-DD' };
    if (!(newCheckOut > stay.checkOut)) {
      return { ok: false, reason: '新离店日必须晚于当前计划离店日 ' + stay.checkOut };
    }
    var cs = B.conflicts(stay.roomNo, stay.checkOut, newCheckOut, stay.bookingId);
    if (cs.length) {
      return { ok: false, reason: '延住时段 ' + stay.checkOut + ' ~ ' + newCheckOut + ' 有冲突预订 ' +
        cs.map(function (b) { return b.id; }).join('、') + '，不能续住' };
    }
    var room = R.getByNo(stay.roomNo);
    stay.checkOut = newCheckOut;
    if (room && room.guest) room.guest.checkOut = newCheckOut;
    S.log('续住', stay.id, stay.guestName + ' ' + stay.roomNo + ' 房延至 ' + newCheckOut);
    return { ok: true, stay: stay };
  }

  /* ---------- 入住退房页 ---------- */
  var ui = { co: null, chg: null, ext: null, folio: null };

  function selOptions(arr, cur, allLabel) {
    var all = allLabel ? '<option value="">' + allLabel + '</option>' : '';
    return all + arr.map(function (o) {
      return '<option value="' + S.esc(o.v) + '"' + (o.v === cur ? ' selected' : '') + '>' + S.esc(o.t) + '</option>';
    }).join('');
  }

  function vacantOpts() {
    return R.list().filter(function (r) { return r.status === '空净'; }).map(function (r) {
      var t = R.typeById(r.typeId) || { short: '' };
      return '<option value="' + r.no + '">' + r.no + ' · ' + S.esc(t.short) + ' · 空净</option>';
    }).join('');
  }

  function todayBookingsOpts() {
    return B.list().filter(function (b) { return b.status === '已预订' && b.checkIn === today(); }).map(function (b) {
      return '<option value="' + b.id + '">' + b.id + ' · ' + S.esc(b.guestName) + ' · ' + b.roomNo + ' 房</option>';
    }).join('') || '<option value="">（今日无待入住预订）</option>';
  }

  function settlementPanel(stay) {
    var m = compute(stay, today());
    var f = F.getByStayId(stay.id) || { charges: [], payments: [] };
    var html = '<div class="panel"><div class="panel-head"><span>退房结算 · ' + stay.roomNo + ' 房 ' + S.esc(stay.guestName) + '</span>' +
      '<button type="button" class="btn sm" data-act="close">关闭</button></div><div class="panel-body">';
    if (msg && !msg.ok) { html += '<div class="msg">' + S.esc(msg.text) + '</div>'; msg = null; }
    html += '<table class="grid" style="margin-bottom:12px"><tbody>' +
      '<tr><td>按今日退房算，实住晚数（' + stay.checkIn + ' → ' + today() + '）</td><td class="num">' + m.nights + ' 晚</td></tr>' +
      '<tr><td>房费（' + m.nights + ' × ' + S.fmt(stay.rate) + '）</td><td class="num">' + S.fmt(m.roomFee) + '</td></tr>' +
      '<tr><td>杂费（账单已记 ' + f.charges.length + ' 笔）</td><td class="num">' + S.fmt(m.extraFee) + '</td></tr>' +
      '<tr><td>已付</td><td class="num">-' + S.fmt(m.paid) + '</td></tr>' +
      '<tr><td>押金抵扣</td><td class="num">-' + S.fmt(stay.deposit) + '</td></tr>' +
      '<tr><td><b>' + (m.due >= 0 ? '应收' : '应退') + '</b></td><td class="num"><b>' + S.fmt(m.due) + '</b></td></tr>' +
      '</tbody></table>';
    html += '<div class="toolbar">' +
      '<label>补杂费 <select id="sCoType">' + F.CHARGE_TYPES.filter(function (t) { return t !== '房费'; }).map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></label>' +
      '<label>金额（¥）<input type="number" id="sCoAmt" min="0" step="0.01" value="0"></label>' +
      '<label>备注 <input id="sCoNote" placeholder="选填"></label>' +
      '<button type="button" class="btn" id="sCoAdd">添加杂费</button>' +
      '<label>收款方式 <select id="sCoPay">' + F.PAY_METHODS.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></label>' +
      '<label>收款金额（¥）<input type="number" id="sCoPayAmt" min="0" step="0.01" value="0"></label>' +
      '<button type="button" class="btn" id="sCoPayBtn">收款</button>' +
      '<button type="button" class="btn primary" id="sCoDo">确认退房</button>' +
      '</div></div></div>';
    return html;
  }

  function renderStay(el) {
    var stays = list().filter(function (s) { return s.status === '在住'; });
    var html = msg ? '<div class="msg' + (msg.ok ? ' ok' : '') + '">' + S.esc(msg.text) + '</div>' : '';
    msg = null;
    html += '<div class="panel"><div class="panel-head"><span>入住退房</span>' +
      '<span class="sub">在住 ' + stays.length + ' 间</span></div><div class="panel-body">';
    /* 入口 ①：预订转入住 */
    html += '<form class="bform" id="sBkForm">' +
      '<label style="grid-column:span 3">今日待入住预订 <select id="sBkSel">' + todayBookingsOpts() + '</select></label>' +
      '<button type="button" class="btn primary" id="sBkGo">预订转入住</button>' +
      '</form>';
    /* 入口 ②：散客入住 */
    html += '<form class="bform" id="sWalkinForm">' +
      '<label>姓名 <input id="sName" required></label>' +
      '<label>身份证 <input id="sId" placeholder="15 或 18 位"></label>' +
      '<label>电话 <input id="sPhone" maxlength="11" required></label>' +
      '<label>房号（仅空净）<select id="sRoom">' + vacantOpts() + '</select></label>' +
      '<label>离店日期 <input type="date" id="sOut" required></label>' +
      '<label>押金（¥）<input type="number" id="sDep" min="0" step="0.01" value="0"></label>' +
      '<button type="submit" class="btn primary">散客入住</button>' +
      '</form></div></div>';
    /* 在住列表 */
    html += '<div class="panel"><div class="panel-head"><span>在住列表</span></div>' +
      '<div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>房号</th><th>住客</th><th>电话</th><th>入住日</th><th>计划离店</th>' +
      '<th class="num">房价/晚</th><th class="num">押金</th><th>操作</th>' +
      '</tr></thead><tbody>';
    html += stays.map(function (s) {
      var t = R.typeById((R.getByNo(s.roomNo) || {}).typeId);
      return '<tr><td><b>' + s.roomNo + '</b> <span class="muted">' + S.esc(t ? t.short : '') + '</span></td>' +
        '<td>' + S.esc(s.guestName) + (s.bookingId ? ' <span class="muted">订</span>' : '') + '</td>' +
        '<td>' + S.esc(s.phone || '—') + '</td><td>' + s.checkIn + '</td><td>' + s.checkOut + '</td>' +
        '<td class="num">' + S.fmt(s.rate) + '</td><td class="num">' + S.fmt(s.deposit) + '</td>' +
        '<td><button type="button" class="btn sm" data-act="co" data-action="stay.checkout" data-id="' + s.id + '">退房</button> ' +
        '<button type="button" class="btn sm" data-act="chg" data-action="stay.changeroom" data-id="' + s.id + '">换房</button> ' +
        '<button type="button" class="btn sm" data-act="ext" data-id="' + s.id + '">续住</button> ' +
        '<button type="button" class="btn sm" data-act="folio" data-id="' + s.id + '">账单</button></td></tr>';
    }).join('');
    if (!stays.length) html += '<tr><td colspan="8" class="placeholder">当前没有在住客人</td></tr>';
    html += '</tbody></table></div></div>';
    /* 子面板 */
    if (ui.co) {
      var st = getById(ui.co);
      if (st && st.status === '在住') html += settlementPanel(st); else ui.co = null;
    }
    if (ui.chg) {
      var st2 = getById(ui.chg);
      if (st2 && st2.status === '在住') {
        html += '<div class="panel"><div class="panel-head"><span>换房 · ' + st2.roomNo + ' →</span>' +
          '<button type="button" class="btn sm" data-act="close">关闭</button></div><div class="panel-body">' +
          '<div class="toolbar"><label>新房号（仅空净）<select id="sChgRoom">' + vacantOpts() + '</select></label>' +
          '<button type="button" class="btn primary" id="sChgDo">确认换房</button>' +
          '<span class="muted">升级按差价 × 剩余晚数补差，降级不退差价</span></div></div></div>';
      } else ui.chg = null;
    }
    if (ui.ext) {
      var st3 = getById(ui.ext);
      if (st3 && st3.status === '在住') {
        html += '<div class="panel"><div class="panel-head"><span>续住 · ' + st3.roomNo + '（当前 ' + st3.checkOut + ' 离店）</span>' +
          '<button type="button" class="btn sm" data-act="close">关闭</button></div><div class="panel-body">' +
          '<div class="toolbar"><label>新离店日 <input type="date" id="sExtOut" value="' + st3.checkOut + '"></label>' +
          '<button type="button" class="btn primary" id="sExtDo">确认续住</button>' +
          '<span class="muted">房费退房时按实住晚数重算</span></div></div></div>';
      } else ui.ext = null;
    }
    if (ui.folio) {
      html += '<div id="sFolioBox"></div>';
    }
    el.innerHTML = html;
    if (ui.folio) {
      var box = el.querySelector ? el.querySelector('#sFolioBox') : null;
      if (box) F.renderFolio(box, ui.folio);
      else if (!el.querySelector) { /* 测试桩：把账单直接并入 innerHTML 便于检查 */
      }
    }
    wire(el);
  }

  function wire(el) {
    if (!el.querySelector) return; /* 测试桩环境 */
    var bk = el.querySelector('#sBkGo');
    if (bk) bk.onclick = function () {
      var id = el.querySelector('#sBkSel').value;
      if (!id) { msg = { ok: false, text: '请选择今日待入住的预订' }; return; }
      var res = checkIn({ bookingId: id });
      if (!res.ok) { msg = { ok: false, text: res.reason }; return; }
      renderStay(el);
    };
    var wf = el.querySelector('#sWalkinForm');
    if (wf) wf.onsubmit = function (ev) {
      ev.preventDefault();
      var res = checkIn({
        guestName: wf.querySelector('#sName').value,
        idCard: wf.querySelector('#sId').value,
        phone: wf.querySelector('#sPhone').value,
        roomNo: wf.querySelector('#sRoom').value,
        checkOut: wf.querySelector('#sOut').value,
        deposit: S.Y(wf.querySelector('#sDep').value || 0)
      });
      if (!res.ok) { msg = { ok: false, text: res.reason }; renderStay(el); return; }
      renderStay(el);
    };
    Array.prototype.forEach.call(el.querySelectorAll('button[data-act]'), function (btn) {
      btn.onclick = function () {
        var act = this.getAttribute('data-act'), id = this.getAttribute('data-id');
        if (act === 'close') { ui = { co: null, chg: null, ext: null, folio: null }; renderStay(el); return; }
        if (act === 'co') ui.co = id;
        else if (act === 'chg') { ui.chg = id; ui.co = null; }
        else if (act === 'ext') { ui.ext = id; ui.co = null; }
        else if (act === 'folio') { ui.folio = ui.folio === id ? null : id; ui.co = null; }
        renderStay(el);
      };
    });
    var coAdd = el.querySelector('#sCoAdd');
    if (coAdd) coAdd.onclick = function () {
      var amt = S.Y(el.querySelector('#sCoAmt').value || 0);
      var res = F.addCharge(ui.co, { type: el.querySelector('#sCoType').value, amount: amt, note: el.querySelector('#sCoNote').value });
      if (!res.ok) { msg = { ok: false, text: res.reason }; return; }
      renderStay(el);
    };
    var coPay = el.querySelector('#sCoPayBtn');
    if (coPay) coPay.onclick = function () {
      var amt = S.Y(el.querySelector('#sCoPayAmt').value || 0);
      var res = F.addPayment(ui.co, { method: el.querySelector('#sCoPay').value, amount: amt });
      if (!res.ok) { msg = { ok: false, text: res.reason }; return; }
      renderStay(el);
    };
    var coDo = el.querySelector('#sCoDo');
    if (coDo) coDo.onclick = function () {
      var res = checkOut(ui.co);
      if (!res.ok) { msg = { ok: false, text: res.reason }; renderStay(el); return; }
      ui.co = null;
      ui.folio = res.stay.id;
      renderStay(el);
    };
    var chgDo = el.querySelector('#sChgDo');
    if (chgDo) chgDo.onclick = function () {
      var res = changeRoom(ui.chg, el.querySelector('#sChgRoom').value);
      if (!res.ok) { msg = { ok: false, text: res.reason }; return; }
      ui.chg = null;
      renderStay(el);
    };
    var extDo = el.querySelector('#sExtDo');
    if (extDo) extDo.onclick = function () {
      var res = extendStay(ui.ext, el.querySelector('#sExtOut').value);
      if (!res.ok) { msg = { ok: false, text: res.reason }; return; }
      ui.ext = null;
      renderStay(el);
    };
  }

  function setUi(f) { ui = { co: (f && f.co) || null, chg: (f && f.chg) || null, ext: (f && f.ext) || null, folio: (f && f.folio) || null }; }

  window.HMStay = {
    list: list, getById: getById, checkIn: checkIn, checkOut: checkOut,
    changeRoom: changeRoom, extendStay: extendStay, renderStay: renderStay, setUi: setUi
  };
})();
