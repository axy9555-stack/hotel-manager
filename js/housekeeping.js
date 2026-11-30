/* 客房清洁 / 维修 */
(function () {
  'use strict';
  var S = window.HMStore, R = window.HMRooms;

  var TASK_TYPES = ['退房清洁', '布草更换', '日常清洁', '深度清洁'];
  var TASK_STATUS = ['待清洁', '清洁中', '已完成'];
  var PRIORITIES = ['高', '中', '低'];

  function tasks() { return S.state.housekeepingTasks || (S.state.housekeepingTasks = []); }
  function repairs() { return S.state.repairs || (S.state.repairs = []); }
  function staff() { return S.state.staff || (S.state.staff = []); }
  function today() { return (S.state.settings && S.state.settings.bizDate) || S.BIZ_DATE; }

  function pad4(n) { return ('0000' + n).slice(-4); }
  function nextId(prefix, arr) {
    var date = today().replace(/-/g, ''), n = 0;
    var re = new RegExp('^' + prefix + '-(\\d{8})-(\\d{4})$');
    arr.forEach(function (x) {
      var m = re.exec(x.id || '');
      if (m && m[1] === date) n = Math.max(n, Number(m[2]));
    });
    return prefix + '-' + date + '-' + pad4(n + 1);
  }
  function getTask(id) {
    var ts = tasks();
    for (var i = 0; i < ts.length; i++) if (ts[i].id === id) return ts[i];
    return null;
  }
  function getRepair(id) {
    var rs = repairs();
    for (var i = 0; i < rs.length; i++) if (rs[i].id === id) return rs[i];
    return null;
  }

  /* ---------- 清洁任务 ---------- */
  /* 仅空脏房可建；同房同时只能有一个未完成任务。“清洁中”是任务状态，不是房态 */
  function createTask(roomNo, type, assignee) {
    var g = window.HMRoles ? window.HMRoles.guard('housekeeping.task') : null;
    if (g) return g;
    var room = R.getByNo(roomNo);
    if (!room) return { ok: false, reason: '房间 ' + roomNo + ' 不存在' };
    if (room.status !== '空脏') {
      return { ok: false, reason: room.no + ' 房当前房态“' + room.status + '”，只有“空脏”房可建清洁任务' };
    }
    if (TASK_TYPES.indexOf(type) < 0) return { ok: false, reason: '未知清洁类型“' + type + '”' };
    if (!assignee || !String(assignee).trim()) return { ok: false, reason: '请指定保洁员' };
    var open = tasks().filter(function (t) { return t.roomNo === room.no && t.status !== '已完成'; });
    if (open.length) {
      return { ok: false, reason: room.no + ' 房已有未完成清洁任务 ' + open[0].id + '（' + open[0].status + '），不能重复建' };
    }
    var t = {
      id: nextId('CL', tasks()), roomNo: room.no, type: type, assignee: String(assignee).trim(),
      status: '待清洁', createdAt: today(), startedAt: null, doneAt: null, note: ''
    };
    tasks().push(t);
    S.log('新建清洁任务', t.id, room.no + ' 房 ' + type + ' · ' + t.assignee);
    return { ok: true, task: t };
  }

  function startTask(id) {
    var g = window.HMRoles ? window.HMRoles.guard('housekeeping.task') : null;
    if (g) return g;
    var t = getTask(id);
    if (!t) return { ok: false, reason: '清洁任务 ' + id + ' 不存在' };
    if (t.status === '清洁中') return { ok: false, reason: '任务已是“清洁中”，不能重复开始' };
    if (t.status === '已完成') return { ok: false, reason: '任务已完成，不能开始' };
    t.status = '清洁中';
    t.startedAt = today();
    S.log('清洁开始', t.id, t.roomNo + ' 房 ' + t.type + ' · ' + t.assignee + '（房态保持空脏）');
    return { ok: true, task: t };
  }

  function completeTask(id) {
    var g = window.HMRoles ? window.HMRoles.guard('housekeeping.task') : null;
    if (g) return g;
    var t = getTask(id);
    if (!t) return { ok: false, reason: '清洁任务 ' + id + ' 不存在' };
    if (t.status === '待清洁') return { ok: false, reason: '任务尚未开始，请先点“开始”再完成' };
    if (t.status === '已完成') return { ok: false, reason: '任务已完成，不能重复完成' };
    t.status = '已完成';
    t.doneAt = today();
    var room = R.getByNo(t.roomNo);
    if (room && room.status === '空脏') R.setStatus(t.roomNo, '空净');
    S.log('清洁完成', t.id, t.roomNo + ' 房 ' + t.type + ' · ' + t.assignee + '，房态 → 空净');
    return { ok: true, task: t };
  }

  /* ---------- 维修单 ---------- */
  /* 任何房态都可报修：空净/空脏 → 房态改维修；在住/已预订/停用不改房态；已是维修不重复改 */
  function reportIssue(roomNo, desc, priority, reporter) {
    var g = window.HMRoles ? window.HMRoles.guard('housekeeping.repair') : null;
    if (g) return g;
    var room = R.getByNo(roomNo);
    if (!room) return { ok: false, reason: '房间 ' + roomNo + ' 不存在' };
    if (!desc || !String(desc).trim()) return { ok: false, reason: '请填写问题描述' };
    if (PRIORITIES.indexOf(priority) < 0) return { ok: false, reason: '优先级必须是 高 / 中 / 低' };
    var rep = {
      id: nextId('RP', repairs()), roomNo: room.no, desc: String(desc).trim(),
      priority: priority, status: '待维修', reporter: reporter || '李前台',
      createdAt: today(), doneAt: null
    };
    repairs().push(rep);
    if (room.status === '空净' || room.status === '空脏') {
      R.setStatus(room.no, '维修', rep.desc);
    }
    S.log('上报维修', rep.id, room.no + ' 房 ' + rep.desc + '（' + priority + '，上报人 ' + rep.reporter + '）');
    return { ok: true, repair: rep };
  }

  /* 完成：房态是维修 → 恢复空净；否则只改维修单，不动房态 */
  function completeRepair(id) {
    var g = window.HMRoles ? window.HMRoles.guard('housekeeping.repair') : null;
    if (g) return g;
    var rep = getRepair(id);
    if (!rep) return { ok: false, reason: '维修单 ' + id + ' 不存在' };
    if (rep.status === '已完成') return { ok: false, reason: '维修单已完成，不能重复完成' };
    rep.status = '已完成';
    rep.doneAt = today();
    var room = R.getByNo(rep.roomNo);
    if (room && room.status === '维修') {
      var others = repairs().filter(function (x) {
        return x.roomNo === rep.roomNo && x.id !== rep.id && x.status !== '已完成';
      });
      if (!others.length) R.setStatus(rep.roomNo, '空净'); /* 还有未完成维修单则房态保持维修 */
    }
    S.log('维修完成', rep.id, rep.roomNo + ' 房 ' + rep.desc);
    return { ok: true, repair: rep };
  }

  /* ---------- 统计 ---------- */
  function stats() {
    var c = { dirty: 0 };
    R.list().forEach(function (r) { if (r.status === '空脏') c.dirty++; });
    var t = tasks(), d = today();
    return {
      dirty: c.dirty,
      cleaning: t.filter(function (x) { return x.status === '清洁中'; }).length,
      pendingTasks: t.filter(function (x) { return x.status === '待清洁'; }).length,
      inProgressTasks: t.filter(function (x) { return x.status === '清洁中'; }).length,
      doneToday: t.filter(function (x) { return x.status === '已完成' && x.doneAt === d; }).length,
      pendingRepairs: repairs().filter(function (x) { return x.status !== '已完成'; }).length
    };
  }

  /* ---------- 客房清洁页 ---------- */
  function selOptions(arr, cur, allLabel) {
    var all = allLabel ? '<option value="">' + allLabel + '</option>' : '';
    return all + arr.map(function (o) {
      return '<option value="' + S.esc(o.v) + '"' + (o.v === cur ? ' selected' : '') + '>' + S.esc(o.t) + '</option>';
    }).join('');
  }

  function dirtyOpts() {
    return R.list().filter(function (r) { return r.status === '空脏'; }).map(function (r) {
      return '<option value="' + r.no + '">' + r.no + ' · 空脏</option>';
    }).join('');
  }

  function allRoomOpts() {
    return R.list().map(function (r) {
      return '<option value="' + r.no + '">' + r.no + ' · ' + S.esc(r.status) + '</option>';
    }).join('');
  }

  function renderHousekeeping(el) {
    var st = stats();
    var ts = tasks(), rs = repairs();
    var html = '<div class="cards" style="grid-template-columns:repeat(4,1fr)">' +
      '<div class="card c-vd"><div class="label">待清洁间数</div><div class="value">' + st.dirty + '<small>间</small></div><div class="note">空脏房</div></div>' +
      '<div class="card c-occ"><div class="label">清洁中</div><div class="value">' + st.cleaning + '<small>单</small></div><div class="note">&nbsp;</div></div>' +
      '<div class="card c-vc"><div class="label">今日已完成</div><div class="value">' + st.doneToday + '<small>单</small></div><div class="note">&nbsp;</div></div>' +
      '<div class="card c-off"><div class="label">待维修单数</div><div class="value">' + st.pendingRepairs + '<small>单</small></div><div class="note">&nbsp;</div></div>' +
      '</div>';

    /* 清洁任务 */
    html += '<div class="panel"><div class="panel-head"><span>清洁任务</span>' +
      '<span class="sub">共 ' + ts.length + ' 条</span></div><div class="panel-body">';
    html += '<form class="bform" id="hkForm">' +
      '<label>房号（仅空脏）<select id="hkRoom">' + dirtyOpts() + '</select></label>' +
      '<label>类型 <select id="hkType">' + TASK_TYPES.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></label>' +
      '<label>保洁员 <select id="hkAssignee">' + staff().map(function (s) { return '<option>' + S.esc(s.name) + '</option>'; }).join('') + '</select></label>' +
      '<button type="submit" class="btn primary">新建清洁任务</button>' +
      '</form></div><div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>任务号</th><th>房号</th><th>类型</th><th>保洁员</th><th>状态</th><th>创建</th><th>开始</th><th>完成</th><th>操作</th>' +
      '</tr></thead><tbody>';
    html += ts.map(function (t) {
      var cls = { '待清洁': 'st-vd', '清洁中': 'st-occ', '已完成': 'st-vc' }[t.status];
      var ops = '';
      if (t.status === '待清洁') ops = '<button type="button" class="btn sm" data-act="start" data-action="housekeeping.task" data-id="' + t.id + '">开始</button>';
      else if (t.status === '清洁中') ops = '<button type="button" class="btn sm" data-act="done" data-action="housekeeping.task" data-id="' + t.id + '">完成</button>';
      return '<tr><td>' + S.esc(t.id) + '</td><td><b>' + t.roomNo + '</b></td><td>' + S.esc(t.type) + '</td>' +
        '<td>' + S.esc(t.assignee) + '</td>' +
        '<td><span class="badge ' + cls + '">' + S.esc(t.status) + '</span></td>' +
        '<td class="muted">' + (t.createdAt || '—') + '</td><td class="muted">' + (t.startedAt || '—') + '</td>' +
        '<td class="muted">' + (t.doneAt || '—') + '</td><td>' + ops + '</td></tr>';
    }).join('');
    if (!ts.length) html += '<tr><td colspan="9" class="placeholder">没有清洁任务</td></tr>';
    html += '</tbody></table></div></div>';

    /* 维修单 */
    html += '<div class="panel"><div class="panel-head"><span>维修单</span>' +
      '<span class="sub">共 ' + rs.length + ' 条 · 未完成 ' + st.pendingRepairs + ' 条</span></div><div class="panel-body">';
    html += '<form class="bform" id="rpForm">' +
      '<label>房号 <select id="rpRoom">' + allRoomOpts() + '</select></label>' +
      '<label>问题描述 <input id="rpDesc" required placeholder="如 空调不制冷"></label>' +
      '<label>优先级 <select id="rpPri">' + PRIORITIES.map(function (p) { return '<option>' + p + '</option>'; }).join('') + '</select></label>' +
      '<label>上报人 <input id="rpWho" value="李前台"></label>' +
      '<button type="submit" class="btn primary">上报维修</button>' +
      '</form></div><div class="table-wrap"><table class="grid"><thead><tr>' +
      '<th>维修号</th><th>房号</th><th>问题</th><th>优先级</th><th>状态</th><th>上报人</th><th>上报</th><th>完成</th><th>操作</th>' +
      '</tr></thead><tbody>';
    html += rs.map(function (r) {
      var cls = { '待维修': 'st-rsv', '维修中': 'st-occ', '已完成': 'st-vc' }[r.status];
      var ops = r.status !== '已完成'
        ? '<button type="button" class="btn sm" data-act="fixdone" data-action="housekeeping.repair" data-id="' + r.id + '">完成维修</button>' : '';
      return '<tr><td>' + S.esc(r.id) + '</td><td><b>' + r.roomNo + '</b></td><td>' + S.esc(r.desc) + '</td>' +
        '<td>' + S.esc(r.priority) + '</td>' +
        '<td><span class="badge ' + cls + '">' + S.esc(r.status) + '</span></td>' +
        '<td>' + S.esc(r.reporter) + '</td><td class="muted">' + (r.createdAt || '—') + '</td>' +
        '<td class="muted">' + (r.doneAt || '—') + '</td><td>' + ops + '</td></tr>';
    }).join('');
    if (!rs.length) html += '<tr><td colspan="9" class="placeholder">没有维修单</td></tr>';
    html += '</tbody></table></div></div>';
    el.innerHTML = html;
    wire(el);
  }

  function wire(el) {
    if (!el.querySelector) return; /* 测试桩环境 */
    var hkForm = el.querySelector('#hkForm');
    if (hkForm) hkForm.onsubmit = function (ev) {
      ev.preventDefault();
      var res = createTask(hkForm.querySelector('#hkRoom').value, hkForm.querySelector('#hkType').value, hkForm.querySelector('#hkAssignee').value);
      if (!res.ok) { alert(res.reason); return; }
      renderHousekeeping(el);
    };
    var rpForm = el.querySelector('#rpForm');
    if (rpForm) rpForm.onsubmit = function (ev) {
      ev.preventDefault();
      var res = reportIssue(rpForm.querySelector('#rpRoom').value, rpForm.querySelector('#rpDesc').value, rpForm.querySelector('#rpPri').value, rpForm.querySelector('#rpWho').value);
      if (!res.ok) { alert(res.reason); return; }
      renderHousekeeping(el);
    };
    Array.prototype.forEach.call(el.querySelectorAll('button[data-act]'), function (btn) {
      btn.onclick = function () {
        var act = this.getAttribute('data-act'), id = this.getAttribute('data-id');
        var res = act === 'start' ? startTask(id) : act === 'done' ? completeTask(id) : completeRepair(id);
        if (!res.ok) { alert(res.reason); return; }
        renderHousekeeping(el);
      };
    });
  }

  window.HMHousekeeping = {
    TASK_TYPES: TASK_TYPES, PRIORITIES: PRIORITIES,
    tasks: tasks, repairs: repairs, staff: staff,
    createTask: createTask, startTask: startTask, completeTask: completeTask,
    reportIssue: reportIssue, completeRepair: completeRepair,
    stats: stats, renderHousekeeping: renderHousekeeping
  };
})();
