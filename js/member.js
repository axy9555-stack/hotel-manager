/* 会员 */
(function () {
  'use strict';
  var S = window.HMStore, R = window.HMRooms;

  var LEVELS = ['普通', '银卡', '金卡', '钻石'];
  var DISCOUNTS = { '普通': 1.0, '银卡': 0.95, '金卡': 0.9, '钻石': 0.85 };

  function list() { return S.state.members || (S.state.members = []); }
  function today() { return (S.state.settings && S.state.settings.bizDate) || S.BIZ_DATE; }
  function getById(id) {
    var ms = list();
    for (var i = 0; i < ms.length; i++) if (ms[i].id === id) return ms[i];
    return null;
  }
  function getByPhone(phone) {
    var ms = list(), p = String(phone || '').trim();
    for (var i = 0; i < ms.length; i++) if (ms[i].phone === p) return ms[i];
    return null;
  }

  /* 普通卡片 <1000、银卡 ≥1000、金卡 ≥5000、钻石 ≥20000 */
  function levelFor(points) {
    var p = Number(points) || 0;
    if (p >= 20000) return '钻石';
    if (p >= 5000) return '金卡';
    if (p >= 1000) return '银卡';
    return '普通';
  }
  function rank(level) { return LEVELS.indexOf(level); }
  function discountFor(memberId) {
    var m = getById(memberId);
    return m ? DISCOUNTS[m.level] : 1;
  }

  function nextId() {
    var n = 0;
    list().forEach(function (m) {
      var x = /^MB-(\d{4})$/.exec(m.id || '');
      if (x) n = Math.max(n, Number(x[1]));
    });
    return 'MB-' + ('0000' + (n + 1)).slice(-4);
  }

  function create(data) {
    var g = window.HMRoles ? window.HMRoles.guard('member.create') : null;
    if (g) return g;
    data = data || {};
    var name = String(data.name || '').trim();
    if (!name) return { ok: false, reason: '姓名不能为空' };
    var phone = String(data.phone || '').trim();
    if (!/^1\d{10}$/.test(phone)) return { ok: false, reason: '手机号必须是 11 位数字（1 开头）' };
    var dup = getByPhone(phone);
    if (dup) return { ok: false, reason: '手机号 ' + phone + ' 已注册会员（' + dup.name + ' ' + dup.id + '）' };
    var m = { id: nextId(), name: name, phone: phone, level: '普通', points: 0, totalSpent: 0, createdAt: today() };
    list().push(m);
    S.log('新建会员', m.id, name + ' ' + phone);
    return { ok: true, member: m };
  }

  /* ¥1 = 1 分（向下取整）；跨档自动升级，只升不降 */
  function addPoints(memberId, amountCents, note) {
    var m = getById(memberId);
    if (!m) return { ok: false, reason: '会员不存在' };
    var amt = Math.round(Number(amountCents));
    if (!isFinite(amt) || amt < 0) return { ok: false, reason: '消费金额不能为负数' };
    var pts = Math.floor(amt / 100);
    var oldLevel = m.level;
    m.points += pts;
    m.totalSpent += amt;
    var newLevel = levelFor(m.points);
    if (rank(newLevel) > rank(m.level)) m.level = newLevel; /* 只升不降 */
    var detail = '消费 ' + S.fmt(amt) + '，积分 +' + pts + '（现 ' + m.points + ' 分）';
    if (m.level !== oldLevel) detail += '，升级 ' + oldLevel + ' → ' + m.level;
    if (note) detail += '（' + note + '）';
    S.log('会员积分', m.id, detail);
    return { ok: true, member: m, levelUp: m.level !== oldLevel };
  }

  /* ---------- 会员管理页 ---------- */
  var LEVEL_CLASS = { '普通': 'st-vc', '银卡': 'st-occ', '金卡': 'st-rsv', '钻石': 'st-ooo' };

  function renderMember(el) {
    var ms = list();
    var html = '<div class="panel"><div class="panel-head"><span>会员管理</span>' +
      '<span class="sub">共 ' + ms.length + ' 人 · <a href="#/rates">房价日历 →</a></span></div><div class="panel-body">';
    html += '<form class="bform" id="mbForm">' +
      '<label>姓名 <input id="mbName" required></label>' +
      '<label>手机号 <input id="mbPhone" maxlength="11" required placeholder="11 位手机号"></label>' +
      '<button type="submit" class="btn primary">新建会员</button>' +
      '</form></div><div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>会员号</th><th>姓名</th><th>电话</th><th>等级</th><th class="num">积分</th>' +
      '<th class="num">累计消费</th><th>注册日</th><th>操作</th>' +
      '</tr></thead><tbody>';
    html += ms.map(function (m) {
      return '<tr><td>' + S.esc(m.id) + '</td><td>' + S.esc(m.name) + '</td><td>' + S.esc(m.phone) + '</td>' +
        '<td><span class="badge ' + LEVEL_CLASS[m.level] + '">' + S.esc(m.level) + '</span></td>' +
        '<td class="num">' + m.points + '</td><td class="num">' + S.fmt(m.totalSpent) + '</td>' +
        '<td class="muted">' + S.esc(m.createdAt) + '</td>' +
        '<td><button type="button" class="btn sm" data-act="pts" data-action="member.create" data-id="' + m.id + '">加积分</button></td></tr>';
    }).join('');
    if (!ms.length) html += '<tr><td colspan="8" class="placeholder">还没有会员</td></tr>';
    html += '</tbody></table></div></div>';
    el.innerHTML = html;
    wire(el);
  }

  function wire(el) {
    if (!el.querySelector) return; /* 测试桩环境 */
    var f = el.querySelector('#mbForm');
    if (f) f.onsubmit = function (ev) {
      ev.preventDefault();
      var res = create({ name: f.querySelector('#mbName').value, phone: f.querySelector('#mbPhone').value });
      if (!res.ok) { alert(res.reason); return; }
      renderMember(el);
    };
    Array.prototype.forEach.call(el.querySelectorAll('button[data-act="pts"]'), function (btn) {
      btn.onclick = function () {
        var id = this.getAttribute('data-id');
        var v = window.prompt('补录消费金额（¥）', '0');
        if (v === null) return;
        var res = addPoints(id, S.Y(v), '手工补录');
        if (!res.ok) { alert(res.reason); return; }
        renderMember(el);
      };
    });
  }

  window.HMMember = {
    LEVELS: LEVELS, DISCOUNTS: DISCOUNTS,
    list: list, getById: getById, getByPhone: getByPhone,
    create: create, addPoints: addPoints,
    levelFor: levelFor, discountFor: discountFor, renderMember: renderMember
  };
})();
