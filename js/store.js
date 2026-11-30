/* 云栖大酒店客房管理系统 —— 状态存取 + 种子数据 */
(function () {
  'use strict';

  var STORAGE_KEY = 'hm_state';
  var BACKUP_PREFIX = 'hm_backup_';
  var SEED_VERSION = '2026-11-29g';
  var BIZ_DATE = '2026-11-29';
  var OPERATOR = '李前台';
  var TOP_KEYS = ['rooms', 'roomTypes', 'bookings', 'stays', 'folios', 'members', 'rates', 'housekeeping', 'auditLog', 'settings', 'housekeepingTasks', 'repairs', 'staff', 'holidays', 'rateOverrides', 'invoices', 'receivables'];

  /* ---------- 金额工具（内部一律用“分”） ---------- */
  function Y(yuan) { return Math.round(Number(yuan) * 100); }
  function toCents(v) {
    if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) : 0;
    var n = parseFloat(String(v == null ? '' : v).replace(/[¥￥,\s]/g, ''));
    return isFinite(n) ? Math.round(n * 100) : 0;
  }
  function fmt(cents) {
    var n = Math.round(Number(cents) || 0);
    var neg = n < 0; n = Math.abs(n);
    var yuan = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var fen = ('0' + (n % 100)).slice(-2);
    return (neg ? '-' : '') + '¥' + yuan + '.' + fen;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 种子：房型 ---------- */
  function seedRoomTypes() {
    return [
      { id: 'STD', name: '标准间', short: '标间', price: Y(268) },
      { id: 'KING', name: '大床房', short: '大床', price: Y(298) },
      { id: 'DLX', name: '豪华大床房', short: '豪大', price: Y(398) },
      { id: 'FAM', name: '家庭房', short: '家庭', price: Y(458) },
      { id: 'BIZ', name: '商务套房', short: '商套', price: Y(688) },
      { id: 'PRES', name: '总统套房', short: '总统', price: Y(1888) }
    ];
  }

  /* 房号 → 房型。各房型间数：标准间 40 / 大床房 30 / 豪华大床房 20 / 家庭房 12 / 商务套房 12 / 总统套房 6 */
  function typeOf(no) {
    var floor = Math.floor(no / 100), n = no % 100;
    if (floor === 3 || floor === 4) return 'STD';
    if (floor === 5) return 'KING';
    if (floor === 6) return n <= 10 ? 'KING' : 'DLX';
    if (floor === 7) return n <= 10 ? 'DLX' : 'FAM';
    // 8 层：801–810、819–820 商务套房；811–812 家庭房（7 层放不下的 2 间）；813–818 总统套房
    if (n <= 10) return 'BIZ';
    if (n <= 12) return 'FAM';
    if (n <= 18) return 'PRES';
    return 'BIZ';
  }

  /* ---------- 种子：2026-11-29 当日房态 ---------- */
  var SEED_RESERVED = [305, 312, 408, 415, 506, 513, 604, 615, 707, 716, 805, 814];              // 12
  var SEED_DIRTY = [303, 309, 317, 402, 411, 419, 504, 510, 518, 607, 612, 703, 714, 803, 811]; // 15
  var SEED_CLEAN = [306, 310, 314, 320, 404, 407, 413, 418, 502, 508, 515, 520,
    602, 609, 617, 705, 710, 719, 808, 816, 818];                                                // 21
  var SEED_MAINT = { 618: '空调坏', 712: '马桶漏水' };
  var SEED_OOO = { 819: '装修', 820: '装修' };
  var SEED_GUESTS = {
    301: { name: '王先生', checkIn: '2026-11-27', checkOut: '2026-11-30' },
    302: { name: '李女士', checkIn: '2026-11-28', checkOut: '2026-11-30' },
    401: { name: '张先生', checkIn: '2026-11-26', checkOut: '2026-12-01' },
    501: { name: '刘女士', checkIn: '2026-11-29', checkOut: '2026-12-02' },
    601: { name: '陈先生', checkIn: '2026-11-28', checkOut: '2026-12-01' },
    611: { name: '杨女士', checkIn: '2026-11-27', checkOut: '2026-11-30' },
    701: { name: '赵先生', checkIn: '2026-11-25', checkOut: '2026-11-30' },
    711: { name: '周先生', checkIn: '2026-11-28', checkOut: '2026-12-01' },
    801: { name: '吴女士', checkIn: '2026-11-27', checkOut: '2026-12-02' },
    813: { name: '郑先生', checkIn: '2026-11-28', checkOut: '2026-12-01' }
  };
  var IN_DATES = ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-25'];
  var OUT_DATES = ['2026-11-30', '2026-12-01', '2026-12-02'];

  function seedRooms() {
    var rooms = [], occIdx = 0;
    for (var floor = 3; floor <= 8; floor++) {
      for (var n = 1; n <= 20; n++) {
        var no = floor * 100 + n;
        var room = { no: no, floor: floor, typeId: typeOf(no), status: '在住', note: '', guest: null };
        if (SEED_MAINT[no]) { room.status = '维修'; room.note = SEED_MAINT[no]; }
        else if (SEED_OOO[no]) { room.status = '停用'; room.note = SEED_OOO[no]; }
        else if (SEED_RESERVED.indexOf(no) >= 0) room.status = '已预订';
        else if (SEED_DIRTY.indexOf(no) >= 0) room.status = '空脏';
        else if (SEED_CLEAN.indexOf(no) >= 0) room.status = '空净';
        else {
          // 在住：有名单的填住客姓，其余只填房号和日期
          var g = SEED_GUESTS[no];
          room.guest = g
            ? { roomNo: no, name: g.name, checkIn: g.checkIn, checkOut: g.checkOut }
            : { roomNo: no, name: '', checkIn: IN_DATES[occIdx % IN_DATES.length], checkOut: OUT_DATES[occIdx % OUT_DATES.length] };
          occIdx++;
        }
        rooms.push(room);
      }
    }
    return rooms;
  }

  function priceOf(no) {
    var id = typeOf(no), ts = seedRoomTypes(), price = 0;
    for (var i = 0; i < ts.length; i++) if (ts[i].id === id) price = ts[i].price;
    return price;
  }

  /* ---------- 种子：预订（chunk 2） ----------
   * 10 条：今天 11-29 入住 2（301 王先生、512 李女士）、11-30 入住 3、
   * 12-01 入住 2、12-05 入住 1、已取消 1（11-28 下单、11-29 入住）、已完成 1（11-25~11-27）。
   * 押金 ¥200 ×2（512、513）；渠道 OTA ×1（513）、协议 ×1（615）。 */
  function seedBookings() {
    function nights(ci, co) { return Math.round((new Date(co + 'T00:00:00') - new Date(ci + 'T00:00:00')) / 86400000); }
    function bk(id, name, phone, no, ci, co, channel, status, deposit) {
      return {
        id: id, guestName: name, phone: phone, roomNo: no,
        checkIn: ci, checkOut: co, nights: nights(ci, co),
        channel: channel, status: status, price: priceOf(no), deposit: deposit || 0
      };
    }
    return [
      bk('BK-20261129-0001', '王先生', '13812340001', 301, '2026-11-29', '2026-11-30', '电话', '已预订', 0),
      bk('BK-20261129-0002', '李女士', '13987650002', 512, '2026-11-29', '2026-12-03', '线上', '已预订', Y(200)),
      bk('BK-20261129-0003', '赵丽', '13711110003', 408, '2026-11-30', '2026-12-02', '前台', '已预订', 0),
      bk('BK-20261129-0004', '孙强', '13622220004', 707, '2026-11-30', '2026-12-01', '电话', '已预订', 0),
      bk('BK-20261129-0005', '周敏', '13533330005', 513, '2026-11-30', '2026-12-03', 'OTA', '已预订', Y(200)),
      bk('BK-20261129-0006', '吴涛', '13444440006', 615, '2026-12-01', '2026-12-03', '协议', '已预订', 0),
      bk('BK-20261129-0007', '郑云', '13355550007', 716, '2026-12-01', '2026-12-04', '线上', '已预订', 0),
      bk('BK-20261129-0008', '冯刚', '13266660008', 805, '2026-12-05', '2026-12-07', '前台', '已预订', 0),
      bk('BK-20261128-0001', '钱进', '13177770009', 320, '2026-11-29', '2026-12-01', '电话', '已取消', 0),
      bk('BK-20261127-0001', '何雨', '13088880010', 413, '2026-11-25', '2026-11-27', '前台', '已完成', 0)
    ];
  }

  /* ---------- 种子：入住 / 账单（chunk 3） ----------
   * 取房间种子里 6 间有住客信息的在住房（301/302/401/501/601/611）各建一条 stay，押金 ¥200；
   * folio 2 条：301 加 餐饮 ¥88 + 洗衣 ¥35；302 无杂费、已付 ¥500（微信）。 */
  var SEED_STAY_PHONES = { 301: '13800003001', 302: '13800003002', 401: '13800004001',
    501: '13800005001', 601: '13800006001', 611: '13800006011' };
  function pad4(n) { return ('0000' + n).slice(-4); }
  function seedStays() {
    return [301, 302, 401, 501, 601, 611].map(function (no, i) {
      var g = SEED_GUESTS[no];
      return {
        id: 'ST-20261129-' + pad4(i + 1),
        bookingId: null,
        guestName: g.name,
        idCard: '',
        phone: SEED_STAY_PHONES[no],
        roomNo: no,
        checkIn: g.checkIn,
        checkOut: g.checkOut,
        actualCheckOut: null,
        status: '在住',
        rate: priceOf(no),
        deposit: Y(200),
        memberId: null
      };
    });
  }
  function seedFolios() {
    return [
      {
        id: 'FO-20261129-0001', stayId: 'ST-20261129-0001', status: '未结算',
        charges: [
          { type: '餐饮', amount: Y(88), note: '晚餐', date: '2026-11-28' },
          { type: '洗衣', amount: Y(35), note: '快洗', date: '2026-11-28' }
        ],
        payments: []
      },
      {
        id: 'FO-20261129-0002', stayId: 'ST-20261129-0002', status: '未结算',
        charges: [],
        payments: [{ method: '微信', amount: Y(500), date: '2026-11-28' }]
      }
    ];
  }

  /* ---------- 种子：保洁员工 / 清洁任务 / 维修单（chunk 4） ----------
   * 保洁员 4 人；清洁任务 15 条对应 15 间空脏房（12 待清洁 + 3 清洁中，退房清洁为主、2 条布草更换）；
   * 维修单 2 条对应 2 间维修房（618 空调不制冷/高，712 马桶漏水/中）。 */
  var SEED_HK_STAFF = ['张阿姨', '李阿姨', '王师傅', '陈师傅'];
  function seedStaff() {
    return SEED_HK_STAFF.map(function (name, i) {
      return { id: 'HK' + (i + 1), name: name, role: '保洁员', phone: '1390000' + pad4(i + 1) };
    });
  }
  function seedHousekeeping() {
    return SEED_DIRTY.map(function (no, i) {
      var cleaning = i < 3;
      return {
        id: 'CL-20261129-' + pad4(i + 1),
        roomNo: no,
        type: (i === 4 || i === 9) ? '布草更换' : '退房清洁',
        assignee: SEED_HK_STAFF[i % 4],
        status: cleaning ? '清洁中' : '待清洁',
        createdAt: BIZ_DATE,
        startedAt: cleaning ? BIZ_DATE : null,
        doneAt: null,
        note: ''
      };
    });
  }
  function seedRepairs() {
    return [
      { id: 'RP-20261129-0001', roomNo: 618, desc: '空调不制冷', priority: '高', status: '待维修', reporter: '李前台', createdAt: BIZ_DATE, doneAt: null },
      { id: 'RP-20261129-0002', roomNo: 712, desc: '马桶漏水', priority: '中', status: '待维修', reporter: '李前台', createdAt: BIZ_DATE, doneAt: null }
    ];
  }

  /* ---------- 种子：会员 / 节假日（chunk 5） ---------- */
  function seedMembers() {
    function mb(id, name, phone, points, spent, createdAt) {
      return { id: id, name: name, phone: phone, level: '普通', points: points,
        totalSpent: Y(spent), createdAt: createdAt };
    }
    var out = [
      mb('MB-0001', '王建国', '13800138000', 25800, 25800, '2025-03-15'),
      mb('MB-0002', '李晓梅', '13900139000', 8200, 8200, '2025-06-20'),
      mb('MB-0003', '张伟', '13600136000', 1500, 1500, '2025-09-01'),
      mb('MB-0004', '刘芳', '13500135000', 320, 320, '2026-02-14'),
      mb('MB-0005', '陈强', '13700137000', 6100, 6100, '2025-11-11'),
      mb('MB-0006', '赵磊', '15000150000', 0, 0, '2026-11-20')
    ];
    /* 等级按积分自动定级 */
    out.forEach(function (m) { m.level = levelFor(m.points); });
    return out;
  }
  function levelFor(points) {
    var p = Number(points) || 0;
    if (p >= 20000) return '钻石';
    if (p >= 5000) return '金卡';
    if (p >= 1000) return '银卡';
    return '普通';
  }
  function seedHolidays() {
    return [
      { date: '2026-12-24', name: '平安夜', pct: 0.30 },
      { date: '2026-12-25', name: '圣诞节', pct: 0.30 },
      { date: '2027-01-01', name: '元旦', pct: 0.30 }
    ];
  }

  /* ---------- 种子：发票 / 挂账（chunk 6） ----------
   * 发票 2 张对应历史已离店 stay（不在当前种子 stays 里，属历史数据）；挂账 1 笔未结。 */
  function seedInvoices() {
    return [
      { id: 'FP-20261129-0001', stayId: 'ST-20261128-0001', folioId: 'FO-20261128-0001',
        title: '浙江云驰科技有限公司', taxId: '91330200MA2ABCD12X', type: '专票',
        amount: Y(1356), status: '正常', createdAt: BIZ_DATE },
      { id: 'FP-20261129-0002', stayId: 'ST-20261127-0002', folioId: 'FO-20261127-0001',
        title: '个人', taxId: '', type: '普票',
        amount: Y(536), status: '正常', createdAt: BIZ_DATE }
    ];
  }
  function seedReceivables() {
    return [
      { id: 'AR-20261129-0001', stayId: 'ST-20261127-0002', company: '宁波恒信贸易有限公司',
        amount: Y(2410), status: '未结', createdAt: '2026-11-28' }
    ];
  }

  /* ---------- 种子：审计日志（chunk 8，10 条，2026-11-29 当天） ---------- */
  function seedAuditLog() {
    function e(time, action, target, detail) {
      return { time: time, user: OPERATOR, action: action, target: target, detail: detail };
    }
    return [
      e('2026-11-29 08:05:00', '新建预订', 'BK-20261129-0002', '李女士 512 房 11-29~12-03 线上渠道'),
      e('2026-11-29 08:20:00', '预订入住', 'ST-20261129-0004', '刘女士 501 房散客入住，押金 ¥200.00'),
      e('2026-11-29 09:10:00', '办理退房', 'ST-20261127-0001', '何雨 413 房 2 晚结账离店，应收 ¥0.00'),
      e('2026-11-29 10:00:00', '清洁完成', 'CL-20261128-0002', '402 房 退房清洁 · 张阿姨，房态 → 空净'),
      e('2026-11-29 10:30:00', '上报维修', 'RP-20261129-0001', '618 房 空调不制冷（高，上报人 李前台）'),
      e('2026-11-29 11:45:00', '收款', 'FO-20261129-0002', '微信 ¥500.00（房费）'),
      e('2026-11-29 14:00:00', '开票', 'FP-20261129-0001', '浙江云驰科技有限公司 专票 ¥1,356.00'),
      e('2026-11-29 15:20:00', '手动调价', 'STD', '2026-12-24 → ¥328.00/晚（圣诞活动）'),
      e('2026-11-29 16:40:00', '新建会员', 'MB-0006', '赵磊 15000150000'),
      e('2026-11-29 17:30:00', '切换角色', '前台', '店长 → 前台')
    ];
  }

  /* ---------- 备份 / 恢复（chunk 8） ---------- */
  function exportBackup() {
    return JSON.stringify(HMStore.state);
  }
  function importBackup(json) {
    var data = json;
    if (typeof json === 'string') {
      try { data = JSON.parse(json); } catch (e) { return { ok: false, reason: '备份内容不是合法 JSON' }; }
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, reason: '备份内容必须是对象' };
    }
    var missing = ['rooms', 'roomTypes', 'bookings'].filter(function (k) { return !Array.isArray(data[k]); });
    if (missing.length) return { ok: false, reason: '备份缺少必要字段：' + missing.join('、') };
    /* 导入前先把当前 state 存到 hm_backup_<当前版本> */
    try { storage().setItem(BACKUP_PREFIX + SEED_VERSION, JSON.stringify(HMStore.state)); } catch (e) { /* 忽略 */ }
    HMStore.state = data;
    save();
    /* 按导入数据的 seedVersion 走正常 load 流程：同版本保留并补齐缺失键，旧版本备份后重建 */
    load();
    S_log_import();
    return { ok: true, version: HMStore.state.seedVersion };
  }
  function S_log_import() {
    log('导入备份', '', '导入后 seedVersion ' + HMStore.state.seedVersion);
  }

  function seed() {
    return {
      seedVersion: SEED_VERSION,
      rooms: seedRooms(),
      roomTypes: seedRoomTypes(),
      bookings: seedBookings(),
      stays: seedStays(),
      folios: seedFolios(),
      housekeepingTasks: seedHousekeeping(),
      repairs: seedRepairs(),
      staff: seedStaff(),
      members: seedMembers(),
      holidays: seedHolidays(),
      rateOverrides: {},
      invoices: seedInvoices(),
      receivables: seedReceivables(),
      auditLog: seedAuditLog(),
      rates: [],
      housekeeping: [],
      settings: { hotelName: '云栖大酒店', bizDate: BIZ_DATE, operator: OPERATOR }
    };
  }

  /* ---------- 存取 ---------- */
  var memory = {};
  var memStorage = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(memory, k) ? memory[k] : null; },
    setItem: function (k, v) { memory[k] = String(v); },
    removeItem: function (k) { delete memory[k]; }
  };
  function storage() {
    try { if (typeof localStorage !== 'undefined' && localStorage) return localStorage; } catch (e) { /* 被禁用 */ }
    return memStorage;
  }

  function isMissing(v) {
    if (v === undefined || v === null) return true;
    if (Array.isArray(v)) return v.length === 0;
    if (typeof v === 'object') return Object.keys(v).length === 0;
    return false;
  }

  function load() {
    var raw = null, old = null;
    try { raw = storage().getItem(STORAGE_KEY); } catch (e) { raw = null; }
    if (raw) {
      try { old = JSON.parse(raw); } catch (e) { old = null; }
    }
    var state;
    if (old && typeof old === 'object' && old.seedVersion === SEED_VERSION) {
      // 同版本：保留用户数据，缺失的顶层键从新种子补齐
      state = old;
      var fresh = seed();
      TOP_KEYS.forEach(function (k) { if (isMissing(state[k])) state[k] = fresh[k]; });
    } else {
      // 版本不同（或数据损坏）：先备份旧数据，再按当前种子重建
      if (raw) {
        var oldVer = (old && typeof old === 'object' && old.seedVersion) ? old.seedVersion : 'legacy';
        try { storage().setItem(BACKUP_PREFIX + oldVer, raw); } catch (e) { /* 存不下就放弃备份 */ }
      }
      state = seed();
    }
    HMStore.state = state;
    save();
    return state;
  }

  function save() {
    try { storage().setItem(STORAGE_KEY, JSON.stringify(HMStore.state)); return true; }
    catch (e) { return false; }
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function now() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function log(action, target, detail) {
    var s = HMStore.state;
    if (!Array.isArray(s.auditLog)) s.auditLog = [];
    var entry = {
      time: now(),
      user: (s.settings && s.settings.operator) || OPERATOR,
      action: action,
      target: target == null ? '' : String(target),
      detail: detail == null ? '' : detail
    };
    s.auditLog.push(entry);
    save();
    return entry;
  }

  var HMStore = {
    STORAGE_KEY: STORAGE_KEY, BACKUP_PREFIX: BACKUP_PREFIX,
    TOP_KEYS: TOP_KEYS, SEED_VERSION: SEED_VERSION, BIZ_DATE: BIZ_DATE, OPERATOR: OPERATOR,
    state: null,
    seed: seed, seedRooms: seedRooms, seedRoomTypes: seedRoomTypes,
    seedBookings: seedBookings, seedStays: seedStays, seedFolios: seedFolios, priceOf: priceOf,
    seedStaff: seedStaff, seedHousekeeping: seedHousekeeping, seedRepairs: seedRepairs,
    seedMembers: seedMembers, seedHolidays: seedHolidays, levelFor: levelFor,
    seedInvoices: seedInvoices, seedReceivables: seedReceivables,
    seedAuditLog: seedAuditLog, exportBackup: exportBackup, importBackup: importBackup,
    load: load, save: save,
    Y: Y, toCents: toCents, fmt: fmt, esc: esc, log: log
  };
  window.HMStore = HMStore;
})();
