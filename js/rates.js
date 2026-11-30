/* 房价日历 */
(function () {
  'use strict';
  var S = window.HMStore, R = window.HMRooms;

  var WEEKEND_PCT = 0.20; /* 周五、周六 */
  var DOW = ['日', '一', '二', '三', '四', '五', '六'];

  function holidays() { return S.state.holidays || (S.state.holidays = []); }
  function overrides() { return S.state.rateOverrides || (S.state.rateOverrides = {}); }
  function okey(typeId, date) { return typeId + '|' + date; }

  /* 规则：手动调价 > 节假日 +pct > 周末 +20% > 平日原价；周末与节假日重叠取高者 */
  function getRate(typeId, date) {
    var t = R.typeById(typeId);
    if (!t) return { price: 0, reason: '未知房型' };
    var ov = overrides()[okey(typeId, date)];
    if (ov != null) return { price: ov, reason: '手动调价' };
    var h = holidays().filter(function (x) { return x.date === date; })[0];
    var dow = new Date(date + 'T00:00:00').getDay();
    var isWeekend = dow === 5 || dow === 6;
    var pct = 0, reason = '平日';
    if (h) { pct = (h.pct == null ? 0.30 : h.pct); reason = h.name; }
    if (isWeekend && pct < WEEKEND_PCT) { pct = WEEKEND_PCT; if (!h) reason = '周末'; }
    return { price: Math.round(t.price * (1 + pct)), reason: reason };
  }

  function setOverride(typeId, date, priceCents) {
    var g = window.HMRoles ? window.HMRoles.guard('rates.override') : null;
    if (g) return g;
    if (!R.typeById(typeId)) return { ok: false, reason: '未知房型' };
    var amt = Math.round(Number(priceCents));
    if (!isFinite(amt) || amt <= 0) return { ok: false, reason: '调后价必须大于 0' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return { ok: false, reason: '日期格式应为 YYYY-MM-DD' };
    overrides()[okey(typeId, date)] = amt;
    S.log('手动调价', typeId, date + ' → ' + S.fmt(amt) + '/晚');
    return { ok: true };
  }

  function removeOverride(typeId, date) {
    var k = okey(typeId, date);
    if (overrides()[k] == null) return { ok: false, reason: '该日期没有手动调价' };
    delete overrides()[k];
    S.log('取消调价', typeId, date);
    return { ok: true };
  }

  function calendar(typeId, year, month) {
    var days = new Date(year, month, 0).getDate();
    var out = [];
    for (var d = 1; d <= days; d++) {
      var date = year + '-' + ('0' + month).slice(-2) + '-' + ('0' + d).slice(-2);
      var r = getRate(typeId, date);
      out.push({ date: date, price: r.price, reason: r.reason });
    }
    return out;
  }

  /* ---------- 房价日历页 ---------- */
  var cur = { typeId: 'STD', ym: '2026-12' };

  function reasonClass(reason) {
    if (reason === '手动调价') return 'st-occ';
    if (reason === '周末') return 'st-rsv';
    if (reason === '平日') return '';
    return 'st-vd'; /* 节假日名 */
  }

  function renderRates(el) {
    var p = /^(\d{4})-(\d{2})$/.exec(cur.ym || '') || [null, '2026', '12'];
    var y = Number(p[1]), m = Number(p[2]);
    var cal = calendar(cur.typeId, y, m);
    var t = R.typeById(cur.typeId) || { name: '' };
    var html = '<div class="panel"><div class="panel-head"><span>房价日历 · ' + S.esc(t.name) + ' ' + cur.ym + '</span>' +
      '<span class="sub"><a href="#/members">← 会员管理</a> · 周五/周六 +20% · 节假日 +30%（重叠取高）· 手动调价优先</span></div><div class="panel-body">';
    html += '<div class="toolbar" style="margin-bottom:12px">' +
      '<label>房型 <select id="rtType">' + R.types().map(function (x) {
        return '<option value="' + x.id + '"' + (x.id === cur.typeId ? ' selected' : '') + '>' + S.esc(x.name) + '</option>';
      }).join('') + '</select></label>' +
      '<label>月份 <input type="month" id="rtMonth" value="' + S.esc(cur.ym) + '"></label>' +
      '</div>';
    html += '<form class="bform" id="rtForm">' +
      '<label>房型 <select id="rtOType">' + R.types().map(function (x) {
        return '<option value="' + x.id + '">' + S.esc(x.name) + '</option>';
      }).join('') + '</select></label>' +
      '<label>日期 <input type="date" id="rtODate" required></label>' +
      '<label>调后价（¥/晚）<input type="number" id="rtOPrice" min="0" step="0.01" required></label>' +
      '<label>原因 <input id="rtOWhy" placeholder="如 活动特价"></label>' +
      '<button type="submit" class="btn primary">保存手动调价</button>' +
      '</form></div>';
    html += '<div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>日期</th><th>星期</th><th class="num">价格/晚</th><th>说明</th></tr></thead><tbody>';
    html += cal.map(function (c) {
      var dow = DOW[new Date(c.date + 'T00:00:00').getDay()];
      var cls = reasonClass(c.reason);
      return '<tr><td>' + c.date + '</td><td>周' + dow + '</td>' +
        '<td class="num"><b>' + S.fmt(c.price) + '</b></td>' +
        '<td>' + (cls ? '<span class="badge ' + cls + '">' + S.esc(c.reason) + '</span>' : '<span class="muted">平日</span>') + '</td></tr>';
    }).join('');
    html += '</tbody></table></div></div>';
    /* 节假日列表 */
    html += '<div class="panel"><div class="panel-head"><span>节假日加价</span>' +
      '<span class="sub">' + holidays().length + ' 条</span></div>' +
      '<div class="table-wrap"><table class="grid"><thead><tr><th>日期</th><th>名称</th><th>加价</th></tr></thead><tbody>' +
      holidays().map(function (h) {
        return '<tr><td>' + S.esc(h.date) + '</td><td>' + S.esc(h.name) + '</td>' +
          '<td class="num">+' + Math.round((h.pct == null ? 0.30 : h.pct) * 100) + '%</td></tr>';
      }).join('') +
      '</tbody></table></div></div>';
    el.innerHTML = html;
    wire(el);
  }

  function wire(el) {
    if (!el.querySelector) return; /* 测试桩环境 */
    var ts = el.querySelector('#rtType'), tm = el.querySelector('#rtMonth');
    if (ts) ts.onchange = function () { cur.typeId = this.value; renderRates(el); };
    if (tm) tm.onchange = function () { cur.ym = this.value || cur.ym; renderRates(el); };
    var f = el.querySelector('#rtForm');
    if (f) f.onsubmit = function (ev) {
      ev.preventDefault();
      var res = setOverride(
        f.querySelector('#rtOType').value,
        f.querySelector('#rtODate').value,
        S.Y(f.querySelector('#rtOPrice').value || 0)
      );
      if (!res.ok) { alert(res.reason); return; }
      renderRates(el);
    };
  }

  function setCur(c) { if (c && c.typeId) cur.typeId = c.typeId; if (c && c.ym) cur.ym = c.ym; }

  window.HMRates = {
    getRate: getRate, setOverride: setOverride, removeOverride: removeOverride,
    holidays: holidays, calendar: calendar, renderRates: renderRates, setCur: setCur
  };
})();
