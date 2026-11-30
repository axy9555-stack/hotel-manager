'use strict';
/* 临时独立验收脚本（chunk 10 修复轮 2），跑完即删 */
global.window = globalThis;
global.document = { createElement: function () { return { style: {}, appendChild: function () {} }; } };
var mem = {};
global.localStorage = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
  setItem: function (k, v) { mem[k] = String(v); },
  removeItem: function (k) { delete mem[k]; },
  clear: function () { mem = {}; }
};
require('./js/store.js'); require('./js/roles.js'); require('./js/audit.js'); require('./js/rooms.js');
require('./js/dashboard.js'); require('./js/booking.js'); require('./js/folio.js'); require('./js/stay.js');
require('./js/housekeeping.js'); require('./js/member.js'); require('./js/rates.js'); require('./js/billing.js');
require('./js/reports.js');
var S = window.HMStore, ST = window.HMStay, FL = window.HMFolio, BL = window.HMBilling, B = window.HMBooking;
localStorage.clear(); S.load();

var w = ST.checkIn({ guestName: '验收客', idCard: '110101199001011234', phone: '13866660001', roomNo: 306, checkOut: '2026-12-02', deposit: 20000 });
var fo = FL.getByStayId(w.stay.id);
FL.addCharge(w.stay.id, { type: '餐饮', amount: 5000, note: '晚餐' });
var m = FL.sums(w.stay, fo);
console.log('sums: nights=%d roomFee=%d extraFee=%d due=%d estimated=%s', m.nights, m.roomFee, m.extraFee, m.due, m.estimated);
console.log('currentDue=%d 相等=%s', BL.currentDue(w.stay.id), m.due === BL.currentDue(w.stay.id));
var fv = {}; FL.renderFolio(fv, w.stay.id);
console.log('账单HTML 含预计=%s 含¥118.00=%s', fv.innerHTML.indexOf('预计') >= 0, fv.innerHTML.indexOf('¥118.00') >= 0);
BL.recordPayment(w.stay.id, '现金', 11800, '房费');
m = FL.sums(w.stay, fo);
console.log('付¥118后: sums.due=%d currentDue=%d 相等=%s', m.due, BL.currentDue(w.stay.id), m.due === BL.currentDue(w.stay.id));
var co = ST.checkOut(w.stay.id, { actualDate: '2026-11-29' });
console.log('退房: ok=%s nights=%d due=%d folio=%s', co.ok, co.settlement.nights, co.settlement.due, fo.status);
var fv2 = {}; FL.renderFolio(fv2, w.stay.id);
console.log('结算后HTML: 含实住1晚=%s 含¥0.00=%s 含预计=%s', fv2.innerHTML.indexOf('实住 1 晚') >= 0, fv2.innerHTML.indexOf('¥0.00') >= 0, fv2.innerHTML.indexOf('预计') >= 0);
var bel = {}; B.renderBooking(bel);
console.log('下拉: 301在住排除=%s 618维修排除=%s 819停用排除=%s 306空净保留=%s 312已预订保留=%s',
  bel.innerHTML.indexOf('<option value="301"') < 0, bel.innerHTML.indexOf('<option value="618"') < 0,
  bel.innerHTML.indexOf('<option value="819"') < 0, bel.innerHTML.indexOf('<option value="306"') >= 0,
  bel.innerHTML.indexOf('<option value="312"') >= 0);
