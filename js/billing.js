/* 收银结算：收款 / 尾款 / 退押金 / 挂账 / 发票 */
(function () {
  'use strict';
  var S = window.HMStore, R = window.HMRooms, F = window.HMFolio, ST = window.HMStay;

  var METHODS = F.PAY_METHODS;   /* 现金 / 微信 / 支付宝 / 刷卡 */
  var KINDS = F.PAY_KINDS;       /* 押金 / 房费 / 杂费 / 尾款 / 退款 */
  var DAY = 86400000;

  function today() { return (S.state.settings && S.state.settings.bizDate) || S.BIZ_DATE; }
  function folios() { return S.state.folios || (S.state.folios = []); }
  function receivables() { return S.state.receivables || (S.state.receivables = []); }
  function invoices() { return S.state.invoices || (S.state.invoices = []); }
  function getReceivable(id) {
    var rs = receivables();
    for (var i = 0; i < rs.length; i++) if (rs[i].id === id) return rs[i];
    return null;
  }
  function getInvoice(id) {
    var is = invoices();
    for (var i = 0; i < is.length; i++) if (is[i].id === id) return is[i];
    return null;
  }
  function nextId(prefix, arr) {
    var date = today().replace(/-/g, ''), n = 0;
    var re = new RegExp('^' + prefix + '-(\\d{8})-(\\d{4})$');
    arr.forEach(function (x) {
      var m = re.exec(x.id || '');
      if (m && m[1] === date) n = Math.max(n, Number(m[2]));
    });
    return prefix + '-' + date + '-' + ('0000' + (n + 1)).slice(-4);
  }

  /* 已结算 folio 上结算之后发生的 尾款/退款 合计（退款为负数；用 after 标记区分结算前后的款项） */
  function postSettlePaid(f) {
    var s = 0;
    (f.payments || []).forEach(function (p) {
      if (p.after) s += p.amount;
    });
    return s;
  }
  function pushPayment(f, p, after) {
    if (after) p.after = 1;
    f.payments.push(p);
    return p;
  }

  /* 当前应收（唯一口径 folio.sums，chunk 9）：未结算按计划离店日预计；已结算用 settlement.due − 结算后收付 */
  function currentDue(stayId) {
    var stay = ST.getById(stayId);
    var folio = F.getByStayId(stayId);
    if (!stay || !folio) return 0;
    var m = F.sums(stay, folio);
    return m.estimated ? m.due : m.due - postSettlePaid(folio);
  }

  /* ---------- 收款 ---------- */
  function recordPayment(stayId, method, amount, kind) {
    var g = window.HMRoles ? window.HMRoles.guard('billing.pay') : null;
    if (g) return g;
    var stay = ST.getById(stayId);
    if (!stay) return { ok: false, reason: '入住记录 ' + stayId + ' 不存在' };
    var folio = F.getByStayId(stayId);
    if (!folio) return { ok: false, reason: '该入住没有账单' };
    if (METHODS.indexOf(method) < 0) return { ok: false, reason: '支付方式必须是 现金 / 微信 / 支付宝 / 刷卡' };
    var amt = Math.round(Number(amount));
    if (!isFinite(amt) || amt <= 0) return { ok: false, reason: '收款金额必须大于 0' };
    kind = kind || '房费';
    if (KINDS.indexOf(kind) < 0) return { ok: false, reason: '未知款项类型“' + kind + '”' };
    if (folio.hung) return { ok: false, reason: '该账单已挂账，请先结清挂账' };
    var due = currentDue(stayId);
    if (due <= 0) {
      return { ok: false, reason: folio.status === '已结算' ? '账单已收清，不能再收款' : '当前无应收（' + S.fmt(due) + '），不能收款' };
    }
    if (amt > due) return { ok: false, reason: '超收：当前应收 ' + S.fmt(due) + '，收款 ' + S.fmt(amt) };
    pushPayment(folio, { method: method, amount: amt, date: today(), kind: kind }, folio.status === '已结算');
    S.log('收款', folio.id, method + ' ' + S.fmt(amt) + '（' + kind + '），余应收 ' + S.fmt(currentDue(stayId)));
    return { ok: true, due: currentDue(stayId), folio: folio };
  }

  /* 退房结算后一键收尾款：仅 已结算 且 due > 0；挂账的走挂账结清 */
  function settleAndPay(stayId, method) {
    var g = window.HMRoles ? window.HMRoles.guard('billing.pay') : null;
    if (g) return g;
    var stay = ST.getById(stayId);
    if (!stay) return { ok: false, reason: '入住记录 ' + stayId + ' 不存在' };
    var folio = F.getByStayId(stayId);
    if (!folio) return { ok: false, reason: '该入住没有账单' };
    if (METHODS.indexOf(method) < 0) return { ok: false, reason: '支付方式必须是 现金 / 微信 / 支付宝 / 刷卡' };
    if (folio.status !== '已结算') return { ok: false, reason: '账单未结算，请先在入住退房页办理退房' };
    if (folio.hung) return { ok: false, reason: '该账单已挂账，请通过挂账结清' };
    var due = currentDue(stayId);
    if (due < 0) return { ok: false, reason: '应退客人 ' + S.fmt(-due) + '，请走退押金，没有尾款可收' };
    if (due === 0) return { ok: false, reason: '账单已收清，没有尾款可收' };
    pushPayment(folio, { method: method, amount: due, date: today(), kind: '尾款' }, true);
    S.log('收尾款', folio.id, method + ' ' + S.fmt(due) + '，账单收清');
    return { ok: true, paid: due, due: currentDue(stayId) };
  }

  /* 退押金：仅 已结算；due ≥ 0 说明押金已全部抵扣，无可退；每张账单只能退一次 */
  function refundDeposit(stayId, method) {
    var g = window.HMRoles ? window.HMRoles.guard('billing.refund') : null;
    if (g) return g;
    var stay = ST.getById(stayId);
    if (!stay) return { ok: false, reason: '入住记录 ' + stayId + ' 不存在' };
    var folio = F.getByStayId(stayId);
    if (!folio) return { ok: false, reason: '该入住没有账单' };
    if (METHODS.indexOf(method) < 0) return { ok: false, reason: '退款方式必须是 现金 / 微信 / 支付宝 / 刷卡' };
    if (folio.status !== '已结算') return { ok: false, reason: '账单未结算，不能退押金' };
    if (folio.refunded) return { ok: false, reason: '押金已退过，同一账单只能退一次' };
    var due = currentDue(stayId);
    if (due >= 0) return { ok: false, reason: '押金已抵扣，无可退金额' };
    var refund = -due;
    pushPayment(folio, { method: method, amount: -refund, date: today(), kind: '退款' }, true);
    folio.refunded = true;
    S.log('退押金', folio.id, method + ' 退 ' + S.fmt(refund));
    return { ok: true, refund: refund, due: currentDue(stayId) };
  }

  /* ---------- 挂账 ---------- */
  function hangAccount(stayId, company) {
    var g = window.HMRoles ? window.HMRoles.guard('billing.pay') : null;
    if (g) return g;
    var stay = ST.getById(stayId);
    if (!stay) return { ok: false, reason: '入住记录 ' + stayId + ' 不存在' };
    var folio = F.getByStayId(stayId);
    if (!folio) return { ok: false, reason: '该入住没有账单' };
    if (folio.status !== '已结算') return { ok: false, reason: '账单未结算，不能挂账' };
    if (folio.hung) return { ok: false, reason: '该账单已挂账' };
    if (!company || !String(company).trim()) return { ok: false, reason: '请填写挂账公司' };
    var due = currentDue(stayId);
    if (due <= 0) return { ok: false, reason: '当前无应收（' + S.fmt(due) + '），无可挂账金额' };
    var ar = {
      id: nextId('AR', receivables()), stayId: stayId, company: String(company).trim(),
      amount: due, status: '未结', createdAt: today()
    };
    receivables().push(ar);
    folio.hung = true;
    S.log('挂账', ar.id, ar.company + ' ' + S.fmt(due));
    return { ok: true, receivable: ar };
  }

  function settleReceivable(id, method) {
    var g = window.HMRoles ? window.HMRoles.guard('billing.pay') : null;
    if (g) return g;
    var ar = getReceivable(id);
    if (!ar) return { ok: false, reason: '挂账 ' + id + ' 不存在' };
    if (ar.status !== '未结') return { ok: false, reason: '挂账已结清，不能重复结' };
    if (METHODS.indexOf(method) < 0) return { ok: false, reason: '支付方式必须是 现金 / 微信 / 支付宝 / 刷卡' };
    var folio = F.getByStayId(ar.stayId);
    if (folio) pushPayment(folio, { method: method, amount: ar.amount, date: today(), kind: '尾款' }, true);
    ar.status = '已结';
    ar.settledAt = today();
    S.log('结挂账', ar.id, ar.company + ' ' + S.fmt(ar.amount) + '（' + method + '）');
    return { ok: true, receivable: ar };
  }

  /* ---------- 发票 ---------- */
  function issueInvoice(stayId, data) {
    var g = window.HMRoles ? window.HMRoles.guard('billing.invoice') : null;
    if (g) return g;
    data = data || {};
    var stay = ST.getById(stayId);
    if (!stay) return { ok: false, reason: '入住记录 ' + stayId + ' 不存在' };
    var folio = F.getByStayId(stayId);
    if (!folio) return { ok: false, reason: '该入住没有账单' };
    var title = String(data.title || '').trim();
    if (!title) return { ok: false, reason: '发票抬头必填' };
    var type = data.type || '普票';
    if (['普票', '专票'].indexOf(type) < 0) return { ok: false, reason: '发票类型必须是 普票 / 专票' };
    var taxId = String(data.taxId || '').trim();
    if (type === '专票' && !taxId) return { ok: false, reason: '专票必须填写税号' };
    var dup = invoices().filter(function (x) { return x.folioId === folio.id && x.status !== '已作废'; })[0];
    if (dup) return { ok: false, reason: '该账单已开票 ' + dup.id + '，如需重开请先作废' };
    var amount = F.sums(stay, folio).total;
    var inv = {
      id: nextId('FP', invoices()), stayId: stayId, folioId: folio.id,
      title: title, taxId: taxId, type: type, amount: amount, status: '正常', createdAt: today()
    };
    invoices().push(inv);
    S.log('开票', inv.id, title + ' ' + type + ' ' + S.fmt(amount));
    return { ok: true, invoice: inv };
  }

  function voidInvoice(id) {
    var inv = getInvoice(id);
    if (!inv) return { ok: false, reason: '发票 ' + id + ' 不存在' };
    if (inv.status === '已作废') return { ok: false, reason: '发票已作废，不能重复作废' };
    inv.status = '已作废';
    S.log('作废发票', inv.id, inv.title + ' ' + S.fmt(inv.amount));
    return { ok: true, invoice: inv };
  }

  /* ---------- 今日收款汇总（退款单列） ---------- */
  function todaySummary() {
    var d = today();
    var byMethod = { '现金': 0, '微信': 0, '支付宝': 0, '刷卡': 0 };
    var total = 0, refunds = 0, count = 0;
    folios().forEach(function (f) {
      (f.payments || []).forEach(function (p) {
        if (p.date !== d) return;
        if (p.amount > 0) {
          byMethod[p.method] = (byMethod[p.method] || 0) + p.amount;
          total += p.amount;
          count++;
        } else {
          refunds += -p.amount;
        }
      });
    });
    return { byMethod: byMethod, total: total, refunds: refunds, count: count };
  }

  /* ---------- 收银结算页 ---------- */
  var msg = null;  /* 页内提示条，避免原生弹窗（chunk 9） */
  var ui = { act: null, id: null }; /* 行内小表单：act = pay/refund/hang/arsettle */

  function methodOpts() {
    return METHODS.map(function (m) { return '<option>' + m + '</option>'; }).join('');
  }

  function actionPanel() {
    if (!ui.act) return '';
    var id = ui.id;
    var titles = { pay: '收款', refund: '退押金', hang: '挂账', arsettle: '结挂账' };
    var html = '<div class="panel"><div class="panel-head"><span>' + titles[ui.act] + (id ? ' · ' + S.esc(id) : '') + '</span>' +
      '<button type="button" class="btn sm" data-act="cancelForm">关闭</button></div><div class="panel-body">';
    if (msg && !msg.ok) { html += '<div class="msg">' + S.esc(msg.text) + '</div>'; msg = null; }
    if (ui.act === 'pay') {
      html += '<div class="toolbar"><label>支付方式 <select id="paMethod">' + methodOpts() + '</select></label>' +
        '<label>金额（¥）<input type="number" id="paAmount" min="0" step="0.01" value="' + (currentDue(id) / 100).toFixed(2) + '"></label>' +
        '<button type="button" class="btn primary" data-act="payDo" data-id="' + id + '">确认收款</button>' +
        '<span class="muted">当前应收 ' + S.fmt(currentDue(id)) + '，不允许超收</span></div>';
    } else if (ui.act === 'refund') {
      html += '<div class="toolbar"><label>退款方式 <select id="paMethod">' + methodOpts() + '</select></label>' +
        '<button type="button" class="btn primary" data-act="refundDo" data-id="' + id + '">确认退款</button>' +
        '<span class="muted">可退 ' + S.fmt(-currentDue(id)) + '，同一账单只能退一次</span></div>';
    } else if (ui.act === 'hang') {
      html += '<div class="toolbar"><label>挂账公司 <input id="paCompany" placeholder="公司全称"></label>' +
        '<button type="button" class="btn primary" data-act="hangDo" data-id="' + id + '">确认挂账</button>' +
        '<span class="muted">把应收 ' + S.fmt(currentDue(id)) + ' 转成应收账款</span></div>';
    } else if (ui.act === 'arsettle') {
      html += '<div class="toolbar"><label>结账方式 <select id="paMethod">' + methodOpts() + '</select></label>' +
        '<button type="button" class="btn primary" data-act="arDo" data-id="' + id + '">确认结账</button></div>';
    }
    return html + '</div></div>';
  }

  function payCard(cls, label, value, note) {
    return '<div class="card ' + cls + '"><div class="label">' + label + '</div>' +
      '<div class="value">' + value + '</div><div class="note">' + (note || '&nbsp;') + '</div></div>';
  }

  function renderBilling(el) {
    var sum = todaySummary();
    var html = msg && !ui.act ? '<div class="msg' + (msg.ok ? ' ok' : '') + '">' + S.esc(msg.text) + '</div>' : '';
    msg = null;
    html += '<div class="cards" style="grid-template-columns:repeat(5,1fr)">' +
      payCard('c-vc', '现金', S.fmt(sum.byMethod['现金'])) +
      payCard('c-occ', '微信', S.fmt(sum.byMethod['微信'])) +
      payCard('c-rsv', '支付宝', S.fmt(sum.byMethod['支付宝'])) +
      payCard('c-vd', '刷卡', S.fmt(sum.byMethod['刷卡'])) +
      payCard('c-rate', '今日收款合计', S.fmt(sum.total), '退款 ' + S.fmt(sum.refunds) + ' · ' + sum.count + ' 笔') +
      '</div>';
    html += actionPanel();

    /* 待收款：应收 > 0 且未挂账 */
    var open = folios().filter(function (f) {
      return !f.hung && currentDue(f.stayId) > 0;
    });
    html += '<div class="panel"><div class="panel-head"><span>待收款</span>' +
      '<span class="sub">' + open.length + ' 笔</span></div><div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>账单号</th><th>房号</th><th>住客</th><th>状态</th><th class="num">应收</th><th>操作</th>' +
      '</tr></thead><tbody>';
    html += open.map(function (f) {
      var stay = ST.getById(f.stayId) || { roomNo: '—', guestName: '—' };
      return '<tr><td>' + S.esc(f.id) + '</td><td><b>' + stay.roomNo + '</b></td><td>' + S.esc(stay.guestName) + '</td>' +
        '<td><span class="badge ' + (f.status === '已结算' ? 'st-mt' : 'st-rsv') + '">' + S.esc(f.status) + '</span></td>' +
        '<td class="num"><b>' + S.fmt(currentDue(f.stayId)) + '</b></td>' +
        '<td><button type="button" class="btn sm" data-act="pay" data-action="billing.pay" data-id="' + f.stayId + '">收款</button> ' +
        '<button type="button" class="btn sm" data-act="hang" data-action="billing.pay" data-id="' + f.stayId + '">挂账</button></td></tr>';
    }).join('');
    if (!open.length) html += '<tr><td colspan="6" class="placeholder">暂无待收款账单</td></tr>';
    html += '</tbody></table></div></div>';

    /* 待退押金：已结算且应收 < 0 */
    var refunds = folios().filter(function (f) {
      return f.status === '已结算' && !f.refunded && currentDue(f.stayId) < 0;
    });
    html += '<div class="panel"><div class="panel-head"><span>待退押金</span>' +
      '<span class="sub">' + refunds.length + ' 笔</span></div><div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>账单号</th><th>房号</th><th>住客</th><th class="num">可退金额</th><th>操作</th>' +
      '</tr></thead><tbody>';
    html += refunds.map(function (f) {
      var stay = ST.getById(f.stayId) || { roomNo: '—', guestName: '—' };
      return '<tr><td>' + S.esc(f.id) + '</td><td><b>' + stay.roomNo + '</b></td><td>' + S.esc(stay.guestName) + '</td>' +
        '<td class="num"><b>' + S.fmt(-currentDue(f.stayId)) + '</b></td>' +
        '<td><button type="button" class="btn sm" data-act="refund" data-action="billing.refund" data-id="' + f.stayId + '">退押金</button></td></tr>';
    }).join('');
    if (!refunds.length) html += '<tr><td colspan="5" class="placeholder">暂无待退押金</td></tr>';
    html += '</tbody></table></div></div>';

    /* 发票 */
    html += '<div class="panel"><div class="panel-head"><span>发票</span>' +
      '<span class="sub">' + invoices().length + ' 张</span></div><div class="panel-body">';
    html += '<form class="bform" id="invForm">' +
      '<label>入住 <select id="invStay">' + ST.list().map(function (s) {
        return '<option value="' + s.id + '">' + s.roomNo + ' · ' + S.esc(s.guestName) + '（' + s.status + '）</option>';
      }).join('') + '</select></label>' +
      '<label>抬头 <input id="invTitle" required></label>' +
      '<label>类型 <select id="invType"><option>普票</option><option>专票</option></select></label>' +
      '<label>税号（专票必填）<input id="invTax"></label>' +
      '<button type="submit" class="btn primary">开票</button>' +
      '</form></div><div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>发票号</th><th>抬头</th><th>类型</th><th>税号</th><th class="num">金额</th><th>状态</th><th>操作</th>' +
      '</tr></thead><tbody>';
    html += invoices().map(function (inv) {
      return '<tr><td>' + S.esc(inv.id) + '</td><td>' + S.esc(inv.title) + '</td><td>' + S.esc(inv.type) + '</td>' +
        '<td class="muted">' + (inv.taxId ? S.esc(inv.taxId) : '—') + '</td>' +
        '<td class="num">' + S.fmt(inv.amount) + '</td>' +
        '<td><span class="badge ' + (inv.status === '已作废' ? 'st-mt' : 'st-vc') + '">' + S.esc(inv.status) + '</span></td>' +
        '<td>' + (inv.status !== '已作废'
          ? '<button type="button" class="btn sm" data-act="void" data-action="billing.invoice" data-id="' + inv.id + '">作废</button>' : '') + '</td></tr>';
    }).join('');
    html += '</tbody></table></div></div>';

    /* 挂账 */
    html += '<div class="panel"><div class="panel-head"><span>挂账</span>' +
      '<span class="sub">' + receivables().length + ' 笔 · 未结 ' +
      receivables().filter(function (a) { return a.status === '未结'; }).length + ' 笔</span></div>' +
      '<div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>单号</th><th>公司</th><th class="num">金额</th><th>状态</th><th>创建</th><th>操作</th>' +
      '</tr></thead><tbody>';
    html += receivables().map(function (a) {
      return '<tr><td>' + S.esc(a.id) + '</td><td>' + S.esc(a.company) + '</td>' +
        '<td class="num"><b>' + S.fmt(a.amount) + '</b></td>' +
        '<td><span class="badge ' + (a.status === '未结' ? 'st-rsv' : 'st-vc') + '">' + S.esc(a.status) + '</span></td>' +
        '<td class="muted">' + S.esc(a.createdAt) + '</td>' +
        '<td>' + (a.status === '未结'
          ? '<button type="button" class="btn sm" data-act="arsettle" data-action="billing.pay" data-id="' + a.id + '">结账</button>' : '') + '</td></tr>';
    }).join('');
    if (!receivables().length) html += '<tr><td colspan="6" class="placeholder">暂无挂账</td></tr>';
    html += '</tbody></table></div></div>';
    el.innerHTML = html;
    wire(el);
  }

  function wire(el) {
    if (!el.querySelector) return; /* 测试桩环境 */
    /* 行内小表单（chunk 9：不再用 prompt/confirm/alert） */
    Array.prototype.forEach.call(el.querySelectorAll('button[data-act]'), function (btn) {
      btn.onclick = function () {
        var act = this.getAttribute('data-act'), id = this.getAttribute('data-id');
        var res;
        if (act === 'cancelForm') {
          ui = { act: null, id: null };
        } else if (act === 'pay' || act === 'refund' || act === 'hang' || act === 'arsettle') {
          ui = { act: act, id: id };
        } else if (act === 'void') {
          res = voidInvoice(id); /* 直接执行，不再 confirm */
        } else if (act === 'payDo') {
          res = recordPayment(id, el.querySelector('#paMethod').value, S.Y(el.querySelector('#paAmount').value || 0), '尾款');
          if (res.ok) ui = { act: null, id: null };
        } else if (act === 'refundDo') {
          res = refundDeposit(id, el.querySelector('#paMethod').value);
          if (res.ok) ui = { act: null, id: null };
        } else if (act === 'hangDo') {
          res = hangAccount(id, el.querySelector('#paCompany').value);
          if (res.ok) ui = { act: null, id: null };
        } else if (act === 'arDo') {
          res = settleReceivable(id, el.querySelector('#paMethod').value);
          if (res.ok) ui = { act: null, id: null };
        }
        if (res && !res.ok) { msg = { ok: false, text: res.reason }; }
        renderBilling(el);
      };
    });
    var f = el.querySelector('#invForm');
    if (f) f.onsubmit = function (ev) {
      ev.preventDefault();
      var res = issueInvoice(f.querySelector('#invStay').value, {
        title: f.querySelector('#invTitle').value,
        type: f.querySelector('#invType').value,
        taxId: f.querySelector('#invTax').value
      });
      if (!res.ok) { msg = { ok: false, text: res.reason }; renderBilling(el); return; }
      renderBilling(el);
    };
  }

  window.HMBilling = {
    KINDS: KINDS, METHODS: METHODS,
    currentDue: currentDue, recordPayment: recordPayment, settleAndPay: settleAndPay,
    refundDeposit: refundDeposit, hangAccount: hangAccount, settleReceivable: settleReceivable,
    issueInvoice: issueInvoice, voidInvoice: voidInvoice, todaySummary: todaySummary,
    renderBilling: renderBilling
  };
})();
