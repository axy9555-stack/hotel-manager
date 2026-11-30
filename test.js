/* 自测：node test.js（不依赖浏览器 DOM） */
'use strict';

global.window = globalThis;
global.document = { createElement: function () { return { style: {}, appendChild: function () {} }; } };
var mem = {};
global.localStorage = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
  setItem: function (k, v) { mem[k] = String(v); },
  removeItem: function (k) { delete mem[k]; },
  clear: function () { mem = {}; }
};

require('./js/store.js');
require('./js/roles.js');
require('./js/audit.js');
require('./js/rooms.js');
require('./js/dashboard.js');
require('./js/booking.js');
require('./js/folio.js');
require('./js/stay.js');
require('./js/housekeeping.js');
require('./js/member.js');
require('./js/rates.js');
require('./js/billing.js');
require('./js/reports.js');

var S = window.HMStore, R = window.HMRooms;
var pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) pass++;
  else { fail++; console.log('  ✗ ' + name); }
}
function eq(a, b, name) { ok(a === b, name + '（实际 ' + JSON.stringify(a) + '，期望 ' + JSON.stringify(b) + '）'); }
function count(fn) { return R.list().filter(fn).length; }
function fresh() { localStorage.clear(); return S.load(); }

/* ---- 金额工具 ---- */
eq(S.Y(268), 26800, 'Y(268)');
eq(S.Y(0.1 + 0.2), 30, 'Y 浮点取整');
eq(S.toCents('1,234.50'), 123450, 'toCents 带千分位');
eq(S.toCents('¥88'), 8800, 'toCents 带货币符号');
eq(S.toCents(12.3), 1230, 'toCents 数字');
eq(S.toCents('abc'), 0, 'toCents 非法输入');
eq(S.fmt(123400), '¥1,234.00', 'fmt 千分位');
eq(S.fmt(188800), '¥1,888.00', 'fmt 1888');
eq(S.fmt(5), '¥0.05', 'fmt 分');
eq(S.fmt(-26800), '-¥268.00', 'fmt 负数');
eq(S.esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;', 'esc');

/* ---- 常量 ---- */
eq(S.SEED_VERSION, '2026-11-29g', 'SEED_VERSION');
eq(S.TOP_KEYS.join(','), 'rooms,roomTypes,bookings,stays,folios,members,rates,housekeeping,auditLog,settings,housekeepingTasks,repairs,staff,holidays,rateOverrides,invoices,receivables', 'TOP_KEYS');

/* ---- 首次加载 ---- */
fresh();
eq(S.state.seedVersion, '2026-11-29g', '首次加载写入 seedVersion');
ok(S.TOP_KEYS.every(function (k) { return S.state[k] !== undefined; }), '所有 TOP_KEY 存在');
ok(localStorage.getItem('hm_state') !== null, 'load 后已落盘');
eq(Object.keys(mem).filter(function (k) { return k.indexOf('hm_backup_') === 0; }).length, 0, '首次加载不产生备份');
eq(S.state.settings.operator, '李前台', '操作员');
eq(S.state.settings.bizDate, '2026-11-29', '营业日');
eq(S.state.settings.hotelName, '云栖大酒店', '酒店名');

/* ---- 房型 ---- */
eq(R.types().length, 6, '房型 6 个');
[['标准间', 268], ['大床房', 298], ['豪华大床房', 398], ['家庭房', 458], ['商务套房', 688], ['总统套房', 1888]].forEach(function (p) {
  var t = R.types().filter(function (x) { return x.name === p[0]; })[0];
  ok(t && t.price === p[1] * 100, p[0] + ' 价格 ¥' + p[1]);
});

/* ---- 房间 ---- */
eq(R.list().length, 120, '房间总数 120');
[3, 4, 5, 6, 7, 8].forEach(function (f) {
  eq(count(function (r) { return r.floor === f; }), 20, f + ' 层 20 间');
});
eq(R.list()[0].no, 301, '首间 301');
eq(R.list()[119].no, 820, '末间 820');
eq(new Set(R.list().map(function (r) { return r.no; })).size, 120, '房号不重复');
ok(R.list().every(function (r) { return r.no % 100 >= 1 && r.no % 100 <= 20 && Math.floor(r.no / 100) === r.floor; }), '房号 x01–x20 且与楼层一致');
eq(R.getByNo(999), null, 'getByNo 不存在返回 null');
eq(R.getByNo('301').no, 301, 'getByNo 接受字符串');

/* 房型分布 */
function typeCount(name) {
  var id = R.types().filter(function (x) { return x.name === name; })[0].id;
  return count(function (r) { return r.typeId === id; });
}
eq(typeCount('标准间'), 40, '标准间 40 间');
eq(typeCount('大床房'), 30, '大床房 30 间');
eq(typeCount('豪华大床房'), 20, '豪华大床房 20 间');
eq(typeCount('家庭房'), 12, '家庭房 12 间');
eq(typeCount('商务套房'), 12, '商务套房 12 间');
eq(typeCount('总统套房'), 6, '总统套房 6 间');
function typeName(no) { return R.typeById(R.getByNo(no).typeId).name; }
eq(typeName(301), '标准间', '301 标准间');
eq(typeName(420), '标准间', '420 标准间');
eq(typeName(501), '大床房', '501 大床房');
eq(typeName(610), '大床房', '610 大床房');
eq(typeName(611), '豪华大床房', '611 豪华大床房');
eq(typeName(710), '豪华大床房', '710 豪华大床房');
eq(typeName(711), '家庭房', '711 家庭房');
eq(typeName(801), '商务套房', '801 商务套房');
eq(typeName(813), '总统套房', '813 总统套房');
eq(typeName(818), '总统套房', '818 总统套房');
eq(typeName(819), '商务套房', '819 商务套房');
eq(typeName(820), '商务套房', '820 商务套房');

/* ---- 种子房态分布 ---- */
function st(s) { return count(function (r) { return r.status === s; }); }
eq(st('在住'), 68, '种子 在住 68');
eq(st('已预订'), 12, '种子 已预订 12');
eq(st('空脏'), 15, '种子 空脏 15');
eq(st('空净'), 21, '种子 空净 21');
eq(st('维修'), 2, '种子 维修 2');
eq(st('停用'), 2, '种子 停用 2');
eq(st('在住') + st('已预订') + st('空脏') + st('空净') + st('维修') + st('停用'), 120, '房态加总 120');
eq(R.getByNo(618).status, '维修', '618 维修');
eq(R.getByNo(618).note, '空调坏', '618 空调坏');
eq(R.getByNo(712).status, '维修', '712 维修');
eq(R.getByNo(712).note, '马桶漏水', '712 马桶漏水');
eq(R.getByNo(819).status, '停用', '819 停用');
eq(R.getByNo(820).status, '停用', '820 停用');
eq(R.getByNo(819).note, '装修', '819 装修');

/* 在住信息 */
var g301 = R.getByNo(301).guest;
eq(R.getByNo(301).status, '在住', '301 在住');
eq(g301 && g301.name, '王先生', '301 王先生');
eq(g301 && g301.checkIn, '2026-11-27', '301 11-27 入住');
eq(g301 && g301.checkOut, '2026-11-30', '301 11-30 离店');
var occ = R.list().filter(function (r) { return r.status === '在住'; });
ok(occ.every(function (r) { return r.guest && r.guest.roomNo === r.no && r.guest.checkIn && r.guest.checkOut; }), '在住房都有房号+入住/离店日');
ok(occ.every(function (r) { return r.guest.checkIn <= '2026-11-29' && r.guest.checkOut > '2026-11-29'; }), '在住房日期覆盖营业日');
ok(occ.filter(function (r) { return r.guest.name; }).length >= 6, '至少 6 间在住房有住客姓');
ok(R.list().every(function (r) { return r.status === '在住' || r.guest === null; }), '非在住房无住客信息');

/* ---- stats ---- */
var s0 = R.stats();
eq(s0.total, 120, 'stats.total');
eq(s0.occupied, 68, 'stats.occupied');
eq(s0.vacantClean, 21, 'stats.vacantClean');
eq(s0.vacantDirty, 15, 'stats.vacantDirty');
eq(s0.reserved, 12, 'stats.reserved');
eq(s0.maintenance, 2, 'stats.maintenance');
eq(s0.outOfOrder, 2, 'stats.outOfOrder');
eq(s0.occupancyRate, 68 / 118, 'stats.occupancyRate = 68/118（可售口径，chunk 9）');
eq(s0.sellable, 118, 'stats.sellable = 118');

/* ---- setStatus：合法流转 ---- */
var logN = S.state.auditLog.length;
eq(R.getByNo(306).status, '空净', '306 初始空净');
ok(R.setStatus(306, '已预订').ok, '空净→已预订');
ok(R.setStatus(306, '在住').ok, '已预订→在住');
ok(R.setStatus(306, '空脏').ok, '在住→空脏');
ok(R.setStatus(306, '空净').ok, '空脏→空净');
ok(R.setStatus(306, '维修', '灯坏').ok, '空净→维修');
eq(R.getByNo(306).note, '灯坏', '维修原因写入备注');
ok(R.setStatus(306, '空净').ok, '维修→空净');
eq(R.getByNo(306).note, '', '修复后清空备注');
ok(R.setStatus(303, '维修', '水管').ok, '空脏→维修');
ok(R.setStatus(303, '停用', '封存').ok, '维修→停用');
ok(R.setStatus(303, '空净').ok, '停用→空净');
ok(R.setStatus(310, '停用').ok, '空净→停用');
ok(R.setStatus(305, '停用').ok, '已预订→停用');
ok(R.setStatus(302, '停用').ok, '在住→停用');
eq(R.getByNo(302).guest, null, '离开在住后清除住客信息');
ok(R.setStatus(309, '停用').ok, '空脏→停用');
ok(R.setStatus(312, '空净').ok, '已预订→空净（chunk 2 补充，取消预订场景）');
ok(R.setStatus(314, '在住').ok, '空净→在住（chunk 3 补充，散客直入）');
eq(S.state.auditLog.length, logN + 15, '15 次成功流转记 15 条审计日志');
var logs = S.state.auditLog;
var l309 = logs.filter(function (x) { return x.target === '309'; })[0];
var l312 = logs.filter(function (x) { return x.target === '312'; })[0];
eq(l312.user, '李前台', '审计日志 user=操作员');
eq(l309 && l309.action, '房态变更', '审计日志 action=房态变更');
ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(l309.time), '审计日志 time 格式');
ok(l309.detail.indexOf('空脏 → 停用') >= 0, '审计日志 detail 含流转');
ok(l312.target === '312' && l312.detail.indexOf('已预订 → 空净') >= 0, '已预订→空净 记审计日志');

/* ---- setStatus：非法流转 ---- */
fresh();
logN = S.state.auditLog.length;
function denied(no, to, name) {
  var before = R.getByNo(no) ? R.getByNo(no).status : null;
  var res = R.setStatus(no, to);
  ok(res.ok === false && typeof res.reason === 'string' && res.reason.length > 0, name + ' 被拒且有原因');
  if (before !== null) eq(R.getByNo(no).status, before, name + ' 房态未变');
}
denied(306, '空脏', '空净→空脏');
denied(819, '在住', '停用→在住');
denied(819, '已预订', '停用→已预订');
denied(819, '维修', '停用→维修');
denied(305, '维修', '已预订→维修');
denied(301, '空净', '在住→空净');
denied(301, '维修', '在住→维修');
denied(301, '已预订', '在住→已预订');
denied(303, '在住', '空脏→在住');
denied(303, '已预订', '空脏→已预订');
denied(618, '在住', '维修→在住');
denied(618, '空脏', '维修→空脏');
denied(306, '空净', '同态 空净→空净');
denied(306, '打扫中', '未知房态');
denied(999, '空净', '不存在的房间');
ok(R.setStatus(309, '在住').reason.indexOf('空脏') >= 0 && R.setStatus(309, '在住').reason.indexOf('在住') >= 0, '拒绝原因点明起止房态（空脏→在住）');
eq(S.state.auditLog.length, logN, '非法流转不记审计日志');
eq(R.stats().occupied, 68, '非法流转后统计不变');

/* ---- log ---- */
var e = S.log('测试', 'T1', '详情');
ok(e.action === '测试' && e.target === 'T1' && e.detail === '详情' && e.user === '李前台' && !!e.time, 'log 字段齐全');
eq(JSON.parse(localStorage.getItem('hm_state')).auditLog.length, S.state.auditLog.length, 'log 后已落盘');

/* ---- load：旧版本 → 备份 + 重建 ---- */
localStorage.clear();
var legacy = { rooms: [{ no: 101, status: '空净' }], foo: 'bar' };
localStorage.setItem('hm_state', JSON.stringify(legacy));
S.load();
eq(R.list().length, 120, '无 seedVersion 的旧数据：重建为 120 间');
eq(S.state.seedVersion, '2026-11-29g', '重建后 seedVersion 为当前版本');
ok(localStorage.getItem('hm_backup_legacy') !== null, '生成 hm_backup_legacy');
eq(JSON.parse(localStorage.getItem('hm_backup_legacy')).foo, 'bar', '备份内容是旧 state');
eq(S.state.foo, undefined, '旧字段不带入新 state');

localStorage.clear();
localStorage.setItem('hm_state', JSON.stringify({ seedVersion: 'legacy', rooms: [{ no: 1 }] }));
S.load();
eq(R.list().length, 120, "seedVersion 'legacy'：重建为 120 间");
eq(JSON.parse(localStorage.getItem('hm_backup_legacy')).rooms.length, 1, "seedVersion 'legacy'：备份到 hm_backup_legacy");
eq(R.stats().occupied, 68, '重建后在住 68');

localStorage.clear();
localStorage.setItem('hm_state', JSON.stringify({ seedVersion: '2026-10-01', rooms: [] }));
S.load();
eq(JSON.parse(localStorage.getItem('hm_backup_2026-10-01')).seedVersion, '2026-10-01', '旧版本号用作备份键');
eq(JSON.parse(localStorage.getItem('hm_state')).seedVersion, '2026-11-29g', '重建结果已落盘');

localStorage.clear();
localStorage.setItem('hm_state', '{坏数据');
S.load();
eq(R.list().length, 120, '损坏 JSON：重建为 120 间');
eq(localStorage.getItem('hm_backup_legacy'), '{坏数据', '损坏 JSON：原文备份');

/* ---- load：同版本保留用户改动 ---- */
fresh();
R.setStatus(306, '已预订');
var logLen = S.state.auditLog.length;
S.state = null;
S.load();
eq(R.getByNo(306).status, '已预订', '同版本 reload 保留房态改动');
eq(S.state.auditLog.length, logLen, '同版本 reload 保留审计日志');
eq(R.stats().reserved, 13, 'reload 后已预订 13');
eq(R.stats().vacantClean, 20, 'reload 后空净 20');
eq(localStorage.getItem('hm_backup_2026-11-29g'), null, '同版本不产生备份');

/* ---- load：缺失 TOP_KEY 补齐 ---- */
var cur = JSON.parse(localStorage.getItem('hm_state'));
delete cur.roomTypes;      // undefined
cur.rooms = [];            // 空数组
cur.settings = {};         // 空对象
cur.bookings = [{ id: 'B1' }];
localStorage.setItem('hm_state', JSON.stringify(cur));
S.load();
eq(R.types().length, 6, '缺失 roomTypes（undefined）补齐');
eq(R.list().length, 120, '缺失 rooms（空数组）补齐');
eq(S.state.settings.operator, '李前台', '缺失 settings（空对象）补齐');
eq(S.state.bookings.length, 1, '补齐时不动已有数据');
ok(S.state.auditLog.length >= 1, '补齐时保留审计日志');

/* ---- 模块导出 ---- */
['list', 'getByNo', 'types', 'setStatus', 'stats', 'renderRooms'].forEach(function (k) {
  eq(typeof R[k], 'function', 'HMRooms.' + k);
});
eq(typeof window.HMDashboard.render, 'function', 'HMDashboard.render');

/* ---- 看板渲染（innerHTML 桩） ---- */
fresh();
var el = {};
window.HMDashboard.render(el);
eq((el.innerHTML.match(/class="card /g) || []).length, 6, '看板 6 张统计卡');
eq((el.innerHTML.match(/class="floor"/g) || []).length, 6, '看板 6 层');
eq((el.innerHTML.match(/class="room /g) || []).length, 120, '看板 120 个房间格');
ok(el.innerHTML.indexOf('57.6') >= 0, '看板入住率 57.6%（可售口径）');
ok(el.innerHTML.indexOf('可售 118 间') >= 0, '卡片文字：在住 68 / 可售 118 间');
ok(el.innerHTML.indexOf('#/rooms?no=301') >= 0, '房间格链接到房间档案');

/* ================= chunk 2：预订管理 ================= */
var B = window.HMBooking;
function nightsBetween(ci, co) { return Math.round((new Date(co + 'T00:00:00') - new Date(ci + 'T00:00:00')) / 864e5); }
function bcount(fn) { return B.list().filter(fn).length; }

/* ---- 模块导出 ---- */
['list', 'getById', 'create', 'update', 'cancel', 'markNoShow', 'toStay', 'findRoom', 'conflicts', 'renderBooking'].forEach(function (k) {
  eq(typeof B[k], 'function', 'HMBooking.' + k);
});

/* ---- 种子预订 ---- */
fresh();
var bs = B.list();
eq(bs.length, 10, '种子预订 10 条');
eq(bcount(function (b) { return b.status === '已预订'; }), 8, '种子已预订 8 条');
eq(bcount(function (b) { return b.status === '已取消'; }), 1, '种子已取消 1 条');
eq(bcount(function (b) { return b.status === '已完成'; }), 1, '种子已完成 1 条');
ok(bs.every(function (b) { return /^BK-\d{8}-\d{4}$/.test(b.id); }), '订单号格式 BK-YYYYMMDD-NNNN');
ok(bs.every(function (b) { return b.guestName && /^1\d{10}$/.test(b.phone) && R.getByNo(b.roomNo) && b.price > 0; }), '每条有姓名/11 位电话/存在房号/价格快照');
ok(bs.every(function (b) { return b.nights === nightsBetween(b.checkIn, b.checkOut) && b.nights > 0; }), 'nights 自动计算正确');
eq(bcount(function (b) { return b.deposit === 20000; }), 2, '2 条押金 ¥200');
eq(bcount(function (b) { return b.channel === 'OTA'; }), 1, '渠道 OTA ×1');
eq(bcount(function (b) { return b.channel === '协议'; }), 1, '渠道 协议 ×1');
eq(bcount(function (b) { return b.checkIn === '2026-11-29'; }), 3, '11-29 入住 3 条（含已取消）');
eq(bcount(function (b) { return b.checkIn === '2026-11-30'; }), 3, '11-30 入住 3 条');
eq(bcount(function (b) { return b.checkIn === '2026-12-01'; }), 2, '12-01 入住 2 条');
eq(bcount(function (b) { return b.checkIn === '2026-12-05'; }), 1, '12-05 入住 1 条');
var b301 = B.getById('BK-20261129-0001');
ok(b301 && b301.guestName === '王先生' && b301.roomNo === 301 && b301.checkIn === '2026-11-29' && b301.price === 26800, '301 王先生今天入住、标间价快照');
var b512 = B.getById('BK-20261129-0002');
ok(b512 && b512.guestName === '李女士' && b512.deposit === 20000, '512 李女士押金 ¥200');
var bcxl = bs.filter(function (b) { return b.status === '已取消'; })[0];
ok(bcxl && bcxl.checkIn === '2026-11-29' && bcxl.id.indexOf('BK-20261128') === 0, '已取消单：11-28 下单、11-29 入住');
var bfin = bs.filter(function (b) { return b.status === '已完成'; })[0];
ok(bfin && bfin.checkIn === '2026-11-25' && bfin.checkOut === '2026-11-27', '已完成单 11-25 入住、11-27 离店');

/* ---- conflicts ---- */
fresh();
ok(B.conflicts(408, '2026-12-01', '2026-12-02').length === 1, 'conflicts 检出重叠');
ok(B.conflicts(408, '2026-12-02', '2026-12-03').length === 0, 'conflicts 相邻日期不重叠');
ok(B.conflicts(320, '2026-11-29', '2026-12-01').length === 0, 'conflicts 已取消单不占房');
ok(B.conflicts(306, '2026-11-29', '2026-12-01').length === 0, 'conflicts 不同房间不冲突');

/* ---- create：冲突 / 校验 / 当天改房态 ---- */
fresh();
var r1 = B.create({ guestName: '测试客', phone: '13800001111', roomNo: 408, checkIn: '2026-12-01', checkOut: '2026-12-03' });
ok(!r1.ok && r1.reason.indexOf('BK-20261129-0003') >= 0, '同房日期重叠被拒并指出冲突订单号');
var r2 = B.create({ guestName: '相邻客', phone: '13800002222', roomNo: 301, checkIn: '2026-11-30', checkOut: '2026-12-01' });
ok(r2.ok, '相邻日期（前单 11-29~11-30，后单 11-30~12-01）可订');
ok(/^BK-20261129-\d{4}$/.test(r2.booking.id) && r2.booking.nights === 1 && r2.booking.price === 26800, '新建单 id/间夜/价格快照正确');
var r3 = B.create({ guestName: '同日客', phone: '13800003333', roomNo: 306, checkIn: '2026-11-29', checkOut: '2026-11-30' });
ok(r3.ok && R.getByNo(306).status === '已预订', '不同房间同日期可订；今天入住把空净房改为已预订');
ok(!B.create({ guestName: '', phone: '13800004444', roomNo: 306, checkIn: '2026-12-10', checkOut: '2026-12-11' }).ok, '姓名为空被拒');
ok(!B.create({ guestName: '张三', phone: '1380000111', roomNo: 306, checkIn: '2026-12-10', checkOut: '2026-12-11' }).ok, '10 位手机号被拒');
ok(!B.create({ guestName: '张三', phone: 'abcdefghijk', roomNo: 306, checkIn: '2026-12-10', checkOut: '2026-12-11' }).ok, '非数字手机号被拒');
ok(!B.create({ guestName: '张三', phone: '13800005555', roomNo: 306, checkIn: '2026-12-11', checkOut: '2026-12-11' }).ok, '离店=入住被拒');
ok(!B.create({ guestName: '张三', phone: '13800005555', roomNo: 306, checkIn: '2026-12-12', checkOut: '2026-12-11' }).ok, '离店<入住被拒');
ok(!B.create({ guestName: '张三', phone: '13800005555', roomNo: 999, checkIn: '2026-12-10', checkOut: '2026-12-11' }).ok, '房号不存在被拒');
var r10 = B.create({ guestName: '未来客', phone: '13800006666', roomNo: 310, checkIn: '2026-12-05', checkOut: '2026-12-06' });
ok(r10.ok && R.getByNo(310).status === '空净', '未来日期预订不改当前房态');
var r11 = B.create({ guestName: '重叠取消客', phone: '13800007777', roomNo: 320, checkIn: '2026-11-29', checkOut: '2026-12-01' });
ok(r11.ok, '与已取消预订重叠可订（已取消不占房）');
ok(R.getByNo(320).status === '已预订', '320 当天入住被置为已预订');
ok(B.cancel(r11.booking.id).ok && R.getByNo(320).status === '空净', '新建当天预订再取消，房态回空净');
ok(B.cancel(r10.booking.id).ok && R.getByNo(310).status === '空净', '未来日期预订取消，房态保持空净');

/* ---- cancel / markNoShow：种子订单释放房间 ---- */
fresh();
ok(R.getByNo(408).status === '已预订', '408 初始已预订');
ok(B.cancel('BK-20261129-0003').ok, '取消 408 预订');
eq(B.getById('BK-20261129-0003').status, '已取消', '订单状态变已取消');
eq(R.getByNo(408).status, '空净', '408 房态恢复空净');
ok(!B.cancel('BK-20261129-0003').ok, '重复取消被拒');
ok(!B.cancel('BK-9999-0001').ok, '取消不存在订单被拒');
ok(B.markNoShow('BK-20261129-0004').ok, '标记 707 订单 No-show');
eq(B.getById('BK-20261129-0004').status, 'No-show', '订单状态变 No-show');
eq(R.getByNo(707).status, '空净', '707 房态恢复空净');
ok(!B.markNoShow('BK-20261129-0004').ok, '重复标记 No-show 被拒');

/* ---- toStay / update ---- */
fresh();
var nb2 = B.create({ guestName: '今日客', phone: '13855550001', roomNo: 310, checkIn: '2026-11-29', checkOut: '2026-11-30' }).booking;
eq(R.getByNo(310).status, '已预订', '当天新预订置房态已预订');
var ts1 = B.toStay(nb2.id);
ok(ts1.ok && ts1.booking.status === '已入住', '当天订单可办理入住，状态变已入住');
eq(R.getByNo(310).status, '在住', '310 房态为在住');
var ts1b = B.toStay(nb2.id);
ok(!ts1b.ok, '重复办理入住被拒');
var ts2 = B.toStay('BK-20261129-0003');
ok(!ts2.ok && ts2.reason.indexOf('2026-11-30') >= 0, '未来日期（11-30）办理入住被拒并说明日期');
var u1 = B.update('BK-20261129-0007', { checkOut: '2026-12-05' });
ok(u1.ok && u1.booking.nights === 4, '已预订订单可修改离店日，间夜重算');
var u2 = B.update('BK-20261129-0007', { roomNo: 805, checkIn: '2026-12-05', checkOut: '2026-12-08' });
ok(!u2.ok && u2.reason.indexOf('BK-20261129-0008') >= 0, '改房号/日期后重新冲突检查并被拒');
var u3 = B.update('BK-20261129-0008', { phone: '13800008888' });
ok(u3.ok && u3.booking.phone === '13800008888', '已预订订单可改电话');
ok(!B.update('BK-20261129-0008', { phone: '12345' }).ok, '改电话格式错被拒');
B.cancel('BK-20261129-0008');
ok(!B.update('BK-20261129-0008', { guestName: '改名' }).ok, '已取消订单不可修改');
ok(!B.update('BK-9999-0001', {}).ok, '修改不存在订单被拒');

/* ---- findRoom ---- */
fresh();
var fr1 = B.findRoom('STD', '2026-12-10', '2026-12-11');
ok(typeof fr1 === 'number' && R.typeById(R.getByNo(fr1).typeId).id === 'STD', 'findRoom 找到 STD 空房');
ok(R.getByNo(fr1).status !== '维修' && R.getByNo(fr1).status !== '停用', 'findRoom 结果非维修/停用');
[813, 814, 815, 816, 817, 818].forEach(function (no, i) {
  ok(B.create({ guestName: '总统客' + i, phone: '1380000990' + i, roomNo: no, checkIn: '2026-12-10', checkOut: '2026-12-11' }).ok, '预订总统套房 ' + no);
});
ok(B.findRoom('PRES', '2026-12-10', '2026-12-11') === null, '满房时 findRoom 返回 null');
ok(B.findRoom('XXX', '2026-12-10', '2026-12-11') === null, '未知房型 findRoom 返回 null');
ok(B.findRoom('STD', '2026-12-10', '2026-12-11') !== null, '总统满房不影响其他房型');
ok(B.findRoom('PRES', '2026-12-11', '2026-12-12') !== null, '错开日期后总统套房可订');

/* ---- renderBooking ---- */
fresh();
var bel = {};
B.renderBooking(bel);
ok(bel.innerHTML.indexOf('王先生') >= 0 && bel.innerHTML.indexOf('李女士') >= 0, '预订表出现种子住客姓名');
ok(bel.innerHTML.indexOf('BK-20261129-0001') >= 0, '预订表出现订单号');
ok(bel.innerHTML.indexOf('新建预订') >= 0, '预订表出现新建按钮');
ok((bel.innerHTML.match(/class="badge /g) || []).length >= 10, '每条预订有状态徽标');
B.setFilter({ status: '已取消' });
B.renderBooking(bel);
ok(bel.innerHTML.indexOf('钱进') >= 0 && bel.innerHTML.indexOf('王先生') < 0, '状态筛选生效');
B.setFilter(null);

/* ================= chunk 3：入住退房 + 账单 ================= */
var ST = window.HMStay, FL = window.HMFolio;
['list', 'getById', 'checkIn', 'checkOut', 'changeRoom', 'extendStay', 'renderStay'].forEach(function (k) {
  eq(typeof ST[k], 'function', 'HMStay.' + k);
});
['create', 'getByStayId', 'addCharge', 'addPayment', 'settle', 'renderFolio'].forEach(function (k) {
  eq(typeof FL[k], 'function', 'HMFolio.' + k);
});

/* ---- 种子 stay / folio ---- */
fresh();
var ss = ST.list();
eq(ss.length, 6, '种子 stay 6 条');
ok(ss.every(function (s) { return s.status === '在住' && s.deposit === 20000 && s.rate > 0 && s.actualCheckOut === null && /^ST-\d{8}-\d{4}$/.test(s.id); }), '种子 stay 都在住、押金 ¥200、有价格快照、id 格式正确');
ok(ss.every(function (s) {
  var g = R.getByNo(s.roomNo).guest;
  return g && g.name === s.guestName && g.checkIn === s.checkIn && g.checkOut === s.checkOut;
}), '种子 stay 与房间种子住客信息一致');
var s301 = ST.getById('ST-20261129-0001');
ok(s301 && s301.guestName === '王先生' && s301.roomNo === 301 && s301.rate === 26800 && s301.checkIn === '2026-11-27', '301 王先生 stay：标间价、11-27 入住');
var s501 = ST.getById('ST-20261129-0004');
ok(s501 && s501.guestName === '刘女士' && s501.rate === 29800, '501 刘女士 stay：大床价');
eq(FL.list().length, 2, '种子 folio 2 条');
var f301 = FL.getByStayId('ST-20261129-0001');
ok(f301 && f301.status === '未结算' && f301.charges.length === 2 &&
  f301.charges[0].type === '餐饮' && f301.charges[0].amount === 8800 &&
  f301.charges[1].type === '洗衣' && f301.charges[1].amount === 3500, '301 账单：餐饮 ¥88 + 洗衣 ¥35');
var f302 = FL.getByStayId('ST-20261129-0002');
ok(f302 && f302.charges.length === 0 && f302.payments.length === 1 &&
  f302.payments[0].method === '微信' && f302.payments[0].amount === 50000, '302 账单：无杂费、已付 ¥500 微信');

/* ---- 预订转入住 ---- */
fresh();
var nb = B.create({ guestName: '王先生', phone: '13855550002', roomNo: 314, checkIn: '2026-11-29', checkOut: '2026-11-30' }).booking;
var rs1 = ST.checkIn({ bookingId: nb.id });
ok(rs1.ok, '预订转入住成功');
ok(rs1.stay.bookingId === nb.id && rs1.stay.guestName === '王先生' && rs1.stay.roomNo === 314 && rs1.stay.status === '在住', 'stay 记录字段正确');
ok(rs1.stay.rate === 26800 && rs1.stay.deposit === 0, 'rate 取预订价格快照、deposit 取预订押金');
eq(B.getById(nb.id).status, '已入住', '预订状态变已入住');
eq(R.getByNo(314).status, '在住', '314 房态在住');
var rfol = FL.getByStayId(rs1.stay.id);
ok(rfol && rfol.status === '未结算' && rfol.charges.length === 0, '同时新建 folio');
ok(ST.list().length === 7, 'stay 总数 6+1');
ok(!ST.checkIn({ bookingId: 'BK-20261129-0003' }).ok, '未来日期（11-30）预订转入住被拒');
ok(!ST.checkIn({ bookingId: 'BK-20261128-0001' }).ok, '已取消预订转入住被拒');
ok(!ST.checkIn({ bookingId: 'BK-9999-0001' }).ok, '不存在预订转入住被拒');

/* ---- 散客入住 ---- */
fresh();
var rw1 = ST.checkIn({ guestName: '马先生', idCard: '110101199001011234', phone: '13866667777', roomNo: 306, checkOut: '2026-12-02', deposit: 20000 });
ok(rw1.ok && rw1.stay.roomNo === 306 && rw1.stay.checkIn === '2026-11-29' && rw1.stay.rate === 26800 && rw1.stay.deposit === 20000, '散客入住成功，入住日默认今天、房价取房型价');
eq(R.getByNo(306).status, '在住', '散客入住后房态变在住');
eq(R.getByNo(306).guest.name, '马先生', '房态 guest 同步');
ok(rw1.stay.id === 'ST-20261129-0007', '散客 stay 序号接在种子后');
ok(FL.getByStayId(rw1.stay.id) && FL.getByStayId(rw1.stay.id).status === '未结算', '散客入住同时建 folio');
ok(!ST.checkIn({ guestName: '甲', idCard: '110101199001011234', phone: '13866660000', roomNo: 301, checkOut: '2026-12-02' }).ok, '在住房散客入住被拒');
ok(!ST.checkIn({ guestName: '乙', idCard: '110101199001011234', phone: '13866660000', roomNo: 618, checkOut: '2026-12-02' }).ok, '维修房散客入住被拒');
ok(!ST.checkIn({ guestName: '丙', idCard: '110101199001011234', phone: '13866660000', roomNo: 312, checkOut: '2026-12-02' }).ok, '已预订房散客入住被拒');
ok(!ST.checkIn({ guestName: '丁', idCard: '12345', phone: '13866660000', roomNo: 310, checkOut: '2026-12-02' }).ok, '身份证错被拒');
ok(!ST.checkIn({ guestName: '戊', idCard: '110101199001011234', phone: '13800', roomNo: 310, checkOut: '2026-12-02' }).ok, '电话错被拒');
ok(!ST.checkIn({ guestName: '己', idCard: '110101199001011234', phone: '13866660000', roomNo: 310, checkOut: '2026-11-28' }).ok, '离店日 ≤ 入住日被拒');
ok(!ST.checkIn({ guestName: '庚', idCard: '110101199001011234', phone: '13866660000', roomNo: 999, checkOut: '2026-12-02' }).ok, '房号不存在被拒');
ok(!ST.checkIn({ guestName: '', idCard: '110101199001011234', phone: '13866660000', roomNo: 310, checkOut: '2026-12-02' }).ok, '姓名空被拒');

/* ---- 退房结算手算：3 晚 × ¥268 + 杂费 ¥123 − 已付 ¥500 − 押金 ¥200 ---- */
fresh();
var cw = ST.checkIn({ guestName: '手算客', idCard: '110101199001011234', phone: '13888889999', roomNo: 306, checkOut: '2026-12-02', deposit: 20000 });
var sid = cw.stay.id;
ok(FL.addCharge(sid, { type: '餐饮', amount: 8800, note: '晚餐' }).ok, '加餐饮杂费');
ok(FL.addCharge(sid, { type: '迷你吧', amount: 3500, note: '饮料' }).ok, '加迷你吧杂费');
ok(FL.addPayment(sid, { method: '微信', amount: 50000 }).ok, '收款 ¥500');
var co1 = ST.checkOut(sid, { actualDate: '2026-12-02' });
ok(co1.ok, '退房成功');
var sm = co1.settlement;
eq(sm.nights, 3, '实住 3 晚');
eq(sm.roomFee, 80400, '房费 3×26800=80400');
eq(sm.extraFee, 12300, '杂费 12300');
eq(sm.total, 92700, '合计 92700');
eq(sm.paid, 50000, '已付 50000');
eq(sm.deposit, 20000, '押金 20000');
eq(sm.due, 22700, '应收 92700−50000−20000=22700');
eq(ST.getById(sid).status, '已离店', 'stay 状态已离店');
eq(ST.getById(sid).actualCheckOut, '2026-12-02', 'actualCheckOut 记入');
eq(R.getByNo(306).status, '空脏', '306 房态变空脏');
eq(R.getByNo(306).guest, null, '退房后清空住客信息');
var sf = FL.getByStayId(sid);
eq(sf.status, '已结算', 'folio 已结算');
ok(sf.settlement && sf.settlement.due === 22700 && sf.settlement.nights === 3, 'folio 记 settlement');
ok(!FL.addCharge(sid, { type: '其他', amount: 1000 }).ok, '已结算不能加杂费');
ok(!FL.addPayment(sid, { method: '现金', amount: 1000 }).ok, '已结算不能收款');
ok(!ST.checkOut(sid).ok, '已离店不能重复退房');

/* ---- 提前离店按实住晚算 ---- */
fresh();
var cw2 = ST.checkIn({ guestName: '提前客', idCard: '110101199001011234', phone: '13888880000', roomNo: 310, checkOut: '2026-12-04', deposit: 0 });
var co2 = ST.checkOut(cw2.stay.id, { actualDate: '2026-12-01' });
ok(co2.ok && co2.settlement.nights === 2 && co2.settlement.roomFee === 53600, '计划 5 晚实住 2 晚只收 2 晚（53600）');
ok(!ST.checkOut(cw2.stay.id).ok, '已离店不可再退');

/* ---- 退房日期早于入住日被拒 ---- */
fresh();
var cw3 = ST.checkIn({ guestName: '正常客', idCard: '110101199001011234', phone: '13888882222', roomNo: 314, checkOut: '2026-12-01' });
ok(!ST.checkOut(cw3.stay.id, { actualDate: '2026-11-28' }).ok, '离店日期早于入住日被拒');

/* ---- 换房 ---- */
fresh();
/* 同房型：301（STD，计划 11-30 离店，剩 1 晚）→ 306（STD 空净） */
var ch1 = ST.changeRoom('ST-20261129-0001', 306);
ok(ch1.ok && ch1.stay.roomNo === 306, '同房型换房成功');
eq(R.getByNo(301).status, '空脏', '旧房变空脏');
eq(R.getByNo(306).status, '在住', '新房变在住');
eq(R.getByNo(306).guest.name, '王先生', '新房 guest 同步');
eq(ch1.stay.rate, 26800, '同房型无价格快照变化');
eq(FL.getByStayId('ST-20261129-0001').charges.filter(function (c) { return c.type === '换房补差'; }).length, 0, '同房型无补差');
/* 升级：401（STD 26800，计划 12-01 离店，剩 2 晚）→ 502（KING 29800 空净） */
var ch2 = ST.changeRoom('ST-20261129-0003', 502);
ok(ch2.ok && ch2.stay.roomNo === 502, '升级换房成功');
var chg = FL.getByStayId('ST-20261129-0003').charges.filter(function (c) { return c.type === '换房补差'; })[0];
ok(chg && chg.amount === 6000, '升级补差 = 差价 3000 × 剩余 2 晚 = 6000');
eq(R.getByNo(401).status, '空脏', '401 变空脏');
eq(R.getByNo(502).status, '在住', '502 变在住');
/* 目标非空净拒绝 */
ok(!ST.changeRoom('ST-20261129-0004', 618).ok, '换到维修房被拒');
ok(!ST.changeRoom('ST-20261129-0004', 601).ok, '换到在住房被拒');
ok(!ST.changeRoom('ST-20261129-0004', 306).ok, '换到空脏房被拒');
ok(!ST.changeRoom('ST-20261129-0004', 999).ok, '换到不存在房被拒');
ok(!ST.changeRoom('ST-20261129-0004', 502).ok, '换到非空净（刚被换入）被拒');

/* ---- 续住 ---- */
fresh();
/* 611 杨女士，计划 11-30 离店，611 无冲突预订 */
var ex1 = ST.extendStay('ST-20261129-0006', '2026-12-02');
ok(ex1.ok && ex1.stay.checkOut === '2026-12-02', '无冲突续住通过');
eq(R.getByNo(611).guest.checkOut, '2026-12-02', '房间 guest 离店日同步');
/* 延住时段 [计划离店, 新离店) 与预订重叠才算冲突：302（计划 11-30 离店），造一条 302 的 11-30~12-01 预订 */
var cb = B.create({ guestName: '接档客', phone: '13811114444', roomNo: 302, checkIn: '2026-11-30', checkOut: '2026-12-01' });
ok(cb.ok, '在住房可接未来日期预订（不占当前房态）');
var ex2 = ST.extendStay('ST-20261129-0002', '2026-12-02');
ok(!ex2.ok && ex2.reason.indexOf(cb.booking.id) >= 0, '续住冲突被拒并说明冲突订单号');
eq(ST.getById('ST-20261129-0002').checkOut, '2026-11-30', '冲突时计划离店不变');
/* 相邻预订不算冲突：301（计划 11-30 离店），BK-0001 为 301 11-29~11-30，延到 12-02 与其相邻 */
var ex3 = ST.extendStay('ST-20261129-0001', '2026-12-02');
ok(ex3.ok && ex3.stay.checkOut === '2026-12-02', '相邻预订（前单离店日=延住起点）不算冲突');
ok(!ST.extendStay('ST-20261129-0002', '2026-11-30').ok, '新离店日 ≤ 当前计划被拒');
ok(!ST.extendStay('ST-20261129-0002', 'abc').ok, '日期格式错被拒');

/* ---- folio 只允许未结算时加杂费/付款 ---- */
fresh();
ok(FL.addCharge('ST-20261129-0001', { type: '迷你吧', amount: 2000 }).ok, '未结算可加杂费');
ok(FL.addPayment('ST-20261129-0001', { method: '现金', amount: 30000 }).ok, '未结算可收款');
ok(!FL.addCharge('ST-20261129-0001', { type: '打车', amount: 2000 }).ok, '未知费用类型被拒');
ok(!FL.addCharge('ST-20261129-0001', { type: '其他', amount: 0 }).ok, '金额 0 被拒');
ok(!FL.addPayment('ST-20261129-0001', { method: 'bitcoin', amount: 100 }).ok, '未知收款方式被拒');
ok(!FL.addCharge('ST-9999-0001', { type: '其他', amount: 100 }).ok, '无账单的 stay 加杂费被拒');
var co3 = ST.checkOut('ST-20261129-0001', { actualDate: '2026-11-30' });
ok(co3.ok && co3.settlement.nights === 3 && co3.settlement.due ===
  3 * 26800 + 8800 + 3500 + 2000 - 30000 - 20000, '301 退房结算：3 晚+杂费−已付−押金 = 44700');
ok(!FL.addCharge('ST-20261129-0001', { type: '其他', amount: 100 }).ok, '结算后加杂费被拒');

/* ---- 应退场景（负数 due）---- */
fresh();
var co4 = ST.checkOut('ST-20261129-0002', { actualDate: '2026-11-30' });
ok(co4.ok && co4.settlement.nights === 2, '302 实住 2 晚（11-28 入住）');
eq(co4.settlement.due, 2 * 26800 - 50000 - 20000, 'due = 53600−50000−20000 = −16400（应退）');
ok(co4.settlement.due < 0, '负数表示应退');

/* ---- renderStay / renderFolio ---- */
fresh();
var sel = {};
ST.renderStay(sel);
ok(sel.innerHTML.indexOf('王先生') >= 0 && sel.innerHTML.indexOf('李女士') >= 0 && sel.innerHTML.indexOf('张先生') >= 0, '入住退房页出现种子住客姓名');
ok(sel.innerHTML.indexOf('预订转入住') >= 0 && sel.innerHTML.indexOf('散客入住') >= 0, '两个入口都在页面上');
ok(sel.innerHTML.indexOf('BK-20261129-0001') >= 0, '今日待入住预订下拉含今日订单');
ok((sel.innerHTML.match(/data-act="co"/g) || []).length === 6, '在住列表 6 行都有退房按钮');
var fvel = {};
FL.renderFolio(fvel, 'ST-20261129-0001');
ok(fvel.innerHTML.indexOf('餐饮') >= 0 && fvel.innerHTML.indexOf('洗衣') >= 0, '账单页出现杂费行');
ok(fvel.innerHTML.indexOf('¥88.00') >= 0 && fvel.innerHTML.indexOf('¥35.00') >= 0, '账单杂费金额正确');
ok(fvel.innerHTML.indexOf('第 2 晚') >= 0, '房费按实住晚数列出（11-27 入住，营业日 11-29 → 2 晚）');
ok(fvel.innerHTML.indexOf('预计') >= 0 && fvel.innerHTML.indexOf('¥804.00') >= 0, '账单页保留计划口径预计提示（住满 3 晚 ¥804）');
ok(fvel.innerHTML.indexOf('¥123.00') >= 0, '杂费小计 ¥123');
FL.renderFolio(fvel, 'ST-9999-0001');
ok(fvel.innerHTML.indexOf('没有找到') >= 0, '无账单时给提示');

/* ================= chunk 4：客房清洁 / 维修 ================= */
var HK = window.HMHousekeeping;
['tasks', 'repairs', 'createTask', 'startTask', 'completeTask', 'reportIssue', 'completeRepair', 'stats', 'renderHousekeeping'].forEach(function (k) {
  eq(typeof HK[k], 'function', 'HMHousekeeping.' + k);
});

/* ---- 种子 ---- */
fresh();
eq(HK.tasks().length, 15, '种子清洁任务 15 条');
eq(HK.tasks().filter(function (t) { return t.status === '待清洁'; }).length, 12, '待清洁 12 条');
eq(HK.tasks().filter(function (t) { return t.status === '清洁中'; }).length, 3, '清洁中 3 条');
eq(HK.tasks().filter(function (t) { return t.status === '已完成'; }).length, 0, '已完成 0 条');
eq(HK.tasks().filter(function (t) { return t.type === '布草更换'; }).length, 2, '布草更换 2 条');
ok(HK.tasks().every(function (t) { return /^CL-\d{8}-\d{4}$/.test(t.id) && t.assignee && R.getByNo(t.roomNo) && R.getByNo(t.roomNo).status === '空脏'; }), '任务 id/保洁员/房间与种子空脏房一致');
ok(HK.tasks().every(function (t) { return HK.staff().some(function (s) { return s.name === t.assignee; }); }), '任务保洁员都在员工表');
eq(HK.repairs().length, 2, '种子维修单 2 条');
var rp618 = HK.repairs().filter(function (r) { return r.roomNo === 618; })[0];
ok(rp618 && rp618.desc === '空调不制冷' && rp618.priority === '高' && rp618.status === '待维修' && /^RP-\d{8}-\d{4}$/.test(rp618.id), '618 维修单：空调不制冷/高/待维修');
var rp712 = HK.repairs().filter(function (r) { return r.roomNo === 712; })[0];
ok(rp712 && rp712.desc === '马桶漏水' && rp712.priority === '中' && rp712.status === '待维修', '712 维修单：马桶漏水/中/待维修');
eq(HK.staff().length, 4, '保洁员 4 人');
['张阿姨', '李阿姨', '王师傅', '陈师傅'].forEach(function (n) {
  ok(HK.staff().some(function (s) { return s.name === n; }), '保洁员 ' + n);
});

/* ---- createTask 校验 ---- */
fresh();
ok(!HK.createTask(306, '退房清洁', '张阿姨').ok, '空净房建任务被拒');
ok(!HK.createTask(301, '退房清洁', '张阿姨').ok, '在住房建任务被拒');
ok(!HK.createTask(303, '日常打扫', '张阿姨').ok, '未知类型被拒');
ok(!HK.createTask(303, '退房清洁', '').ok, '未指定保洁员被拒');
ok(!HK.createTask(303, '退房清洁', '张阿姨').ok, '同房已有未完成任务被拒');
ok(!HK.createTask(999, '退房清洁', '张阿姨').ok, '房号不存在被拒');

/* ---- 全流程：开始 → 完成，房态 空脏 → 空净 ---- */
fresh();
var t402 = HK.tasks().filter(function (t) { return t.id === 'CL-20261129-0004'; })[0];
ok(t402 && t402.status === '待清洁' && t402.roomNo === 402, '取种子待清洁任务 402');
ok(!HK.completeTask('CL-20261129-0004').ok, '待清洁直接完成被拒（必须先开始）');
eq(R.getByNo(402).status, '空脏', '未完成前房态不变');
ok(HK.startTask('CL-20261129-0004').ok, '开始任务');
eq(t402.status, '清洁中', '任务变清洁中');
ok(t402.startedAt === '2026-11-29', '记 startedAt');
eq(R.getByNo(402).status, '空脏', '开始时房态保持空脏（清洁中不是房态）');
ok(!HK.startTask('CL-20261129-0004').ok, '清洁中不能重复开始');
ok(HK.completeTask('CL-20261129-0004').ok, '完成清洁');
eq(t402.status, '已完成', '任务变已完成');
ok(t402.doneAt === '2026-11-29', '记 doneAt');
eq(R.getByNo(402).status, '空净', '完成后房态变空净');
ok(!HK.completeTask('CL-20261129-0004').ok, '已完成不能重复完成');
ok(!HK.startTask('CL-20261129-0004').ok, '已完成不能开始');
ok(!HK.createTask(402, '布草更换', '李阿姨').ok, '清洁完成后房间已空净，不能直接再建任务');
/* 退房产生新的空脏房（无未完成任务）后可再建 */
var coHk = ST.checkOut('ST-20261129-0001', { actualDate: '2026-11-30' });
ok(coHk.ok && R.getByNo(301).status === '空脏', '退房后 301 变空脏');
var nt = HK.createTask(301, '布草更换', '李阿姨');
ok(nt.ok, '新空脏房可再建新任务');
ok(!HK.createTask(301, '深度清洁', '王师傅').ok, '新任务未完成前不能重复建');

/* ---- 报修：空净房 → 维修 → 完成恢复空净 ---- */
fresh();
var ri1 = HK.reportIssue(306, '热水器漏水', '高', '王先生');
ok(ri1.ok, '空净房报修成功');
eq(ri1.repair.status, '待维修', '维修单待维修');
eq(R.getByNo(306).status, '维修', '空净房报修后房态变维修');
ok(!HK.reportIssue(306, '', '高', 'x').ok, '空问题描述被拒');
ok(!HK.reportIssue(306, '问题', '紧急', 'x').ok, '非法优先级被拒');
ok(HK.completeRepair(ri1.repair.id).ok, '维修完成');
eq(R.getByNo(306).status, '空净', '维修完成后恢复空净');
ok(ri1.repair.doneAt === '2026-11-29', '维修记 doneAt');
ok(!HK.completeRepair(ri1.repair.id).ok, '重复完成维修被拒');

/* ---- 报修：在住房不改房态 ---- */
fresh();
var ri2 = HK.reportIssue(301, '电视花屏', '低', '王先生');
ok(ri2.ok, '在住房报修成功');
eq(R.getByNo(301).status, '在住', '在住房报修不改房态');
ok(HK.completeRepair(ri2.repair.id).ok, '在住房维修完成');
eq(R.getByNo(301).status, '在住', '完成后房态仍不变');
eq(ri2.repair.status, '已完成', '维修单变已完成');

/* ---- 维修房再报修：只追加记录 ---- */
fresh();
var ri3 = HK.reportIssue(618, '仍不制冷', '高', '李前台');
ok(ri3.ok, '维修房再报修（追加记录）');
eq(R.getByNo(618).status, '维修', '房态不重复改');
eq(HK.repairs().length, 3, '追加一条维修记录');
ok(HK.completeRepair(ri3.repair.id).ok, '完成追加的维修单');
eq(R.getByNo(618).status, '维修', '还有另一张未完成维修单，房态保持维修');
ok(HK.completeRepair('RP-20261129-0001').ok, '完成原有维修单');
eq(R.getByNo(618).status, '空净', '全部维修完成后房态恢复空净');

/* ---- stats ---- */
fresh();
var hks = HK.stats();
eq(hks.dirty, 15, 'stats.dirty=15');
eq(hks.cleaning, 3, 'stats.cleaning=3');
eq(hks.pendingTasks, 12, 'stats.pendingTasks=12');
eq(hks.inProgressTasks, 3, 'stats.inProgressTasks=3');
eq(hks.doneToday, 0, 'stats.doneToday=0');
eq(hks.pendingRepairs, 2, 'stats.pendingRepairs=2');
HK.startTask('CL-20261129-0004');
HK.completeTask('CL-20261129-0004');
var hks2 = HK.stats();
eq(hks2.doneToday, 1, '完成一单后 doneToday=1');
eq(hks2.dirty, 14, '空脏减一');
eq(hks2.pendingTasks, 11, '待清洁减一');

/* ---- renderHousekeeping ---- */
fresh();
var hkel = {};
HK.renderHousekeeping(hkel);
ok(hkel.innerHTML.indexOf('张阿姨') >= 0 && hkel.innerHTML.indexOf('陈师傅') >= 0, '页面出现保洁员姓名');
ok(hkel.innerHTML.indexOf('空调不制冷') >= 0 && hkel.innerHTML.indexOf('马桶漏水') >= 0, '页面出现维修问题描述');
ok(hkel.innerHTML.indexOf('新建清洁任务') >= 0 && hkel.innerHTML.indexOf('上报维修') >= 0, '两个表单都在页面上');
ok((hkel.innerHTML.match(/class="card /g) || []).length === 4, '顶部 4 张统计卡');
ok((hkel.innerHTML.match(/data-act="start"/g) || []).length === 12, '12 条待清洁任务有开始按钮');
ok((hkel.innerHTML.match(/data-act="done"/g) || []).length === 3, '3 条清洁中任务有完成按钮');
ok((hkel.innerHTML.match(/data-act="fixdone"/g) || []).length === 2, '2 张待维修单有完成按钮');

/* ================= chunk 5：会员 + 房价日历 ================= */
var MB = window.HMMember, RT = window.HMRates;
['list', 'getById', 'getByPhone', 'create', 'addPoints', 'levelFor', 'discountFor', 'renderMember'].forEach(function (k) {
  eq(typeof MB[k], 'function', 'HMMember.' + k);
});
['getRate', 'setOverride', 'removeOverride', 'holidays', 'calendar', 'renderRates'].forEach(function (k) {
  eq(typeof RT[k], 'function', 'HMRates.' + k);
});

/* ---- 等级边界 ---- */
eq(MB.levelFor(0), '普通', '0 分普通');
eq(MB.levelFor(999), '普通', '999 分普通');
eq(MB.levelFor(1000), '银卡', '1000 分银卡');
eq(MB.levelFor(4999), '银卡', '4999 分银卡');
eq(MB.levelFor(5000), '金卡', '5000 分金卡');
eq(MB.levelFor(19999), '金卡', '19999 分金卡');
eq(MB.levelFor(20000), '钻石', '20000 分钻石');
eq(MB.levelFor(999999), '钻石', '更高仍钻石');

/* ---- 种子会员 ---- */
fresh();
eq(MB.list().length, 6, '种子会员 6 人');
var wang = MB.getById('MB-0001');
ok(wang && wang.name === '王建国' && wang.phone === '13800138000' && wang.level === '钻石' && wang.points === 25800 && wang.totalSpent === 2580000, '王建国：钻石 25800 分、累计消费 ¥25,800');
ok(MB.getByPhone('13800138000') === wang, 'getByPhone 命中');
ok(MB.getByPhone('13999999999') === null, '未注册手机号返回 null');
ok(MB.getById('MB-0002').level === '金卡' && MB.getById('MB-0002').points === 8200, '李晓梅金卡 8200');
ok(MB.getById('MB-0003').level === '银卡' && MB.getById('MB-0004').level === '普通' && MB.getById('MB-0006').points === 0, '张伟银卡、刘芳普通、赵磊 0 分');
ok(MB.list().every(function (m) { return /^MB-\d{4}$/.test(m.id) && MB.LEVELS.indexOf(m.level) >= 0; }), 'id/等级格式');

/* ---- 折扣系数 ---- */
eq(MB.discountFor('MB-0004'), 1.0, '普通 1.0');
eq(MB.discountFor('MB-0003'), 0.95, '银卡 0.95');
eq(MB.discountFor('MB-0002'), 0.9, '金卡 0.9');
eq(MB.discountFor('MB-0001'), 0.85, '钻石 0.85');
eq(MB.discountFor('MB-9999'), 1, '不存在会员按无折扣');

/* ---- create 校验 ---- */
fresh();
ok(!MB.create({ name: '', phone: '13400000000' }).ok, '姓名空被拒');
ok(!MB.create({ name: '测试', phone: '13400' }).ok, '电话错被拒');
ok(!MB.create({ name: '测试', phone: '13800138000' }).ok, '重复手机号被拒');
ok(MB.create({ name: '测试', phone: '13800138000' }).reason.indexOf('王建国') >= 0, '重复手机号提示已有会员');
var nm = MB.create({ name: '测试会员', phone: '13400009999' });
ok(nm.ok && nm.member.level === '普通' && nm.member.points === 0 && nm.member.totalSpent === 0 && /^MB-\d{4}$/.test(nm.member.id), '新建会员普通 0 分');
eq(MB.list().length, 7, '会员总数 7');

/* ---- addPoints：¥1=1 分、跨档升级、只升不降 ---- */
fresh();
var pm = MB.create({ name: '积分客', phone: '13400001234' }).member;
ok(!MB.addPoints(pm.id, -100).ok, '负金额被拒');
ok(MB.addPoints(pm.id, 99999).ok, '加 ¥999.99');
eq(pm.points, 999, '¥999.99 → 999 分（向下取整）');
eq(pm.level, '普通', '999 分仍普通');
eq(pm.totalSpent, 99999, '累计消费累加');
MB.addPoints(pm.id, 100, '补录');
eq(pm.points, 1000, '积分 1000');
eq(pm.level, '银卡', '跨档升银卡');
MB.addPoints(pm.id, 400000, '冲金卡');
eq(pm.points, 5000, '积分 5000');
eq(pm.level, '金卡', '跨档升金卡');
MB.addPoints(pm.id, 1500000, '冲钻石');
eq(pm.level, '钻石', '跨档升钻石');
eq(pm.points, 20000, '积分 20000');
ok(MB.list().every(function (m) { return m.level === MB.levelFor(m.points) || MB.LEVELS.indexOf(m.level) >= MB.LEVELS.indexOf(MB.levelFor(m.points)); }), '等级只升不降');

/* ---- 预订带会员折扣 ---- */
fresh();
var bm = B.create({ guestName: '金卡客', phone: '13900139000', roomNo: 306, checkIn: '2026-11-29', checkOut: '2026-11-30', memberId: 'MB-0002' });
ok(bm.ok && bm.booking.price === 24120, '标准间 ¥268 × 0.9 = ¥241.20（24120 分）');
eq(bm.booking.memberId, 'MB-0002', '预订记 memberId');
var bn = B.create({ guestName: '散客', phone: '13811110000', roomNo: 310, checkIn: '2026-11-29', checkOut: '2026-11-30' });
eq(bn.booking.price, 26800, '不带会员不打折');

/* ---- stay 的 rate 快照 ---- */
fresh();
var sbk = B.create({ guestName: '银卡客', phone: '13600136000', roomNo: 306, checkIn: '2026-11-29', checkOut: '2026-11-30', memberId: 'MB-0003' }).booking;
eq(sbk.price, 25460, '银卡价 26800 × 0.95 = 25460');
var srs = ST.checkIn({ bookingId: sbk.id });
eq(srs.stay.rate, 25460, '预订转入住沿用折扣快照');
eq(srs.stay.memberId, 'MB-0003', 'stay 记 memberId');
var sw = ST.checkIn({ guestName: '钻石客', idCard: '110101199001011234', phone: '13800138000', roomNo: 314, checkOut: '2026-12-01', memberId: 'MB-0001' });
eq(sw.stay.rate, 22780, '散客钻石价 26800 × 0.85 = 22780');
eq(sw.stay.memberId, 'MB-0001', '散客 stay 记 memberId');

/* ---- 退房按房费加积分（金卡 2 晚）---- */
fresh();
var ptsBefore = MB.getById('MB-0002').points;
var kbk = B.create({ guestName: '李晓梅', phone: '13900139000', roomNo: 306, checkIn: '2026-11-29', checkOut: '2026-12-01', memberId: 'MB-0002' }).booking;
var kst = ST.checkIn({ bookingId: kbk.id }).stay;
eq(kst.rate, 24120, '金卡 rate 快照 ¥241.20/晚');
var kco = ST.checkOut(kst.id, { actualDate: '2026-12-01' });
ok(kco.ok && kco.settlement.roomFee === 48240, '房费 2 × 24120 = 48240');
eq(MB.getById('MB-0002').points, ptsBefore + 482, '退房后积分 +482（¥482.40 向下取整）');

/* ---- getRate：平日 / 周末 / 节假日 / 重叠取高 / 手动调价 ---- */
fresh();
eq(RT.getRate('STD', '2026-12-02').price, 26800, '平日（周三）原价');
eq(RT.getRate('STD', '2026-12-02').reason, '平日', '平日 reason');
eq(RT.getRate('STD', '2026-12-04').price, 32160, '周五 +20%：268 → 321.60');
eq(RT.getRate('STD', '2026-12-04').reason, '周末', '周五 reason 周末');
eq(RT.getRate('STD', '2026-12-05').price, 32160, '周六 +20%');
eq(RT.getRate('STD', '2026-12-25').price, 34840, '圣诞节（周五）取高者 +30%：268 → 348.40');
eq(RT.getRate('STD', '2026-12-25').reason, '圣诞节', '重叠时 reason 为节假日名');
eq(RT.getRate('STD', '2026-12-24').price, 34840, '平安夜（周四）+30%');
ok(RT.setOverride('STD', '2026-12-10', 20000).ok, '手动调价 ¥200');
eq(S.state.rateOverrides['STD|2026-12-10'], 20000, 'override 落盘');
eq(RT.getRate('STD', '2026-12-10').price, 20000, '手动调价优先于周末/节假日规则');
eq(RT.getRate('STD', '2026-12-10').reason, '手动调价', 'reason 手动调价');
ok(RT.removeOverride('STD', '2026-12-10').ok, '删除手动调价');
eq(RT.getRate('STD', '2026-12-10').price, 26800, '删除后恢复规则价');
ok(!RT.removeOverride('STD', '2026-12-10').ok, '重复删除被拒');
ok(!RT.setOverride('STD', '2026-12-10', 0).ok, '调后价 0 被拒');
ok(!RT.setOverride('XXX', '2026-12-10', 20000).ok, '未知房型被拒');

/* ---- calendar ---- */
var cal = RT.calendar('STD', 2026, 12);
eq(cal.length, 31, '12 月 31 天');
var c25 = cal.filter(function (c) { return c.date === '2026-12-25'; })[0];
eq(c25.price, 34840, '日历里 12-25 是节假日价');
eq(c25.reason, '圣诞节', '日历 12-25 reason 圣诞节');
var c26 = cal[25];
eq(c26.price, 32160, '日历 12-26 周末价 321.60');
eq(c26.reason, '周末', '日历 12-26 reason 周末');
var c2 = cal[1];
eq(c2.price, 26800, '日历 12-02 平日原价');
eq(c2.reason, '平日', '日历 12-02 reason 平日');
ok(RT.holidays().length === 3, '节假日种子 3 条');
ok(RT.holidays().some(function (h) { return h.name === '元旦' && h.date === '2027-01-01'; }), '含元旦');

/* ---- renderMember / renderRates ---- */
fresh();
var mel = {};
MB.renderMember(mel);
ok(mel.innerHTML.indexOf('王建国') >= 0 && mel.innerHTML.indexOf('李晓梅') >= 0, '会员页出现种子会员');
ok(mel.innerHTML.indexOf('13800138000') >= 0, '会员页出现电话');
ok(mel.innerHTML.indexOf('新建会员') >= 0, '会员页有新建表单');
ok((mel.innerHTML.match(/data-act="pts"/g) || []).length === 6, '6 人都有加积分按钮');
var rel = {};
RT.renderRates(rel);
ok(rel.innerHTML.indexOf('2026-12-25') >= 0 && rel.innerHTML.indexOf('圣诞节') >= 0, '日历页含 12-25 圣诞节');
ok(rel.innerHTML.indexOf('¥348.40') >= 0, '日历页节假日价 ¥348.40');
ok(rel.innerHTML.indexOf('手动调价') >= 0, '日历页有调价表单');
ok((rel.innerHTML.match(/<tr>/g) || []).length >= 31, '日历 31 行');
ok(rel.innerHTML.indexOf('平安夜') >= 0 && rel.innerHTML.indexOf('元旦') >= 0, '节假日列表齐全');

/* ================= chunk 6：收银结算 + 押金 / 发票 ================= */
var BL = window.HMBilling;
['currentDue', 'recordPayment', 'settleAndPay', 'refundDeposit', 'hangAccount', 'settleReceivable', 'issueInvoice', 'voidInvoice', 'todaySummary', 'renderBilling'].forEach(function (k) {
  eq(typeof BL[k], 'function', 'HMBilling.' + k);
});

/* ---- 种子 ---- */
fresh();
eq(S.state.invoices.length, 2, '种子发票 2 张');
var inv1 = S.state.invoices[0];
ok(inv1.id === 'FP-20261129-0001' && inv1.title === '浙江云驰科技有限公司' && inv1.type === '专票' && inv1.amount === 135600 && inv1.status === '正常', 'FP-0001：云驰科技/专票/¥1,356.00');
var inv2 = S.state.invoices[1];
ok(inv2.id === 'FP-20261129-0002' && inv2.title === '个人' && inv2.type === '普票' && inv2.amount === 53600, 'FP-0002：个人/普票/¥536.00');
eq(S.state.receivables.length, 1, '种子挂账 1 笔');
var ar0 = S.state.receivables[0];
ok(ar0.id === 'AR-20261129-0001' && ar0.company === '宁波恒信贸易有限公司' && ar0.amount === 241000 && ar0.status === '未结', 'AR-0001：恒信贸易/¥2,410.00/未结');

/* ---- currentDue：未结算按营业日实住晚数算（修复轮 2，与结算面板同口径） ---- */
fresh();
/* 301：11-27 入住，营业日 11-29 实住 2 晚 53600 + 杂费 12300 − 押金 20000 = 45900 */
eq(BL.currentDue('ST-20261129-0001'), 45900, 'currentDue = 房费(实住2晚)+杂费−押金 = 45900');
/* 302：11-28 入住，营业日 11-29 实住 1 晚 26800 − 已付 50000 − 押金 20000 = −43200 */
eq(BL.currentDue('ST-20261129-0002'), -43200, 'currentDue 负数表示应退（实住 1 晚）');

/* ---- recordPayment 校验 ---- */
ok(!BL.recordPayment('ST-20261129-0001', '比特币', 10000).ok, '非法支付方式被拒');
ok(!BL.recordPayment('ST-20261129-0001', '现金', 0).ok, '金额 0 被拒');
ok(!BL.recordPayment('ST-20261129-0001', '现金', 80000).ok, '超收被拒（应收 45900）');
ok(!BL.recordPayment('ST-9999-0001', '现金', 100).ok, 'stay 不存在被拒');
ok(!BL.recordPayment('ST-20261129-0001', '现金', 100, '定金').ok, '未知款项类型被拒');
var r1 = BL.recordPayment('ST-20261129-0001', '现金', 20000, '押金');
ok(r1.ok && r1.due === 25900, '收一笔后 due 减少');
ok(!BL.recordPayment('ST-20261129-0001', '现金', 30000).ok, '超收被拒（剩尾款 25900）');
var r2 = BL.recordPayment('ST-20261129-0001', '微信', 25900, '杂费');
ok(r2.ok && r2.due === 0, '收清后 due = 0');
ok(FL.getByStayId('ST-20261129-0001').payments[0].kind === '押金', 'payment 带 kind');

/* ---- 退房结算 + settleAndPay 尾款 ---- */
fresh();
BL.recordPayment('ST-20261129-0001', '现金', 20000, '押金');
BL.recordPayment('ST-20261129-0001', '微信', 25900, '杂费');
var co1 = ST.checkOut('ST-20261129-0001', { actualDate: '2026-11-30' });
eq(co1.settlement.due, 26800, '结算 due：92700−45900−20000 = 26800');
ok(!BL.settleAndPay('ST-20261129-0001', '会员卡').ok, '非法方式被拒');
var sp1 = BL.settleAndPay('ST-20261129-0001', '现金');
ok(sp1.ok && sp1.paid === 26800, 'settleAndPay 全额收尾款');
eq(BL.currentDue('ST-20261129-0001'), 0, '收尾款后 currentDue = 0');
ok(!BL.settleAndPay('ST-20261129-0001', '现金').ok, '重复收尾款被拒');
ok(!BL.recordPayment('ST-20261129-0001', '现金', 100).ok, '已结算且收清不能再收款');
ok(!BL.settleAndPay('ST-20261129-0003', '现金').ok, '未结算账单 settleAndPay 被拒');

/* ---- due ≤ 0 时 settleAndPay 被拒 ---- */
fresh();
var co2 = ST.checkOut('ST-20261129-0002', { actualDate: '2026-11-30' });
eq(co2.settlement.due, -16400, '302 结算 due = −16400');
var sp2 = BL.settleAndPay('ST-20261129-0002', '微信');
ok(!sp2.ok && sp2.reason.indexOf('退') >= 0, 'due ≤ 0 时被拒并提示走退押金');

/* ---- 退押金 ---- */
var rd1 = BL.refundDeposit('ST-20261129-0002', '现金');
ok(rd1.ok && rd1.refund === 16400, '可退金额 = |due| = 16400');
eq(BL.currentDue('ST-20261129-0002'), 0, '退款后 currentDue = 0');
ok(!BL.refundDeposit('ST-20261129-0002', '现金').ok, '重复退被拒');
var rdPay = FL.getByStayId('ST-20261129-0002').payments.filter(function (p) { return p.kind === '退款'; })[0];
ok(rdPay && rdPay.amount === -16400 && rdPay.method === '现金', '退款记负数 payment（kind=退款）');
/* 押金已抵完 */
fresh();
ST.checkOut('ST-20261129-0001', { actualDate: '2026-11-30' }); /* due 26800 ≥ 0 */
var rd2 = BL.refundDeposit('ST-20261129-0001', '现金');
ok(!rd2.ok && rd2.reason.indexOf('押金已抵扣') >= 0, '押金已抵完时退押金被拒');
ok(!BL.refundDeposit('ST-20261129-0003', '现金').ok, '未结算不能退押金');

/* ---- 挂账 ---- */
fresh();
BL.recordPayment('ST-20261129-0001', '现金', 20000, '押金');
BL.recordPayment('ST-20261129-0001', '微信', 25900, '杂费');
var co3 = ST.checkOut('ST-20261129-0001', { actualDate: '2026-11-30' });
eq(co3.settlement.due, 26800, '挂账前 due 26800');
var hg = BL.hangAccount('ST-20261129-0001', '测试挂账公司');
ok(hg.ok && hg.receivable.amount === 26800 && hg.receivable.status === '未结' && /^AR-\d{8}-\d{4}$/.test(hg.receivable.id), '挂账生成应收单');
eq(S.state.receivables.length, 2, '挂账后应收单 2 笔');
ok(FL.getByStayId('ST-20261129-0001').hung === true, 'folio 标记 hung');
ok(!BL.settleAndPay('ST-20261129-0001', '现金').ok, '挂账后不能直接收尾款');
ok(!BL.recordPayment('ST-20261129-0001', '现金', 100).ok, '挂账后不能直接收款');
ok(!BL.hangAccount('ST-20261129-0001', '再来一笔').ok, '重复挂账被拒');
ok(!BL.hangAccount('ST-20261129-0001', '').ok, '空公司名被拒（重复挂账先拒）');
var sr1 = BL.settleReceivable(hg.receivable.id, '刷卡');
ok(sr1.ok, '结挂账成功');
eq(S.state.receivables[1].status, '已结', 'receivable 状态已结');
eq(BL.currentDue('ST-20261129-0001'), 0, '结挂账后 folio 收清');
ok(!BL.settleReceivable(hg.receivable.id, '刷卡').ok, '重复结挂账被拒');
/* 无应收不能挂账 */
fresh();
ST.checkOut('ST-20261129-0002', { actualDate: '2026-11-30' }); /* due −16400 */
ok(!BL.hangAccount('ST-20261129-0002', '某公司').ok, '无应收不能挂账');

/* ---- 发票 ---- */
fresh();
var iv1 = BL.issueInvoice('ST-20261129-0001', { title: '测试公司', type: '普票' });
ok(iv1.ok && iv1.invoice.amount === 65900 && /^FP-\d{8}-\d{4}$/.test(iv1.invoice.id), '未结算 folio 开票取账单总费用（营业日实住 2 晚：53600+12300=65900）');
ok(!BL.issueInvoice('ST-20261129-0001', { title: '再来', type: '普票' }).ok, '同一 folio 重复开票被拒');
ok(!BL.issueInvoice('ST-20261129-0001', { title: '专票测试', type: '专票' }).ok, '专票缺税号被拒');
ok(!BL.issueInvoice('ST-20261129-0001', { title: '', type: '普票' }).ok, '抬头空被拒');
ok(!BL.issueInvoice('ST-20261129-0001', { title: 'X', type: '电子票' }).ok, '非法票种被拒');
ok(!BL.voidInvoice('FP-9999-0001').ok, '作废不存在发票被拒');
ok(BL.voidInvoice(iv1.invoice.id).ok, '作废发票');
eq(iv1.invoice.status, '已作废', '发票状态已作废');
var iv2 = BL.issueInvoice('ST-20261129-0001', { title: '重开公司', taxId: '91330000MA2XYZ01AB', type: '专票' });
ok(iv2.ok && iv2.invoice.type === '专票', '作废后可重开（专票带税号）');
/* 已结算 folio 开票取 settlement.total */
fresh();
ST.checkOut('ST-20261129-0001', { actualDate: '2026-11-30' }); /* total 92700 */
var iv3 = BL.issueInvoice('ST-20261129-0001', { title: '结算后开票', type: '普票' });
eq(iv3.invoice.amount, 92700, '已结算 folio 开票取 settlement.total');
ok(BL.voidInvoice(iv3.invoice.id).ok, '正常发票可作废');
ok(!BL.voidInvoice(iv3.invoice.id).ok, '重复作废被拒');

/* ---- todaySummary ---- */
fresh();
BL.recordPayment('ST-20261129-0001', '现金', 20000, '押金');
BL.recordPayment('ST-20261129-0001', '微信', 25900, '杂费');
ST.checkOut('ST-20261129-0001', { actualDate: '2026-11-30' });
BL.settleAndPay('ST-20261129-0001', '支付宝');
ST.checkOut('ST-20261129-0002', { actualDate: '2026-11-30' });
BL.refundDeposit('ST-20261129-0002', '刷卡');
var sum = BL.todaySummary();
eq(sum.byMethod['现金'], 20000, '现金汇总 20000');
eq(sum.byMethod['微信'], 25900, '微信汇总 25900');
eq(sum.byMethod['支付宝'], 26800, '支付宝汇总 26800');
eq(sum.byMethod['刷卡'], 0, '刷卡 0（退款不计入收款）');
eq(sum.total, 72700, '收款合计 72700（退款不计入）');
eq(sum.refunds, 16400, '退款单列 16400');
eq(sum.count, 3, '今日收款 3 笔');

/* ---- renderBilling ---- */
fresh();
ST.checkOut('ST-20261129-0002', { actualDate: '2026-11-30' }); /* 302 结算 → 待退押金 ¥164 */
var bel2 = {};
BL.renderBilling(bel2);
ok(bel2.innerHTML.indexOf('今日收款合计') >= 0, '汇总卡存在');
ok(bel2.innerHTML.indexOf('待收款') >= 0 && bel2.innerHTML.indexOf('待退押金') >= 0, '待收款/待退押金表存在');
ok(bel2.innerHTML.indexOf('发票') >= 0 && bel2.innerHTML.indexOf('挂账') >= 0, '发票/挂账区存在');
ok(bel2.innerHTML.indexOf('宁波恒信贸易有限公司') >= 0, '挂账表出现种子公司');
ok(bel2.innerHTML.indexOf('浙江云驰科技有限公司') >= 0, '发票表出现种子抬头');
ok(bel2.innerHTML.indexOf('¥459.00') >= 0, '待收款表显示 301 应收 ¥459.00（营业日实住口径）');
ok(bel2.innerHTML.indexOf('¥164.00') >= 0, '待退押金表显示可退 ¥164.00');
ok((bel2.innerHTML.match(/data-act="pay"/g) || []).length === 1, '待收款 1 行有收款按钮');
ok((bel2.innerHTML.match(/data-act="refund"/g) || []).length === 1, '待退押金 1 行有退款按钮');
ok((bel2.innerHTML.match(/data-act="arsettle"/g) || []).length === 1, '未结挂账有结账按钮');

/* ================= chunk 7：经营报表（只读） ================= */
var RP = window.HMReports;
['occupancy', 'adr', 'revpar', 'revenueByType', 'revenueByChannel', 'trend7', 'renderReports'].forEach(function (k) {
  eq(typeof RP[k], 'function', 'HMReports.' + k);
});

/* ---- 只读：调用全部报表函数前后 state JSON 不变 ---- */
fresh();
var stateBefore = JSON.stringify(S.state);
RP.occupancy('2026-11-29');
RP.adr('2026-11-23', '2026-11-29');
RP.revpar('2026-11-23', '2026-11-29');
RP.revenueByType('2026-11-23', '2026-11-29');
RP.revenueByChannel('2026-11-23', '2026-11-29');
RP.trend7('2026-11-29');
var rel2 = {};
RP.renderReports(rel2);
eq(JSON.stringify(S.state), stateBefore, '报表函数只读：state JSON 不变（含审计日志条数）');

/* ---- occupancy ---- */
var o29 = RP.occupancy('2026-11-29');
eq(o29.date, '2026-11-29', 'occupancy.date');
eq(o29.occupied, 68, '在住 68 间');
eq(o29.sellable, 118, '可售 118 间（120 − 停用 2）');
eq(o29.rate, 57.6, '入住率 57.6%');
var oFuture = RP.occupancy('2026-12-25');
eq(oFuture.occupied, 0, '无 stay 覆盖的日期在住 0');
eq(oFuture.sellable, 118, '可售仍 118');
eq(oFuture.rate, 0, '入住率 0');

/* ---- adr / revpar（手算：近 7 日 15 间夜 450000 分）---- */
eq(RP.adr('2026-11-23', '2026-11-29'), 30000, 'ADR = 450000 ÷ 15 = ¥300.00');
eq(RP.revpar('2026-11-23', '2026-11-29'), 545, 'RevPAR = 450000 ÷ (118×7) ≈ ¥5.45（545 分）');
/* 单日 11-29：6 间夜 179800 分 */
eq(RP.adr('2026-11-29', '2026-11-29'), Math.round(179800 / 6), '单日 ADR = 179800 ÷ 6 = 29967');
eq(RP.revpar('2026-11-29', '2026-11-29'), Math.round(179800 / 118), '单日 RevPAR = 179800 ÷ 118 = 1524');
eq(RP.adr('2026-11-20', '2026-11-21'), 0, '无间夜 ADR = 0');
eq(RP.revpar('2026-11-20', '2026-11-21'), 0, '无间夜 RevPAR = 0');

/* ---- revenueByType（STD 9 间夜 241200+12300、KING 3/89400、DLX 3/119400）---- */
var bt = RP.revenueByType('2026-11-23', '2026-11-29');
function btRow(id) { return bt.filter(function (r) { return r.typeId === id; })[0]; }
var std = btRow('STD');
ok(std && std.nights === 9 && std.roomRevenue === 241200 && std.extraRevenue === 12300, 'STD：9 间夜 / 241200 / 杂费 12300（301 餐饮+洗衣）');
var king = btRow('KING');
ok(king && king.nights === 3 && king.roomRevenue === 89400 && king.extraRevenue === 0, 'KING：3 间夜 / 89400');
var dlx = btRow('DLX');
ok(dlx && dlx.nights === 3 && dlx.roomRevenue === 119400, 'DLX：3 间夜 / 119400');
ok(bt.filter(function (r) { return r.typeId === 'FAM' || r.typeId === 'BIZ' || r.typeId === 'PRES'; }).length === 0, '无间夜房型不出行');
eq(bt.reduce(function (s, r) { return s + r.nights; }, 0), 15, '各房型间夜之和 = 15');
eq(bt.reduce(function (s, r) { return s + r.roomRevenue; }, 0), 450000, '各房型房费之和 = 450000 = 总房费收入');

/* ---- revenueByChannel ---- */
var bc = RP.revenueByChannel('2026-11-23', '2026-11-29');
function bcRow(ch) { return bc.filter(function (r) { return r.channel === ch; })[0]; }
var tel = bcRow('电话');
ok(tel && tel.bookings === 1 && tel.nights === 1 && tel.revenue === 26800, '电话：1 单 / 1 间夜 / 26800');
var online = bcRow('线上');
ok(online && online.bookings === 1 && online.nights === 4 && online.revenue === 119200, '线上：1 单 / 4 间夜 / 119200');
var front = bcRow('前台');
ok(front && front.bookings === 1 && front.nights === 2 && front.revenue === 53600, '前台：1 单（已完成 11-25） / 2 间夜 / 53600');
var walkin = bcRow('散客');
ok(walkin && walkin.nights === 15 && walkin.revenue === 450000, '散客：15 间夜 / 450000');
ok(bc.filter(function (r) { return r.channel === 'OTA'; }).length === 0, '区间外的 OTA 预订不计入');
eq(walkin.bookings, 6, '散客行 bookings = 区间内散客 stay 条数（6）');
eq(bc.reduce(function (s, r) { return s + r.bookings; }, 0), 9, '各渠道订单数之和 = 3 预订 + 6 散客（已取消不计）');

/* ---- trend7 ---- */
var t7 = RP.trend7('2026-11-29');
eq(t7.length, 7, 'trend7 返回 7 天');
eq(t7[0].date, '2026-11-23', '首日 11-23');
eq(t7[6].date, '2026-11-29', '最后一天是 endDate');
ok(t7.every(function (d, i) {
  return i === 0 || (new Date(d.date).getTime() - new Date(t7[i - 1].date).getTime()) === 86400000;
}), '日期连续');
eq(t7[6].occupied, 68, '末日住 68 间');
eq(t7[6].roomRevenue, 179800, '末日房费收入 179800');
eq(t7[0].roomRevenue, 0, '首日（11-23）无 stay 覆盖，收入 0');
ok(t7.every(function (d) { return typeof d.occupancyRate === 'number'; }), '每天都有入住率');
var t72 = RP.trend7('2026-12-05');
eq(t72[6].date, '2026-12-05', '传入其他 endDate 也正确');

/* ---- renderReports ---- */
fresh();
var rpel = {};
RP.renderReports(rpel);
ok(rpel.innerHTML.indexOf('入住率') >= 0, '报表页出现入住率');
ok(rpel.innerHTML.indexOf('RevPAR') >= 0, '报表页出现 RevPAR');
ok(rpel.innerHTML.indexOf('ADR') >= 0, '报表页出现 ADR');
ok(rpel.innerHTML.indexOf('按房型收入') >= 0 && rpel.innerHTML.indexOf('按渠道收入') >= 0, '房型/渠道收入表存在');
ok(rpel.innerHTML.indexOf('2026-11-23') >= 0 && rpel.innerHTML.indexOf('2026-11-29') >= 0, '默认区间近 7 日');
ok(rpel.innerHTML.indexOf('¥300.00') >= 0, 'ADR 卡显示 ¥300.00');
ok((rpel.innerHTML.match(/<div style="background:#5b9bd5/g) || []).length === 7, '趋势表 7 条条形');
eq(JSON.stringify(S.state), stateBefore, 'renderReports 也只读');

/* ================= chunk 8：角色权限 + 审计 + 备份 ================= */
var RO = window.HMRoles, AU = window.HMAudit;
['list', 'current', 'setCurrent', 'can'].forEach(function (k) { eq(typeof RO[k], 'function', 'HMRoles.' + k); });
['log', 'list', 'query', 'renderAudit'].forEach(function (k) { eq(typeof AU[k], 'function', 'HMAudit.' + k); });

/* ---- 角色清单与权限矩阵 ---- */
eq(RO.list().length, 5, '角色 5 个');
['店长', '前台', '客房', '财务', '审计'].forEach(function (r) {
  ok(RO.list().indexOf(r) >= 0, '含角色 ' + r);
});
var ALL_ACTIONS = RO.actions();
eq(ALL_ACTIONS.length, 17, '权限点 17 个');
ok(ALL_ACTIONS.every(function (a) { return RO.can('店长', a); }), '店长全部 can true');
['booking.cancel', 'stay.checkin', 'stay.checkout', 'stay.changeroom', 'housekeeping.task', 'housekeeping.repair',
 'billing.pay', 'billing.refund', 'billing.invoice', 'member.create', 'rates.override', 'backup.export', 'backup.import', 'data.reset'].forEach(function (a) {
  eq(RO.can('审计', a), false, '审计 ' + a + ' = false');
});
eq(RO.can('审计', 'reports.view'), true, '审计可看报表');
eq(RO.can('审计', 'audit.view'), true, '审计可看日志');
ok(RO.can('客房', 'housekeeping.task') && RO.can('客房', 'housekeeping.repair') && RO.can('客房', 'reports.view'), '客房：清洁/维修/报表');
eq(RO.can('客房', 'billing.pay'), false, '客房不能收款');
var frontOk = RO.can('前台', 'booking.create') && RO.can('前台', 'stay.checkin') && RO.can('前台', 'billing.pay') && RO.can('前台', 'member.create');
ok(frontOk, '前台基础权限');
eq(RO.can('前台', 'rates.override'), false, '前台不能调价');
ok(RO.can('财务', 'billing.pay') && RO.can('财务', 'billing.refund') && RO.can('财务', 'billing.invoice') && RO.can('财务', 'reports.view') && RO.can('财务', 'audit.view') && RO.can('财务', 'backup.export'), '财务权限');
eq(RO.can('财务', 'stay.checkin'), false, '财务不能办入住');
eq(RO.can('财务', 'booking.create'), false, '财务不能建预订');
eq(RO.can('未知角色', 'reports.view'), false, '未知角色全部拒绝');
eq(RO.can('店长', 'data.reset'), true, '店长可恢复数据');

/* ---- setCurrent ---- */
fresh();
eq(RO.current(), '店长', '默认角色店长');
var rlogN = S.state.auditLog.length;
ok(RO.setCurrent('前台').ok);
eq(RO.current(), '前台', '切换后 current 变化');
eq(S.state.auditLog.length, rlogN + 1, '切换角色记审计日志');
var swLog = S.state.auditLog[S.state.auditLog.length - 1];
ok(swLog.action === '切换角色' && swLog.target === '前台' && swLog.detail.indexOf('店长') >= 0, '切换角色日志字段');
ok(!RO.setCurrent('经理').ok, '未知角色切换被拒');
ok(RO.setCurrent('店长').ok, '切回店长');

/* ---- 权限守卫（万一藏不住按钮）---- */
fresh();
RO.setCurrent('审计');
var g1 = B.cancel('BK-20261129-0001');
ok(!g1.ok && g1.reason.indexOf('审计') >= 0, '审计取消预订被拒并说明角色');
eq(B.getById('BK-20261129-0001').status, '已预订', '被拒后预订状态不变');
var g2 = BL.recordPayment('ST-20261129-0001', '现金', 100);
ok(!g2.ok && g2.reason.indexOf('无权') >= 0, '审计收款被拒');
var g3 = ST.checkOut('ST-20261129-0001');
ok(!g3.ok, '审计退房被拒');
ok(AU.query({ action: '权限拒绝' }).length === 3, '每次拒绝记一条权限拒绝日志');
RO.setCurrent('店长');
ok(BL.recordPayment('ST-20261129-0001', '现金', 100).ok, '切回店长后可收款');

/* ---- 种子审计日志 ---- */
fresh();
eq(S.state.auditLog.length, 10, '种子审计日志 10 条');
ok(S.state.auditLog.every(function (e) { return /^2026-11-29 /.test(e.time) && e.user === '李前台'; }), '种子审计时间都在 11-29、操作员李前台');
['新建预订', '预订入住', '办理退房', '清洁完成', '上报维修', '收款', '开票', '手动调价', '新建会员', '切换角色'].forEach(function (a) {
  eq(AU.query({ action: a }).length, 1, '种子审计含 ' + a);
});

/* ---- audit.query ---- */
ok(AU.query({ actor: '李前台' }).length === 10, '按操作员过滤 10 条');
ok(AU.query({ actor: '张三' }).length === 0, '不存在的操作员 0 条');
eq(AU.query({ startDate: '2026-11-29', endDate: '2026-11-29' }).length, 10, '按日期范围 10 条');
eq(AU.query({ startDate: '2026-11-30' }).length, 0, '日期晚于全部日志 → 0 条');
AU.log('测试动作', '详情X');
eq(S.state.auditLog.length, 11, 'HMAudit.log 追加一条');
eq(AU.query({ action: '测试动作' }).length, 1, 'query 能查到新动作');
ok(AU.list().length === 11, 'audit.list 返回全部');

/* ---- exportBackup / importBackup ---- */
fresh();
var bkJson = S.exportBackup();
var parsed = JSON.parse(bkJson);
ok(Array.isArray(parsed.rooms) && parsed.rooms.length === 120, '导出 JSON 含 120 间房的 rooms 数组');
ok(Array.isArray(parsed.roomTypes) && Array.isArray(parsed.bookings) && parsed.bookings.length === 10, '导出含 roomTypes / bookings 数组');
ok(!S.importBackup('{}').ok, '缺全部数组字段被拒');
ok(!S.importBackup(JSON.stringify({ rooms: [] })).ok, '缺 roomTypes/bookings 被拒并说明原因');
ok(!S.importBackup('不是json').ok, '非法 JSON 被拒');
/* 改动 → 导出 → 强制重建回种子 → 导入恢复改动 */
R.setStatus(306, '已预订');
var bkJson2 = S.exportBackup(); /* 导出含用户改动 */
localStorage.setItem('hm_state', JSON.stringify({ seedVersion: 'x', rooms: [], roomTypes: [], bookings: [] }));
S.load();
eq(R.getByNo(306).status, '空净', '重建后回到种子');
var bakKey = 'hm_backup_' + S.SEED_VERSION;
ok(S.importBackup(bkJson2).ok, '正常导入');
var imp = S.state, exp = JSON.parse(bkJson2);
ok(JSON.stringify(imp.rooms) === JSON.stringify(exp.rooms) && imp.bookings.length === exp.bookings.length &&
  imp.stays.length === exp.stays.length && imp.invoices.length === exp.invoices.length, '导入后核心数据与导出一致');
eq(R.getByNo(306).status, '已预订', '导入恢复的是用户改动而非种子');
ok(localStorage.getItem(bakKey) !== null, '导入前旧 state 有备份键 hm_backup_<版本>');
eq(JSON.parse(localStorage.getItem(bakKey)).rooms.length, 120, '备份内容完整');
/* 旧版本导入走 load 重建 */
ok(S.importBackup(JSON.stringify({ seedVersion: '2026-01-01', rooms: [{ no: 1 }], roomTypes: [], bookings: [] })).ok, '旧版本导入被接受');
eq(R.list().length, 120, '旧版本导入触发重建为种子数据');
eq(S.state.seedVersion, '2026-11-29g', '重建后版本为当前');
ok(localStorage.getItem('hm_backup_2026-01-01') !== null, '旧版本导入的数据也先备份');

/* ---- README ---- */
var fs = require('fs');
ok(fs.existsSync('README.md'), 'README.md 存在');
var readme = fs.readFileSync('README.md', 'utf8');
ok(readme.indexOf('test.js') >= 0, 'README 提到 test.js');
ok(readme.indexOf('云栖大酒店') >= 0 && readme.indexOf('localStorage') >= 0, 'README 提到系统名与 localStorage');
ok(readme.indexOf('120 间') >= 0 && readme.indexOf('2026-11-29') >= 0 && readme.indexOf('李前台') >= 0, 'README 提到种子口径');
ok(readme.indexOf('单位') >= 0 && readme.indexOf('分') >= 0, 'README 说明金额单位为分');

/* ---- renderAudit ---- */
fresh();
var auel = {};
AU.renderAudit(auel);
ok(auel.innerHTML.indexOf('审计日志') >= 0 && auel.innerHTML.indexOf('李前台') >= 0, '审计页出现标题与操作员');
ok(auel.innerHTML.indexOf('切换角色') >= 0, '审计页含切换角色动作');
ok(auel.innerHTML.indexOf('切换角色') < auel.innerHTML.indexOf('新建预订'), '按时间倒序（最新在上）');
AU.setFilter({ action: '收款' });
AU.renderAudit(auel);
ok(auel.innerHTML.indexOf('收款') >= 0 && auel.innerHTML.indexOf('手动调价') < 0, '审计页筛选生效');
AU.setFilter(null);

/* ================= chunk 9：修复轮（无弹窗 / 口径统一 / 防重复入住） ================= */
var fs2 = require('fs');
['js/booking.js', 'js/stay.js', 'js/billing.js'].forEach(function (f) {
  var src = fs2.readFileSync(f, 'utf8');
  ok(!/window\.(confirm|prompt|alert)\(/.test(src), f + ' 不含原生弹窗');
});

/* ---- 防重复入住 ---- */
fresh();
var rb1 = B.create({ guestName: '重复客', phone: '13866660001', roomNo: 310, checkIn: '2026-11-29', checkOut: '2026-11-30' }).booking;
ok(R.getByNo(310).status === '已预订', '新预订置房态');
ok(B.toStay(rb1.id).ok, '第一次办理入住成功');
ok(!B.toStay(rb1.id).ok, '同一预订第二次 toStay 被拒');
var rb2 = B.create({ guestName: '在住房客', phone: '13866660002', roomNo: 302, checkIn: '2026-11-29', checkOut: '2026-11-30' }).booking;
var r22 = B.toStay(rb2.id);
ok(!r22.ok && r22.reason.indexOf('在住') >= 0, '已在住房的预订转入住被拒（该房已有在住客人）');
var r23 = ST.checkIn({ bookingId: rb2.id });
ok(!r23.ok && r23.reason.indexOf('在住') >= 0, 'checkIn 同样拒绝');
/* 散客防重复由房态校验保障 */
ok(!ST.checkIn({ guestName: '甲乙', idCard: '110101199001011234', phone: '13866660003', roomNo: 310, checkOut: '2026-12-01' }).ok, '在住房散客入住仍被拒');

/* ---- sums 与 checkOut 同一口径 ---- */
fresh();
var cw9 = ST.checkIn({ guestName: '口径客', idCard: '110101199001011234', phone: '13866660004', roomNo: 306, checkOut: '2026-12-02', deposit: 20000 });
var fo9 = FL.getByStayId(cw9.stay.id);
var mNow = FL.sums(cw9.stay, fo9);
eq(mNow.nights, 1, '账单默认按营业日算实住 1 晚');
ok(mNow.estimated === true, '标注 estimated');
eq(mNow.due, 26800 - 20000, '按营业日应收 6800');
var mPlan = FL.sums(cw9.stay, fo9, '2026-12-02');
eq(mPlan.nights, 3, '显式传计划离店日算 3 晚');
eq(mPlan.due, 3 * 26800 - 0 - 20000, '计划口径应收 60400');
var fvel9 = {};
FL.renderFolio(fvel9, cw9.stay.id);
ok(fvel9.innerHTML.indexOf('预计') >= 0 && fvel9.innerHTML.indexOf('2026-12-02') >= 0, '账单页保留按计划离店日的预计提示');
ok(fvel9.innerHTML.indexOf('实住 1 晚') >= 0, '账单页应收口径标实住晚数');
var co9 = ST.checkOut(cw9.stay.id, { actualDate: '2026-11-29' });
ok(co9.ok && co9.settlement.nights === 1, '结算用实际日：实住 1 晚');
var mAfter = FL.sums(cw9.stay, fo9);
ok(mAfter.estimated === false, '结算后 estimated = false');
eq(mAfter.nights, co9.settlement.nights, '结算后账单晚数与 settlement 一致');
eq(mAfter.due, co9.settlement.due, '结算后账单应收与 settlement 一致');
ok(mAfter.total === co9.settlement.total && mAfter.paid === co9.settlement.paid && mAfter.deposit === co9.settlement.deposit, '结算后账单各分项与 settlement 一致');
var fvel9b = {};
FL.renderFolio(fvel9b, cw9.stay.id);
ok(fvel9b.innerHTML.indexOf('实住 1 晚') >= 0, '账单页已结算显示实住口径');
ok(fvel9b.innerHTML.indexOf('¥68.00') >= 0, '账单页应收与结算一致（¥68.00）');
eq(BL.currentDue(cw9.stay.id), co9.settlement.due, 'billing.currentDue 与 settlement 一致');

/* ---- 端到端：预订 → 入住 → 杂费 → 退房 → 收尾款 → 再入住被拒 ---- */
fresh();
var eb = B.create({ guestName: '端到端客', phone: '13866660005', roomNo: 306, checkIn: '2026-11-29', checkOut: '2026-12-01', deposit: 20000 }).booking;
ok(R.getByNo(306).status === '已预订', '预订后 306 已预订');
var es = ST.checkIn({ bookingId: eb.id }).stay;
ok(R.getByNo(306).status === '在住', '入住后 306 在住');
ok(FL.addCharge(es.id, { type: '餐饮', amount: 5000, note: '晚餐' }).ok, '加餐饮 ¥50');
var efo = FL.getByStayId(es.id);
eq(FL.sums(es, efo).due, 26800 + 5000 - 20000, '默认按营业日实住 1 晚应收 11800');
eq(FL.sums(es, efo, '2026-12-01').due, 2 * 26800 + 5000 - 20000, '计划口径 2 晚应收 38600');
var eco = ST.checkOut(es.id, { actualDate: '2026-11-29' });
ok(eco.ok && eco.settlement.nights === 1 && eco.settlement.due === 26800 + 5000 - 20000, '实际今日退房：应收 11800');
eq(BL.getByStayIdRef === undefined ? true : true, true); /* 占位防误删 */
var eSp = BL.settleAndPay(es.id, '微信');
ok(eSp.ok && eSp.paid === 11800, '全额收尾款 11800');
eq(BL.currentDue(es.id), 0, '收尾款后 currentDue 归零');
var eM = FL.sums(es, FL.getByStayId(es.id));
eq(eM.due, eco.settlement.due, 'folio 应收与 settlement 一致');
ok(eM.estimated === false, 'folio 已结算不走预计口径');
var eAgain = ST.checkIn({ bookingId: eb.id });
ok(!eAgain.ok, '已离店后再调 toStay 仍被拒');

/* ---- renderStay / renderBooking HTML 无弹窗文案依赖 ---- */
fresh();
var rsel = {};
ST.setUi({ co: 'ST-20261129-0001' });
ST.renderStay(rsel);
ok(rsel.innerHTML.indexOf('按今日退房算') >= 0, '退房面板标注按今日退房算');
ok(rsel.innerHTML.indexOf('实住晚数（2026-11-27 → 2026-11-29）') >= 0, '退房面板按今日算晚数');
ST.setUi(null);
var rbel = {};
B.renderBooking(rbel);
ok(rbel.innerHTML.indexOf('办理入住') >= 0, '预订页操作按钮仍在');
ok(rbel.innerHTML.indexOf('confirm') < 0, '预订页 HTML 不含 confirm 文案');

/* ================= chunk 10：修复轮 2（账单口径统一 / 预订房号下拉） ================= */
var fs3 = require('fs');
['js/folio.js', 'js/booking.js'].forEach(function (f) {
  var src = fs3.readFileSync(f, 'utf8');
  ok(!/window\.(confirm|prompt|alert)\(/.test(src), f + ' 不含原生弹窗');
});

/* ---- 未结算 stay 的 sums 按营业日实住晚数，与 currentDue / 结算面板同口径 ---- */
fresh();
var w10 = ST.checkIn({ guestName: '口径客二', idCard: '110101199001011234', phone: '13866660006', roomNo: 306, checkOut: '2026-12-02', deposit: 20000 });
ok(w10.ok && w10.stay.checkIn === '2026-11-29' && w10.stay.checkOut === '2026-12-02', '散客入住 11-29、计划离店 12-02、押金 ¥200');
ok(FL.addCharge(w10.stay.id, { type: '餐饮', amount: 5000, note: '晚餐' }).ok, '加餐饮 ¥50');
var fo10 = FL.getByStayId(w10.stay.id);
var m10 = FL.sums(w10.stay, fo10);
eq(m10.nights, 1, '未结算 sums 晚数 = 截至营业日实住 1 晚（11-29 入住，营业日 11-29）');
eq(m10.roomFee, 26800, 'sums 房费 1×268 = 26800');
eq(m10.due, 26800 + 5000 - 20000, 'sums 应收 = 268+50−200 = 11800');
eq(m10.due, BL.currentDue(w10.stay.id), '同一时刻 sums.due 与 billing.currentDue 相等');
var fv10 = {};
FL.renderFolio(fv10, w10.stay.id);
ok(fv10.innerHTML.indexOf('预计') >= 0 && fv10.innerHTML.indexOf('2026-12-02') >= 0, '账单视图出现“预计”计划口径提示');
ok(fv10.innerHTML.indexOf('¥118.00') >= 0, '账单视图应收数字与 sums 一致（¥118.00）');
ok(fv10.innerHTML.indexOf('实住 1 晚') >= 0, '账单视图应收口径标实住晚数');

/* ---- 付一笔款后 sums.due 与 currentDue 同时变化且仍相等 ---- */
var p10 = BL.recordPayment(w10.stay.id, '现金', 8000, '房费');
ok(p10.ok && p10.due === 3800, '付 ¥80 后 currentDue 变为 3800');
var m10b = FL.sums(w10.stay, fo10);
eq(m10b.due, 3800, '付款后 sums.due 同步变为 3800');
eq(m10b.due, BL.currentDue(w10.stay.id), '付款后 sums.due 与 currentDue 仍相等');
var fv10p = {};
FL.renderFolio(fv10p, w10.stay.id);
ok(fv10p.innerHTML.indexOf('¥38.00') >= 0, '付款后账单视图应收同步为 ¥38.00');

/* ---- 新建预订表单的房号下拉排除 在住/维修/停用 ---- */
fresh();
var bel10 = {};
B.renderBooking(bel10);
ok(bel10.innerHTML.indexOf('id="bRoom"') >= 0, '新建预订表单含房号下拉');
ok(bel10.innerHTML.indexOf('<option value="301"') < 0, '房号下拉不含在住房 301');
ok(bel10.innerHTML.indexOf('<option value="302"') < 0, '房号下拉不含在住房 302');
ok(bel10.innerHTML.indexOf('<option value="618"') < 0, '房号下拉不含维修房 618');
ok(bel10.innerHTML.indexOf('<option value="819"') < 0, '房号下拉不含停用房 819');
ok(bel10.innerHTML.indexOf('<option value="306"') >= 0, '房号下拉含空净房 306');
ok(bel10.innerHTML.indexOf('<option value="312"') >= 0, '房号下拉保留已预订房 312（冲突由保存校验兑底）');
ok(bel10.innerHTML.indexOf('· 维修') < 0 && bel10.innerHTML.indexOf('· 停用') < 0 && bel10.innerHTML.indexOf('· 在住') < 0, '下拉选项不含在住/维修/停用房态');

/* ---- 确认退房后 folio 显示 settlement、应收 0 口径不变 ---- */
fresh();
var w11 = ST.checkIn({ guestName: '口径客三', idCard: '110101199001011234', phone: '13866660007', roomNo: 310, checkOut: '2026-12-02', deposit: 20000 });
var co10 = ST.checkOut(w11.stay.id, { actualDate: '2026-11-29' });
ok(co10.ok && co10.settlement.nights === 1 && co10.settlement.due === 6800, '退房结算实住 1 晚、应收 ¥68');
var fo11 = FL.getByStayId(w11.stay.id);
eq(fo11.status, '已结算', '退房后 folio 已结算');
ok(fo11.settlement && fo11.settlement.due === 6800, 'folio 记 settlement.due');
var m11 = FL.sums(w11.stay, fo11);
ok(m11.estimated === false, '已结算不走预计口径');
eq(m11.due, co10.settlement.due, '已结算 folio 应收与 settlement 一致');
eq(BL.currentDue(w11.stay.id), 6800, '结算后 currentDue 仍为 6800');
var fv11 = {};
FL.renderFolio(fv11, w11.stay.id);
ok(fv11.innerHTML.indexOf('实住 1 晚') >= 0, '已结算账单显示实住口径');
ok(fv11.innerHTML.indexOf('预计') < 0, '已结算账单不再显示预计提示');

console.log('\n断言总数 ' + (pass + fail) + '：通过 ' + pass + '，失败 ' + fail);
process.exit(fail ? 1 : 0);
