/* 角色权限 */
(function () {
  'use strict';
  var S = window.HMStore;

  var ROLES = ['店长', '前台', '客房', '财务', '审计'];
  /* 权限点 */
  var ACTIONS = ['booking.create', 'booking.cancel', 'stay.checkin', 'stay.checkout', 'stay.changeroom',
    'housekeeping.task', 'housekeeping.repair', 'billing.pay', 'billing.refund', 'billing.invoice',
    'member.create', 'rates.override', 'reports.view', 'audit.view', 'backup.export', 'backup.import', 'data.reset'];
  /* 各角色拥有的权限点；店长拥有全部 */
  var PERMS = {
    '前台': ['booking.create', 'booking.cancel', 'stay.checkin', 'stay.checkout', 'stay.changeroom',
      'billing.pay', 'billing.refund', 'member.create', 'reports.view'],
    '客房': ['housekeeping.task', 'housekeeping.repair', 'reports.view'],
    '财务': ['billing.pay', 'billing.refund', 'billing.invoice', 'reports.view', 'audit.view', 'backup.export'],
    '审计': ['reports.view', 'audit.view']
  };

  function list() { return ROLES.slice(); }
  function actions() { return ACTIONS.slice(); }

  function current() {
    var s = S.state;
    return (s && s.settings && s.settings.currentRole) || '店长';
  }

  function setCurrent(role) {
    if (ROLES.indexOf(role) < 0) return { ok: false, reason: '未知角色“' + role + '”' };
    var old = current();
    S.state.settings.currentRole = role;
    if (old !== role) S.log('切换角色', role, old + ' → ' + role);
    return { ok: true, role: role, previous: old };
  }

  function can(role, action) {
    if (ROLES.indexOf(role) < 0) return false;
    if (role === '店长') return true;
    return (PERMS[role] || []).indexOf(action) >= 0;
  }

  /* 各模块入口用的守卫：允许返回 null，拒绝返回 {ok:false, reason} 并记审计日志 */
  function guard(action) {
    if (can(current(), action)) return null;
    var reason = '当前角色“' + current() + '”无权执行“' + action + '”，请切换角色';
    S.log('权限拒绝', action, reason);
    return { ok: false, reason: reason };
  }

  window.HMRoles = {
    ROLES: ROLES, ACTIONS: ACTIONS, PERMS: PERMS,
    list: list, actions: actions, current: current, setCurrent: setCurrent,
    can: can, guard: guard
  };
})();
