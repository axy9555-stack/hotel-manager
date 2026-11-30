/* 经营报表（只读，不改 state、不写审计日志） */
(function () {
  'use strict';
  var S = window.HMStore, R = window.HMRooms, F = window.HMFolio, ST = window.HMStay, B = window.HMBooking;
  var DAY = 86400000;

  function today() {
    var s = S.state;
    return (s && s.settings && s.settings.bizDate) || S.BIZ_DATE;
  }
  function pad2(n) { return ('0' + n).slice(-2); }
  function ts(date) { return new Date(date + 'T00:00:00').getTime(); }
  function addDays(date, n) {
    var d = new Date(ts(date) + n * DAY);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function daysBetween(start, end) { return Math.round((ts(end) - ts(start)) / DAY) + 1; }
  function sellableCount() {
    return R.list().filter(function (r) { return r.status !== '停用'; }).length;
  }
  function stayOut(s) { return s.actualCheckOut || s.checkOut; }

  /* stay 在 [start, end]（含两端，按“夜”的日期归属）内的重叠晚数 */
  function nightsInRange(ci, co, start, end) {
    var n = 0;
    for (var d = ts(ci); d < ts(co); d += DAY) {
      if (d >= ts(start) && d <= ts(end)) n++;
    }
    return n;
  }

  function stays() { return ST.list(); }

  /* 区间房费收入与间夜：只来自 stay（重叠晚数 × rate） */
  function revenue(start, end) {
    var nights = 0, money = 0;
    stays().forEach(function (s) {
      var n = nightsInRange(s.checkIn, stayOut(s), start, end);
      nights += n;
      money += n * s.rate;
    });
    return { nights: nights, roomRevenue: money };
  }

  /* 某日在住房数：房间在住且 guest 覆盖该日，或 stay 覆盖该日（同一房去重） */
  function occupiedOn(date) {
    var set = {};
    R.list().forEach(function (r) {
      if (r.status === '在住' && r.guest && r.guest.checkIn <= date && date < r.guest.checkOut) set[r.no] = 1;
    });
    stays().forEach(function (s) {
      if (s.checkIn <= date && date < stayOut(s)) set[s.roomNo] = 1;
    });
    return Object.keys(set).length;
  }

  function occupancy(date) {
    var occ = occupiedOn(date), sellable = sellableCount();
    return {
      date: date,
      occupied: occ,
      sellable: sellable,
      rate: sellable ? Math.round(occ / sellable * 1000) / 10 : 0
    };
  }

  function adr(startDate, endDate) {
    var rev = revenue(startDate, endDate);
    return rev.nights ? Math.round(rev.roomRevenue / rev.nights) : 0;
  }

  function revpar(startDate, endDate) {
    var rev = revenue(startDate, endDate);
    var roomNights = sellableCount() * daysBetween(startDate, endDate);
    return roomNights ? Math.round(rev.roomRevenue / roomNights) : 0;
  }

  function revenueByType(startDate, endDate) {
    var map = {};
    stays().forEach(function (s) {
      var room = R.getByNo(s.roomNo);
      if (!room) return;
      var t = R.typeById(room.typeId);
      if (!t) return;
      var n = nightsInRange(s.checkIn, stayOut(s), startDate, endDate);
      if (n <= 0) return;
      var row = map[t.id] || (map[t.id] = { typeId: t.id, typeName: t.name, nights: 0, roomRevenue: 0, extraRevenue: 0 });
      row.nights += n;
      row.roomRevenue += n * s.rate;
      var folio = F.getByStayId(s.id);
      if (folio) {
        (folio.charges || []).forEach(function (c) {
          if (c.type !== '房费' && c.date >= startDate && c.date <= endDate) row.extraRevenue += c.amount;
        });
      }
    });
    return Object.keys(map).map(function (k) { return map[k]; });
  }

  function revenueByChannel(startDate, endDate) {
    var map = {}, totalBookings = 0;
    var ACTIVE = { '已预订': 1, '已入住': 1, '已完成': 1 };
    B.list().forEach(function (b) {
      if (!ACTIVE[b.status]) return;
      if (b.checkIn < startDate || b.checkIn > endDate) return;
      var row = map[b.channel] || (map[b.channel] = { channel: b.channel, bookings: 0, nights: 0, revenue: 0 });
      row.bookings++;
      row.nights += b.nights;
      row.revenue += b.nights * b.price;
      totalBookings++;
    });
    var out = Object.keys(map).map(function (k) { return map[k]; });
    /* 散客：区间内入住且无关联预订的 stay（chunk 9：bookings 记散客 stay 条数） */
    var wNights = 0, wRevenue = 0, wCount = 0;
    stays().forEach(function (s) {
      if (s.bookingId || s.checkIn < startDate || s.checkIn > endDate) return;
      wCount++;
      var n = nightsInRange(s.checkIn, stayOut(s), startDate, endDate);
      wNights += n;
      wRevenue += n * s.rate;
    });
    out.push({ channel: '散客', bookings: wCount, nights: wNights, revenue: wRevenue });
    out.totalBookings = totalBookings;
    return out;
  }

  function trend7(endDate) {
    var out = [];
    for (var i = 6; i >= 0; i--) {
      var d = addDays(endDate, -i);
      var o = occupancy(d);
      out.push({
        date: d,
        occupied: o.occupied,
        occupancyRate: o.rate,
        roomRevenue: revenue(d, d).roomRevenue
      });
    }
    return out;
  }

  /* ---------- 经营报表页 ---------- */
  var ui = null;

  function defaults() { return { start: addDays(today(), -6), end: today() }; }

  function card(cls, label, value, note) {
    return '<div class="card ' + cls + '"><div class="label">' + label + '</div>' +
      '<div class="value">' + value + '</div><div class="note">' + (note || '&nbsp;') + '</div></div>';
  }

  function money(n) { return S.fmt(n); }

  function renderReports(el) {
    if (!ui) ui = defaults();
    var t = today();
    var occToday = occupancy(t);
    var adr7 = adr(ui.start, ui.end);
    var revpar7 = revpar(ui.start, ui.end);
    var revToday = revenue(t, t).roomRevenue;
    var html = '<div class="cards" style="grid-template-columns:repeat(4,1fr)">' +
      card('c-rate', '今日入住率', occToday.rate + '<small>%</small>', occToday.occupied + ' / 可售 ' + occToday.sellable + ' 间') +
      card('c-occ', 'ADR（近 7 日）', money(adr7), '已售间夜均价') +
      card('c-vc', 'RevPAR（近 7 日）', money(revpar7), '每间可售房收入') +
      card('c-rsv', '今日房费收入', money(revToday), '按间夜计') +
      '</div>';

    html += '<div class="panel"><div class="panel-head"><span>统计区间</span></div><div class="panel-body">' +
      '<div class="toolbar"><label>开始 <input type="date" id="rpStart" value="' + S.esc(ui.start) + '"></label>' +
      '<label>结束 <input type="date" id="rpEnd" value="' + S.esc(ui.end) + '"></label>' +
      '<span class="muted">房费按“夜”的日期归属统计（含两端）</span></div></div></div>';

    /* 按房型 */
    var bt = revenueByType(ui.start, ui.end);
    html += '<div class="panel"><div class="panel-head"><span>按房型收入（' + ui.start + ' ~ ' + ui.end + '）</span></div>' +
      '<div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>房型</th><th class="num">间夜</th><th class="num">房费收入</th><th class="num">杂费收入</th>' +
      '</tr></thead><tbody>';
    html += bt.map(function (r) {
      return '<tr><td>' + S.esc(r.typeName) + '</td><td class="num">' + r.nights + '</td>' +
        '<td class="num">' + money(r.roomRevenue) + '</td><td class="num">' + money(r.extraRevenue) + '</td></tr>';
    }).join('');
    if (!bt.length) html += '<tr><td colspan="4" class="placeholder">区间内没有间夜数据</td></tr>';
    html += '</tbody></table></div></div>';

    /* 按渠道 */
    var bc = revenueByChannel(ui.start, ui.end);
    html += '<div class="panel"><div class="panel-head"><span>按渠道收入（' + ui.start + ' ~ ' + ui.end + '）</span>' +
      '<span class="sub">预订 ' + bc.totalBookings + ' 单</span></div>' +
      '<div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>渠道</th><th class="num">订单数</th><th class="num">间夜</th><th class="num">收入</th>' +
      '</tr></thead><tbody>';
    html += bc.map(function (r) {
      return '<tr><td>' + S.esc(r.channel) + '</td><td class="num">' + r.bookings + '</td>' +
        '<td class="num">' + r.nights + '</td><td class="num">' + money(r.revenue) + '</td></tr>';
    }).join('');
    html += '</tbody></table></div></div>';

    /* 近 7 日趋势（div 条形图） */
    var t7 = trend7(t);
    var maxRev = 1;
    t7.forEach(function (d) { if (d.roomRevenue > maxRev) maxRev = d.roomRevenue; });
    html += '<div class="panel"><div class="panel-head"><span>近 7 日趋势（截至 ' + t + '）</span></div>' +
      '<div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>日期</th><th class="num">在住</th><th class="num">入住率</th><th class="num">房费收入</th><th style="width:34%">收入条形</th>' +
      '</tr></thead><tbody>';
    html += t7.map(function (d) {
      var w = Math.round(d.roomRevenue / maxRev * 100);
      return '<tr><td>' + d.date + '</td><td class="num">' + d.occupied + '</td>' +
        '<td class="num">' + d.occupancyRate + '%</td><td class="num">' + money(d.roomRevenue) + '</td>' +
        '<td><div style="background:#5b9bd5;height:10px;border-radius:2px;width:' + w + '%"></div></td></tr>';
    }).join('');
    html += '</tbody></table></div></div>';
    el.innerHTML = html;
    wire(el);
  }

  function wire(el) {
    if (!el.querySelector) return; /* 测试桩环境 */
    var s = el.querySelector('#rpStart'), e = el.querySelector('#rpEnd');
    if (s) s.onchange = function () { if (ui) ui.start = this.value; renderReports(el); };
    if (e) e.onchange = function () { if (ui) ui.end = this.value; renderReports(el); };
  }

  window.HMReports = {
    occupancy: occupancy, adr: adr, revpar: revpar,
    revenueByType: revenueByType, revenueByChannel: revenueByChannel,
    trend7: trend7, renderReports: renderReports
  };
})();
