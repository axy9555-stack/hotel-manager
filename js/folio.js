/* 账单（folio） */
(function () {
  'use strict';
  var S = window.HMStore, R = window.HMRooms;

  var CHARGE_TYPES = ['房费', '餐饮', '洗衣', '迷你吧', '赔偿', '换房补差', '其他'];
  var PAY_METHODS = ['现金', '微信', '支付宝', '刷卡'];
  /* 款项类型（chunk 6）：旧数据没有 kind 的按 房费 处理 */
  var PAY_KINDS = ['押金', '房费', '杂费', '尾款', '退款'];
  function kindOf(p) { return (p && PAY_KINDS.indexOf(p.kind) >= 0) ? p.kind : '房费'; }

  function list() { return S.state.folios || (S.state.folios = []); }
  function today() { return (S.state.settings && S.state.settings.bizDate) || S.BIZ_DATE; }
  function getById(id) {
    var fs = list();
    for (var i = 0; i < fs.length; i++) if (fs[i].id === id) return fs[i];
    return null;
  }
  function getByStayId(stayId) {
    var fs = list(), found = null;
    for (var i = 0; i < fs.length; i++) if (fs[i].stayId === stayId) found = fs[i];
    return found;
  }
  function nextId() {
    var date = today().replace(/-/g, ''), n = 0;
    list().forEach(function (f) {
      var m = /^FO-(\d{8})-(\d{4})$/.exec(f.id || '');
      if (m && m[1] === date) n = Math.max(n, Number(m[2]));
    });
    return 'FO-' + date + '-' + ('0000' + (n + 1)).slice(-4);
  }

  function create(stayId) {
    var f = { id: nextId(), stayId: stayId, charges: [], payments: [], status: '未结算' };
    list().push(f);
    S.log('新建账单', f.id, 'stay ' + stayId);
    return f;
  }

  function addCharge(stayId, charge) {
    var f = getByStayId(stayId);
    if (!f) return { ok: false, reason: '该入住没有账单' };
    if (f.status !== '未结算') return { ok: false, reason: '账单已结算，不能再添加杂费' };
    charge = charge || {};
    if (CHARGE_TYPES.indexOf(charge.type) < 0) return { ok: false, reason: '未知费用类型“' + charge.type + '”' };
    var amt = Math.round(Number(charge.amount));
    if (!isFinite(amt) || amt <= 0) return { ok: false, reason: '杂费金额必须大于 0' };
    f.charges.push({ type: charge.type, amount: amt, note: charge.note || '', date: charge.date || today() });
    S.log('账单杂费', f.id, charge.type + ' ' + S.fmt(amt) + (charge.note ? '（' + charge.note + '）' : ''));
    return { ok: true, folio: f };
  }

  function addPayment(stayId, payment) {
    var f = getByStayId(stayId);
    if (!f) return { ok: false, reason: '该入住没有账单' };
    if (f.status !== '未结算') return { ok: false, reason: '账单已结算，不能再收款' };
    payment = payment || {};
    if (PAY_METHODS.indexOf(payment.method) < 0) return { ok: false, reason: '未知收款方式“' + payment.method + '”' };
    var amt = Math.round(Number(payment.amount));
    if (!isFinite(amt) || amt <= 0) return { ok: false, reason: '收款金额必须大于 0' };
    f.payments.push({ method: payment.method, amount: amt, date: payment.date || today(), kind: kindOf(payment) });
    S.log('账单收款', f.id, payment.method + ' ' + S.fmt(amt));
    return { ok: true, folio: f };
  }

  /* 由 stay.js 的 checkOut 调用 */
  function settle(stayId, settlement) {
    var f = getByStayId(stayId);
    if (!f) return null;
    f.status = '已结算';
    f.settlement = settlement;
    return f;
  }

  /* ---------- 账单明细页 ---------- */
  /* 唯一口径（chunk 9 / 修复轮 2）：已结算直接用 settlement；未结算默认按营业日（实住截至今天）算，
     与结算面板、billing.currentDue 完全一致；asOfDate 可显式指定（退房试算传实际离店日、计划口径传计划离店日），标 estimated */
  function sums(stay, folio, asOfDate) {
    if (folio.status === '已结算' && folio.settlement) {
      var st = folio.settlement;
      return {
        nights: st.nights, roomFee: st.roomFee, extraFee: st.extraFee, paid: st.paid,
        deposit: st.deposit, total: st.total, due: st.due, estimated: false
      };
    }
    var out = asOfDate || today();
    var nights = Math.max(1, Math.round(
      (new Date(out + 'T00:00:00') - new Date(stay.checkIn + 'T00:00:00')) / 86400000));
    var roomFee = nights * stay.rate, extraFee = 0, paid = 0;
    (folio.charges || []).forEach(function (c) { extraFee += c.amount; });
    (folio.payments || []).forEach(function (p) { paid += p.amount; });
    var total = roomFee + extraFee;
    return {
      nights: nights, roomFee: roomFee, extraFee: extraFee, paid: paid,
      deposit: stay.deposit, total: total, due: total - paid - stay.deposit, estimated: true
    };
  }

  function renderFolio(el, stayId) {
    var ST = window.HMStay;
    var stay = ST && ST.getById(stayId);
    var f = getByStayId(stayId);
    if (!stay || !f) {
      el.innerHTML = '<div class="panel"><div class="placeholder">没有找到该入住的账单</div></div>';
      return;
    }
    var m = sums(stay, f);
    var room = R.getByNo(stay.roomNo);
    var t = room ? (R.typeById(room.typeId) || { name: '' }) : { name: '' };
    /* 计划口径纯提示：按计划离店日住满的晚数与预计总房费，不参与应收计算 */
    var planNights = Math.max(0, Math.round(
      (new Date(stay.checkOut + 'T00:00:00') - new Date(stay.checkIn + 'T00:00:00')) / 86400000));
    var planRoomFee = planNights * stay.rate;
    var planNote = m.estimated
      ? '<div class="muted" style="padding:8px 16px 0">预计：按计划离店日 ' + stay.checkOut + ' 住满共 ' + planNights +
        ' 晚，预计总房费 ' + S.fmt(planRoomFee) + '（仅供参考，退房时按实住晚数结算）</div>'
      : '';
    var nightsLabel = m.estimated
      ? '实住 ' + m.nights + ' 晚（截至营业日 ' + today() + '，未结算）'
      : '实住 ' + m.nights + ' 晚' + (stay.actualCheckOut ? '（' + stay.actualCheckOut + ' 离店）' : '');
    var html = '<div class="panel"><div class="panel-head"><span>账单 ' + S.esc(f.id) + '</span>' +
      '<span class="sub">' + stay.roomNo + ' ' + S.esc(t.name) + ' · ' + S.esc(stay.guestName) +
      ' · ' + stay.checkIn + ' 入住 · ' + nightsLabel + ' · <span class="badge ' +
      (f.status === '已结算' ? 'st-mt' : 'st-rsv') + '">' + S.esc(f.status) + '</span></span></div>' +
      planNote +
      '<div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>项目</th><th>说明</th><th>日期</th><th class="num">金额</th></tr></thead><tbody>';
    var i, d;
    for (i = 1; i <= m.nights; i++) {
      d = new Date(new Date(stay.checkIn + 'T00:00:00').getTime() + (i - 1) * 86400000);
      var ds = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
      html += '<tr><td>房费</td><td class="muted">第 ' + i + ' 晚 · ' + S.fmt(stay.rate) + '/晚</td>' +
        '<td class="muted">' + ds + '</td><td class="num">' + S.fmt(stay.rate) + '</td></tr>';
    }
    f.charges.forEach(function (c) {
      html += '<tr><td>' + S.esc(c.type) + '</td><td class="muted">' + S.esc(c.note || '—') + '</td>' +
        '<td class="muted">' + S.esc(c.date) + '</td><td class="num">' + S.fmt(c.amount) + '</td></tr>';
    });
    if (stay.deposit) {
      html += '<tr><td>押金</td><td class="muted">抵扣房费/杂费</td><td class="muted">' + S.esc(stay.checkIn) +
        '</td><td class="num">-' + S.fmt(stay.deposit) + '</td></tr>';
    }
    f.payments.forEach(function (p) {
      html += '<tr><td>已付（' + S.esc(p.method) + '）</td><td class="muted">预付</td>' +
        '<td class="muted">' + S.esc(p.date) + '</td><td class="num">-' + S.fmt(p.amount) + '</td></tr>';
    });
    html += '</tbody><tfoot>' +
      '<tr><td colspan="3">房费小计（' + m.nights + ' 晚 × ' + S.fmt(stay.rate) + '）</td><td class="num">' + S.fmt(m.roomFee) + '</td></tr>' +
      '<tr><td colspan="3">杂费小计</td><td class="num">' + S.fmt(m.extraFee) + '</td></tr>' +
      '<tr><td colspan="3">费用合计</td><td class="num">' + S.fmt(m.total) + '</td></tr>' +
      '<tr><td colspan="3">已付合计（含押金抵扣）</td><td class="num">-' + S.fmt(m.paid + stay.deposit) + '</td></tr>' +
      '<tr><td colspan="3"><b>' + (m.due >= 0 ? '应收（客人补交）' : '应退（退给客人）') + '</b></td>' +
      '<td class="num"><b>' + S.fmt(m.due) + '</b></td></tr>' +
      '</tfoot></table></div></div>';
    el.innerHTML = html;
  }

  window.HMFolio = {
    CHARGE_TYPES: CHARGE_TYPES, PAY_METHODS: PAY_METHODS, PAY_KINDS: PAY_KINDS, kindOf: kindOf,
    list: list, getById: getById, getByStayId: getByStayId,
    create: create, addCharge: addCharge, addPayment: addPayment, settle: settle,
    sums: sums, renderFolio: renderFolio
  };
})();
